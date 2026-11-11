import {
  Inject,
  Injectable,
  ServiceUnavailableException,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../../generated/prisma/client.js';
import { API_CONFIG, type ApiConfig } from '../config.js';

@Injectable()
export class PrismaService implements OnApplicationShutdown {
  private readonly database?: PrismaClient;

  constructor(@Inject(API_CONFIG) config: ApiConfig) {
    if (config.databaseUrl) {
      this.database = new PrismaClient({
        adapter: new PrismaPg({
          connectionString: config.databaseUrl,
          // Prisma DateTime parameters and raw database timestamps share a UTC session.
          options: '-c timezone=UTC',
          connectionTimeoutMillis: 1500,
        }),
      });
    }
  }

  get client(): PrismaClient {
    if (!this.database) {
      throw new ServiceUnavailableException('Database is unavailable');
    }
    return this.database;
  }

  async check(): Promise<'up' | 'unconfigured'> {
    if (!this.database) return 'unconfigured';
    await this.database.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL statement_timeout = '1500ms'`;
        await tx.$queryRaw`SELECT 1`;
      },
      { maxWait: 1500, timeout: 2000 },
    );
    return 'up';
  }

  transaction<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: {
      maxWait?: number;
      timeout?: number;
      isolationLevel?: Prisma.TransactionIsolationLevel;
    },
  ): Promise<T> {
    return this.client.$transaction(operation, options);
  }

  async onApplicationShutdown() {
    await this.database?.$disconnect();
  }
}
