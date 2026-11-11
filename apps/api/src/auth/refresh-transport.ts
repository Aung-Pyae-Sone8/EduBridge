import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { API_CONFIG, type ApiConfig } from '../config.js';

const COOKIE = '__Host-edubridge-refresh';
const OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: '/',
} as const;

@Injectable()
export class RefreshTransport {
  constructor(@Inject(API_CONFIG) private readonly config: ApiConfig) {}

  requireWebOrigin(request: Request) {
    if (
      !this.config.auth?.webOrigin ||
      request.get('origin') !== this.config.auth.webOrigin
    ) {
      throw new ForbiddenException('Request origin is not allowed');
    }
  }

  read(request: Request, bodyToken?: string) {
    const cookies = (request.get('cookie') ?? '')
      .split(';')
      .map((part) => part.trim())
      .filter((part) => part.startsWith(`${COOKIE}=`));
    if (cookies.length > 1 || (cookies.length && bodyToken)) {
      throw new BadRequestException('Use one refresh credential');
    }
    if (bodyToken) return { token: bodyToken, transport: 'token' as const };
    const token = cookies[0]?.slice(COOKIE.length + 1);
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new UnauthorizedException('Refresh token required');
    }
    this.requireWebOrigin(request);
    return { token, transport: 'cookie' as const };
  }

  respond(
    response: Response,
    transport: 'token' | 'cookie',
    {
      refreshToken,
      refreshExpiresAt,
      ...access
    }: {
      refreshToken: string;
      refreshExpiresAt: Date;
      accessToken: string;
      expiresIn: number;
      tokenType: 'Bearer';
    },
  ) {
    if (transport === 'token')
      return { ...access, refreshToken, refreshExpiresAt };
    response.cookie(COOKIE, refreshToken, {
      ...OPTIONS,
      expires: refreshExpiresAt,
    });
    return { ...access, refreshExpiresAt };
  }

  clear(response: Response) {
    response.clearCookie(COOKIE, OPTIONS);
  }
}
