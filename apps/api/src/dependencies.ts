import { Inject, Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import { API_CONFIG, type ApiConfig } from './config.js';
import { PrismaService } from './database/prisma.service.js';

@Injectable()
export class Dependencies {
  private readonly logger = new Logger(Dependencies.name);

  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async check() {
    const [postgres, redis] = await Promise.all([
      this.prisma.check().catch(() => {
        this.logger.warn('PostgreSQL readiness probe failed');
        return 'down' as const;
      }),
      this.checkRedis(),
    ]);
    return { postgres, redis };
  }

  private async checkRedis(): Promise<'up' | 'down' | 'unconfigured'> {
    if (!this.config.redisUrl) return 'unconfigured';
    const client = new Redis(this.config.redisUrl, {
      lazyConnect: true,
      connectTimeout: 1000,
      commandTimeout: 1000,
      retryStrategy: () => null,
      enableReadyCheck: false,
    });
    try {
      await client.connect();
      return (await client.ping()) === 'PONG' ? 'up' : 'down';
    } catch {
      this.logger.warn('Redis readiness probe failed');
      return 'down';
    } finally {
      client.disconnect();
    }
  }
}
