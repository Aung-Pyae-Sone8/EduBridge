import type { ServiceHealth } from '@edubridge/shared-types';

export function GET() {
  const payload: ServiceHealth = { status: 'ok', service: 'web' };
  return Response.json(payload, { headers: { 'Cache-Control': 'no-store' } });
}
