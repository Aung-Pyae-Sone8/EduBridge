import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AccountChallengeKind,
  Prisma,
  User,
} from '../../generated/prisma/client.js';
import { paginated, pagination } from '../common/query.js';
import { PrismaService } from '../database/prisma.service.js';
import { lockAccount, revokeAccountSessions } from './account-lock.js';
import { AuthMail } from './auth-mail.js';
import type {
  AccountListQueryDto,
  AccountStatusDto,
  ProvisionInstructorDto,
  RegistrationDto,
} from './auth.dto.js';
import { Permission, type Actor } from './authorization.js';
import { Credentials, digestToken, opaqueToken } from './credentials.js';

const challengeSeconds: Record<AccountChallengeKind, number> = {
  VERIFY_EMAIL: 24 * 60 * 60,
  RESET_PASSWORD: 30 * 60,
  INSTRUCTOR_INVITE: 48 * 60 * 60,
};
const profileSelect = {
  id: true,
  email: true,
  displayName: true,
  emailVerifiedAt: true,
  role: { select: { code: true } },
} satisfies Prisma.UserSelect;

function isUniqueViolation(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

@Injectable()
export class AccountsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Credentials) private readonly credentials: Credentials,
    @Inject(AuthMail) private readonly mail: AuthMail,
  ) {}

  private async newChallenge(
    tx: Prisma.TransactionClient,
    userId: string,
    kind: AccountChallengeKind,
  ) {
    const token = opaqueToken();
    const data = {
      tokenHash: digestToken(token),
      expiresAt: new Date(Date.now() + challengeSeconds[kind] * 1000),
    };
    await tx.accountChallenge.upsert({
      where: { userId_kind: { userId, kind } },
      create: { userId, kind, ...data },
      update: data,
    });
    return token;
  }

  async register(input: RegistrationDto) {
    this.mail.assertAvailable();
    const passwordHash = await this.credentials.hash(input.password);
    let token: string;
    try {
      token = await this.prisma.transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: input.email,
            displayName: input.displayName,
            passwordHash,
            role: { connect: { code: 'STUDENT' } },
            studentProfile: { create: {} },
          },
          select: { id: true },
        });
        return this.newChallenge(tx, user.id, 'VERIFY_EMAIL');
      });
    } catch (error) {
      if (isUniqueViolation(error)) return;
      throw error;
    }
    void this.mail.send('VERIFY_EMAIL', input.email, token);
  }

  async provisionInstructor(actor: Actor, input: ProvisionInstructorDto) {
    this.mail.assertAvailable();
    let invitation: { id: string; token: string };
    try {
      invitation = await this.prisma.transaction(async (tx) => {
        await this.requireCurrentAdministrator(tx, actor);
        const instructor = await tx.user.create({
          data: {
            email: input.email,
            displayName: input.displayName,
            role: { connect: { code: 'INSTRUCTOR' } },
            instructorProfile: { create: {} },
          },
          select: { id: true },
        });
        await tx.auditEvent.create({
          data: {
            actorId: actor.userId,
            targetUserId: instructor.id,
            action: 'PROVISION_INSTRUCTOR',
            reason: input.reason,
          },
        });
        return {
          id: instructor.id,
          token: await this.newChallenge(
            tx,
            instructor.id,
            'INSTRUCTOR_INVITE',
          ),
        };
      });
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ConflictException('Email is already in use');
      throw error;
    }
    void this.mail.send('INSTRUCTOR_INVITE', input.email, invitation.token);
    return { id: invitation.id };
  }

  async resendVerification(email: string) {
    await this.sendChallenge(email, (user) => {
      if (user.emailVerifiedAt) return undefined;
      return user.passwordHash ? 'VERIFY_EMAIL' : 'INSTRUCTOR_INVITE';
    });
  }

  async forgotPassword(email: string) {
    await this.sendChallenge(email, (user) =>
      user.passwordHash ? 'RESET_PASSWORD' : undefined,
    );
  }

  private async sendChallenge(
    email: string,
    choose: (user: User) => AccountChallengeKind | undefined,
  ) {
    this.mail.assertAvailable();
    const candidate = await this.prisma.client.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (!candidate) return;
    const challenge = await this.prisma.transaction(async (tx) => {
      const user = await lockAccount(tx, candidate.id);
      if (!user || user.disabledAt) return;
      const kind = choose(user);
      if (kind)
        return { kind, token: await this.newChallenge(tx, user.id, kind) };
    });
    if (challenge) void this.mail.send(challenge.kind, email, challenge.token);
  }

  async completeChallenge(
    kind: AccountChallengeKind,
    token: string,
    password: string,
  ) {
    const tokenHash = digestToken(token);
    const candidate = await this.prisma.client.accountChallenge.findUnique({
      where: { tokenHash },
      include: { user: { select: { passwordHash: true } } },
    });
    if (candidate?.kind !== kind || candidate.expiresAt <= new Date()) {
      throw new BadRequestException('Invalid or expired account code');
    }
    const verified =
      kind === 'VERIFY_EMAIL'
        ? await this.credentials.verify(password, candidate.user.passwordHash)
        : true;
    if (!verified)
      throw new BadRequestException('Invalid or expired account code');
    const passwordHash =
      kind === 'VERIFY_EMAIL'
        ? undefined
        : await this.credentials.hash(password);

    await this.prisma.transaction(async (tx) => {
      const user = await lockAccount(tx, candidate.userId);
      const now = new Date();
      const consumed = await tx.accountChallenge.deleteMany({
        where: {
          tokenHash,
          userId: candidate.userId,
          kind,
          expiresAt: { gt: now },
        },
      });
      if (
        !user ||
        user.disabledAt ||
        consumed.count !== 1 ||
        user.passwordHash !== candidate.user.passwordHash
      ) {
        throw new BadRequestException('Invalid or expired account code');
      }
      await tx.user.update({
        where: { id: user.id },
        data: { emailVerifiedAt: user.emailVerifiedAt ?? now, passwordHash },
      });
      if (kind !== 'VERIFY_EMAIL') {
        await tx.accountChallenge.deleteMany({ where: { userId: user.id } });
        await revokeAccountSessions(tx, user.id, now);
      }
    });
  }

  async profile(actor: Actor) {
    return this.prisma.client.user.findUniqueOrThrow({
      where: { id: actor.userId },
      select: profileSelect,
    });
  }

  async updateProfile(actor: Actor, displayName: string) {
    return this.prisma.client.user.update({
      where: { id: actor.userId },
      data: { displayName },
      select: profileSelect,
    });
  }

  async listAccounts(query: AccountListQueryDto) {
    const where = {
      email: query.email,
      role: query.role ? { code: query.role } : undefined,
    };
    const client = this.prisma.client;
    const [users, total] = await client.$transaction(
      [
        client.user.findMany({
          where,
          ...pagination(query),
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: { ...profileSelect, disabledAt: true },
        }),
        client.user.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    const items = users.map(({ disabledAt, ...user }) => ({
      ...user,
      active: disabledAt === null,
    }));
    return paginated(items, total, query);
  }

  async setStatus(actor: Actor, userId: string, input: AccountStatusDto) {
    return this.prisma.transaction(async (tx) => {
      await this.requireCurrentAdministrator(tx, actor);
      const user = await lockAccount(tx, userId);
      if (!user) throw new NotFoundException('Account not found');
      if (input.active === !user.disabledAt)
        return { id: userId, active: input.active };

      if (!input.active) {
        const remaining = await tx.user.count({
          where: {
            id: { not: userId },
            role: { code: 'ADMIN' },
            disabledAt: null,
            emailVerifiedAt: { not: null },
          },
        });
        if (remaining === 0)
          throw new ConflictException(
            'The last active administrator cannot be disabled',
          );
      }
      const now = new Date();
      await tx.user.update({
        where: { id: userId },
        data: { disabledAt: input.active ? null : now },
      });
      if (!input.active) {
        await revokeAccountSessions(tx, userId, now);
        await tx.accountChallenge.deleteMany({ where: { userId } });
      }
      await tx.auditEvent.create({
        data: {
          actorId: actor.userId,
          targetUserId: userId,
          reason: input.reason,
          action: input.active ? 'ENABLE_ACCOUNT' : 'DISABLE_ACCOUNT',
        },
      });
      return { id: userId, active: input.active };
    });
  }

  private async requireCurrentAdministrator(
    tx: Prisma.TransactionClient,
    actor: Actor,
  ) {
    // Serialize administrator mutations so concurrent requests cannot disable the last admin.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(783401123)`;
    const account = await lockAccount(tx, actor.userId);
    const session = await tx.refreshSession.findFirst({
      where: {
        id: actor.sessionId,
        userId: actor.userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        device: { is: { revokedAt: null } },
        user: {
          role: {
            code: 'ADMIN',
            permissions: {
              some: {
                permission: { code: Permission.ManageUsers },
              },
            },
          },
        },
      },
      select: { id: true },
    });
    if (!account?.emailVerifiedAt || account.disabledAt || !session)
      throw new ForbiddenException();
  }

  async bootstrapAdmin(input: RegistrationDto) {
    const passwordHash = await this.credentials.hash(input.password);
    return this.prisma.transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(783401123)`;
      const exists = await tx.user.findFirst({
        where: { role: { code: 'ADMIN' } },
        select: { id: true },
      });
      if (exists)
        throw new ConflictException('An administrator account already exists');
      return tx.user.create({
        data: {
          email: input.email,
          displayName: input.displayName,
          passwordHash,
          emailVerifiedAt: new Date(),
          role: { connect: { code: 'ADMIN' } },
        },
        select: { id: true },
      });
    });
  }
}
