import type { Prisma } from '../../generated/prisma/client.js';

export async function serverTime(tx: Prisma.TransactionClient) {
  const [row] = await tx.$queryRaw<
    { now: Date }[]
  >`SELECT clock_timestamp()::timestamptz(3) AS now`;
  if (!row) throw new Error('Database time unavailable');
  return row.now;
}
