import {
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { API_CONFIG, type ApiConfig } from '../config.js';
import {
  paginated,
  pagination,
  type PaginationQueryDto,
} from '../common/query.js';
import { PrismaService } from '../database/prisma.service.js';
import { lockAccount } from './account-lock.js';
import { requireAuthConfig } from './auth.config.js';
import type { LoginDto } from './auth.dto.js';
import type { Actor } from './authorization.js';
import {
  ACCESS_SECONDS,
  Credentials,
  SESSION_SECONDS,
  digestToken,
  opaqueToken,
} from './credentials.js';

@Injectable()
export class SessionsService {
  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Credentials) private readonly credentials: Credentials,
  ) {}

  async login(input: LoginDto) {
    requireAuthConfig(this.config.auth);
    const account = await this.prisma.client.user.findUnique({
      where: { email: input.email },
      select: { id: true, passwordHash: true },
    });
    const verified = await this.credentials.verify(
      input.password,
      account?.passwordHash,
    );
    if (!account || !verified)
      throw new UnauthorizedException(
        'Invalid credentials or unavailable account',
      );

    const refreshToken = opaqueToken();
    const session = await this.prisma.transaction(async (tx) => {
      const current = await lockAccount(tx, account.id);
      if (
        !current?.emailVerifiedAt ||
        current.disabledAt ||
        current.passwordHash !== account.passwordHash
      ) {
        throw new UnauthorizedException(
          'Invalid credentials or unavailable account',
        );
      }
      const now = new Date();
      const device = await tx.userDevice.upsert({
        where: {
          userId_installationId: {
            userId: account.id,
            installationId: input.installationId,
          },
        },
        create: {
          userId: account.id,
          installationId: input.installationId,
          label: input.deviceLabel,
        },
        update: { label: input.deviceLabel, revokedAt: null, lastSeenAt: now },
      });
      await tx.refreshSession.updateMany({
        where: { userId: account.id, deviceId: device.id, revokedAt: null },
        data: { revokedAt: now },
      });
      return tx.refreshSession.create({
        data: {
          userId: account.id,
          deviceId: device.id,
          tokenHash: digestToken(refreshToken),
          expiresAt: new Date(now.getTime() + SESSION_SECONDS * 1000),
        },
      });
    });
    return this.issue(session, refreshToken);
  }

  async refresh(token: string) {
    requireAuthConfig(this.config.auth);
    const tokenHash = digestToken(token);
    const client = this.prisma.client;
    const candidate =
      (await client.refreshSession.findUnique({
        where: { tokenHash },
        select: { id: true, userId: true },
      })) ??
      (
        await client.refreshRotation.findUnique({
          where: { tokenHash },
          select: { session: { select: { id: true, userId: true } } },
        })
      )?.session;
    if (!candidate)
      throw new UnauthorizedException('Invalid or expired refresh token');

    const refreshToken = opaqueToken();
    const updated = await this.prisma.transaction(async (tx) => {
      const account = await lockAccount(tx, candidate.userId);
      const now = new Date();
      const session = await tx.refreshSession.findUnique({
        where: { id: candidate.id },
        include: { device: { select: { revokedAt: true } } },
      });
      if (
        !account?.emailVerifiedAt ||
        account.disabledAt ||
        !session?.deviceId ||
        session.device?.revokedAt ||
        session.revokedAt ||
        session.expiresAt <= now
      )
        return null;

      if (session.tokenHash !== tokenHash) {
        // Returning normally commits the revocation before the caller gets a 401.
        await tx.refreshSession.update({
          where: { id: session.id },
          data: { revokedAt: now },
        });
        return null;
      }
      await tx.refreshRotation.create({
        data: { tokenHash, sessionId: session.id },
      });
      await tx.userDevice.update({
        where: { id: session.deviceId },
        data: { lastSeenAt: now },
      });
      return tx.refreshSession.update({
        where: { id: session.id },
        data: { tokenHash: digestToken(refreshToken) },
      });
    });
    if (!updated)
      throw new UnauthorizedException('Invalid or expired refresh token');
    return this.issue(updated, refreshToken);
  }

  private async issue(
    session: { id: string; userId: string; expiresAt: Date },
    refreshToken: string,
  ) {
    return {
      accessToken: await this.credentials.sign(session.userId, session.id),
      tokenType: 'Bearer' as const,
      expiresIn: ACCESS_SECONDS,
      refreshToken,
      refreshExpiresAt: session.expiresAt,
    };
  }

  async list(actor: Actor, query: PaginationQueryDto) {
    const where = {
      userId: actor.userId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    };
    const client = this.prisma.client;
    const [sessions, total] = await client.$transaction(
      [
        client.refreshSession.findMany({
          where,
          ...pagination(query),
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: {
            id: true,
            createdAt: true,
            expiresAt: true,
            device: { select: { id: true, label: true, lastSeenAt: true } },
          },
        }),
        client.refreshSession.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    const items = sessions.map((session) => ({
      ...session,
      current: session.id === actor.sessionId,
    }));
    return paginated(items, total, query);
  }

  async devices(actor: Actor, query: PaginationQueryDto) {
    const where = { userId: actor.userId, revokedAt: null };
    const client = this.prisma.client;
    const [devices, total] = await client.$transaction(
      [
        client.userDevice.findMany({
          where,
          ...pagination(query),
          orderBy: [{ lastSeenAt: 'desc' }, { id: 'asc' }],
          select: { id: true, label: true, createdAt: true, lastSeenAt: true },
        }),
        client.userDevice.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return paginated(devices, total, query);
  }

  async revoke(actor: Actor, id: string) {
    await this.prisma.transaction(async (tx) => {
      await lockAccount(tx, actor.userId);
      const result = await tx.refreshSession.updateMany({
        where: { id, userId: actor.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (
        result.count === 0 &&
        !(await tx.refreshSession.findFirst({
          where: { id, userId: actor.userId },
          select: { id: true },
        }))
      )
        throw new NotFoundException('Session not found');
    });
  }

  async revokeDevice(actor: Actor, id: string) {
    await this.prisma.transaction(async (tx) => {
      await lockAccount(tx, actor.userId);
      const now = new Date();
      const device = await tx.userDevice.findFirst({
        where: { id, userId: actor.userId },
        select: { id: true, revokedAt: true },
      });
      if (!device) throw new NotFoundException('Device not found');
      if (device.revokedAt) return;
      await tx.userDevice.update({ where: { id }, data: { revokedAt: now } });
      await tx.refreshSession.updateMany({
        where: { userId: actor.userId, deviceId: id, revokedAt: null },
        data: { revokedAt: now },
      });
    });
  }
}
