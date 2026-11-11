import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { argon2id, hash, verify } from 'argon2';
import { SignJWT, jwtVerify } from 'jose';
import { API_CONFIG, type ApiConfig } from '../config.js';
import { requireAuthConfig } from './auth.config.js';

export const ACCESS_SECONDS = 5 * 60;
export const SESSION_SECONDS = 30 * 24 * 60 * 60;
const ISSUER = 'edubridge-api';
const AUDIENCE = 'edubridge-client';

export const digestToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');
export const opaqueToken = () => randomBytes(32).toString('base64url');
const passwordOptions = {
  type: argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

@Injectable()
export class Credentials {
  private dummyHash?: Promise<string>;

  constructor(@Inject(API_CONFIG) private readonly config: ApiConfig) {}

  hash(password: string) {
    return hash(password, passwordOptions);
  }

  async verify(password: string, storedHash?: string | null) {
    if (storedHash?.startsWith('$argon2id$')) {
      return verify(storedHash, password);
    }
    this.dummyHash ??= this.hash(opaqueToken());
    await verify(await this.dummyHash, password);
    return false;
  }

  private signingKey() {
    return new TextEncoder().encode(
      requireAuthConfig(this.config.auth).jwtSecret,
    );
  }

  sign(userId: string, sessionId: string) {
    return new SignJWT({ sid: sessionId })
      .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_SECONDS}s`)
      .sign(this.signingKey());
  }

  async verifyAccess(token: string) {
    const key = this.signingKey();
    try {
      const { payload } = await jwtVerify(token, key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
        typ: 'at+jwt',
        requiredClaims: ['sub', 'sid', 'iat', 'exp'],
      });
      if (typeof payload.sub === 'string' && typeof payload.sid === 'string') {
        return { userId: payload.sub, sessionId: payload.sid };
      }
    } catch {
      // Keep token parsing and verification failures indistinguishable.
    }
    throw new UnauthorizedException('Invalid or expired access token');
  }
}
