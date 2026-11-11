import { UnauthorizedException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';

import type { Actor } from './authorization.js';

export async function requireActiveActor(
  tx: Prisma.TransactionClient,
  actor: Actor,
) {
  const accounts = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "User" WHERE "id" = ${actor.userId}::uuid
      AND "disabledAt" IS NULL AND "emailVerifiedAt" IS NOT NULL FOR SHARE
  `;
  const session =
    accounts.length &&
    (await tx.refreshSession.findFirst({
      where: {
        id: actor.sessionId,
        userId: actor.userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        device: { is: { revokedAt: null } },
      },
      select: { id: true },
    }));
  if (!session) throw new UnauthorizedException('Session is unavailable');
}

export async function lockAccount(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id}::uuid FOR UPDATE`;
  return tx.user.findUnique({ where: { id } });
}

export async function revokeAccountSessions(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
) {
  await tx.refreshSession.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: now },
  });
}
