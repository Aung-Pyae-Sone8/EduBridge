import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { UnauthorizedException } from '@nestjs/common';
import { SignJWT } from 'jose';
import {
  Credentials,
  digestToken,
  opaqueToken,
} from '../src/auth/credentials.js';

const jwtSecret = opaqueToken();
const credentials = new Credentials({
  port: 3001,
  host: '127.0.0.1',
  logFormat: 'json',
  databaseUrl: undefined,
  redisUrl: undefined,
  auth: { jwtSecret },
});

test('password hashing uses Argon2id with unique salts and rejects invalid or missing credentials', async () => {
  const password = 'test password with multiple words';
  const [first, second] = await Promise.all([
    credentials.hash(password),
    credentials.hash(password),
  ]);
  assert.match(first, /^\$argon2id\$/);
  assert.notEqual(first, second);
  assert.equal(await credentials.verify(password, first), true);
  assert.equal(await credentials.verify('wrong password', first), false);
  assert.equal(await credentials.verify(password, null), false);
});

test('access tokens are scoped to the configured audience, issuer and expiration', async () => {
  const userId = randomUUID();
  const sessionId = randomUUID();
  const token = await credentials.sign(userId, sessionId);
  assert.deepEqual(await credentials.verifyAccess(token), {
    userId,
    sessionId,
  });
  const [header, payload, signature] = token.split('.');
  await assert.rejects(
    credentials.verifyAccess(`${header}.${payload}.A${signature}`),
    UnauthorizedException,
  );
  for (const input of [
    { aud: 'different-audience', iss: 'edubridge-api', exp: '5m' },
    { aud: 'edubridge-client', iss: 'different-issuer', exp: '5m' },
    { aud: 'edubridge-client', iss: 'edubridge-api', exp: '1s ago' },
  ]) {
    const invalid = await new SignJWT({ sid: sessionId })
      .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
      .setSubject(userId)
      .setAudience(input.aud)
      .setIssuer(input.iss)
      .setIssuedAt()
      .setExpirationTime(input.exp)
      .sign(new TextEncoder().encode(jwtSecret));
    await assert.rejects(
      credentials.verifyAccess(invalid),
      UnauthorizedException,
    );
  }
  const opaque = opaqueToken();
  assert.match(opaque, /^[A-Za-z0-9_-]{43}$/);
  assert.match(digestToken(opaque), /^[0-9a-f]{64}$/);
  assert.notEqual(digestToken(opaque), opaque);
});
