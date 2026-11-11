import {
  Controller,
  Get,
  Header,
  Inject,
  Injectable,
  Module,
  ServiceUnavailableException,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ApiExcludeController, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { ServiceHealth } from '@edubridge/shared-types';
import { Public } from '../auth/authorization.js';
import { LegacyHealthException, RawResponse } from '../common/http.js';
import { DatabaseModule } from '../database/database.module.js';
import { Dependencies } from '../dependencies.js';

const healthSchema = {
  type: 'object',
  required: ['status', 'service'],
  properties: {
    status: { type: 'string', enum: ['ok'] },
    service: { type: 'string', enum: ['api'] },
  },
};

const dependenciesSchema = {
  type: 'object',
  required: ['postgres', 'redis'],
  properties: {
    postgres: { type: 'string', enum: ['up', 'down', 'unconfigured'] },
    redis: { type: 'string', enum: ['up', 'down', 'unconfigured'] },
  },
};

@Injectable()
class HealthService {
  constructor(
    @Inject(Dependencies) private readonly dependencies: Dependencies,
  ) {}

  live(): ServiceHealth {
    return { status: 'ok', service: 'api' };
  }

  async readiness() {
    const dependencies = await this.dependencies.check();
    const status =
      dependencies.postgres !== 'up'
        ? 'unavailable'
        : dependencies.redis === 'up'
          ? 'ok'
          : 'degraded';
    return { status, dependencies };
  }
}

@Public()
@ApiTags('health')
@Controller('health')
class HealthController {
  constructor(@Inject(HealthService) private readonly health: HealthService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiResponse({
    status: 200,
    description: 'API process is live',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: healthSchema },
    },
  })
  live() {
    return this.health.live();
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  @ApiResponse({
    status: 200,
    description: 'Ready, possibly with degraded Redis',
    schema: {
      type: 'object',
      required: ['data'],
      properties: {
        data: {
          type: 'object',
          required: ['status', 'dependencies'],
          properties: {
            status: { type: 'string', enum: ['ok', 'degraded'] },
            dependencies: dependenciesSchema,
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 503,
    description: 'PostgreSQL is unavailable',
    schema: {
      type: 'object',
      required: ['error', 'requestId'],
      properties: {
        requestId: { type: 'string' },
        error: {
          type: 'object',
          required: ['statusCode', 'code', 'message', 'details'],
          properties: {
            statusCode: { type: 'integer', enum: [503] },
            code: { type: 'string', enum: ['SERVICE_UNAVAILABLE'] },
            message: { type: 'string' },
            details: dependenciesSchema,
          },
        },
      },
    },
  })
  async ready() {
    const readiness = await this.health.readiness();
    if (readiness.status === 'unavailable') {
      throw new ServiceUnavailableException(readiness);
    }
    return readiness;
  }
}

@Public()
@ApiExcludeController()
@RawResponse()
@Controller({ path: 'health', version: VERSION_NEUTRAL })
class InfrastructureHealthController {
  constructor(@Inject(HealthService) private readonly health: HealthService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  live() {
    return this.health.live();
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  async ready() {
    const readiness = await this.health.readiness();
    if (readiness.status === 'unavailable')
      throw new LegacyHealthException(readiness);
    return readiness;
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [HealthController, InfrastructureHealthController],
  providers: [Dependencies, HealthService],
})
export class HealthModule {}
