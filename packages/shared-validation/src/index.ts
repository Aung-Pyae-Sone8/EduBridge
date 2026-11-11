import type { ServiceHealth } from '@edubridge/shared-types';
import { z } from 'zod';

export const serviceHealthSchema = z.object({
  status: z.literal('ok'),
  service: z.enum(['api', 'web']),
}) satisfies z.ZodType<ServiceHealth>;
