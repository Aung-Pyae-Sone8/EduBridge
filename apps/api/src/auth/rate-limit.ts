import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { Redis } from 'ioredis';
import { API_CONFIG, type ApiConfig } from '../config.js';
import { requireAuthConfig } from './auth.config.js';
import { normalizeEmail } from './auth.dto.js';
import { digestToken } from './credentials.js';

const AUTH_LIMIT = Symbol('authLimit');
export const AuthLimit = (
  policy: string,
  limit: number,
  accountLimit?: number,
) => SetMetadata(AUTH_LIMIT, { policy, limit, accountLimit });
const WINDOW_SECONDS = 60;
const INCREMENT = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
  return { count, redis.call('TTL', KEYS[1]) }
`;

@Injectable()
export class AuthRateLimit implements CanActivate, OnApplicationShutdown {
  private redis?: Redis;

  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  private client() {
    if (!this.config.redisUrl)
      throw new ServiceUnavailableException(
        'Authentication rate limiting is unavailable',
      );
    if (!this.redis) {
      this.redis = new Redis(this.config.redisUrl, {
        maxRetriesPerRequest: 1,
        commandTimeout: 1200,
        connectTimeout: 1000,
      });
      this.redis.on('error', () => {
        // Commands surface outages through the fail-closed guard.
      });
    }
    return this.redis;
  }

  async canActivate(context: ExecutionContext) {
    requireAuthConfig(this.config.auth);
    const { policy, limit, accountLimit } = this.reflector.get<{
      policy: string;
      limit: number;
      accountLimit?: number;
    }>(AUTH_LIMIT, context.getHandler()) ?? {
      policy: 'authenticated',
      limit: 60,
    };
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const email: unknown = request.body?.email;
    const ip = request.ip ?? request.socket.remoteAddress ?? 'unknown';
    const limits = [{ key: `ip:${digestToken(ip)}`, limit }];
    if (accountLimit && typeof email === 'string' && email.length <= 254) {
      limits.push({
        key: `email:${digestToken(normalizeEmail(email))}`,
        limit: accountLimit,
      });
    }
    let retryAfter = 0;
    try {
      const redis = this.client();
      for (const entry of limits) {
        const [count, ttl] = (await redis.eval(
          INCREMENT,
          1,
          `edubridge:auth:${policy}:${entry.key}`,
          WINDOW_SECONDS,
        )) as [number, number];
        if (count > entry.limit) {
          retryAfter = Math.max(1, ttl);
          break;
        }
      }
    } catch {
      throw new ServiceUnavailableException(
        'Authentication rate limiting is unavailable',
      );
    }
    if (retryAfter) {
      http.getResponse<Response>().setHeader('Retry-After', String(retryAfter));
      throw new HttpException('Too many authentication requests', 429);
    }
    return true;
  }

  onApplicationShutdown() {
    this.redis?.disconnect();
  }
}
