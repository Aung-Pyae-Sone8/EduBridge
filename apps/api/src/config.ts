import 'dotenv/config';
import { loadAuthConfig, type AuthConfig } from './auth/auth.config.js';
import { loadMediaConfig, type MediaConfig } from './uploads/media.config.js';

function optionalUrl(name: string, protocols: string[]): string | undefined {
  const value = process.env[name];
  if (!value) return undefined;

  try {
    const url = new URL(value);
    if (protocols.includes(url.protocol) && url.hostname) return value;
  } catch {
    // Report the variable name without leaking its contents.
  }
  throw new Error(`${name} must be a valid ${protocols.join(' or ')} URL`);
}

export function loadConfig() {
  const port = Number(process.env.PORT ?? '3001');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer from 1 to 65535');
  }

  const logFormat = process.env.LOG_FORMAT ?? 'pretty';
  if (logFormat !== 'pretty' && logFormat !== 'json') {
    throw new Error('LOG_FORMAT must be pretty or json');
  }

  return {
    port,
    host: process.env.HOST ?? '127.0.0.1',
    logFormat,
    databaseUrl: optionalUrl('DATABASE_URL', ['postgres:', 'postgresql:']),
    auth: loadAuthConfig(),
    media: loadMediaConfig(),
    redisUrl: optionalUrl('REDIS_URL', ['redis:', 'rediss:']),
  };
}

export type ApiConfig = Omit<
  ReturnType<typeof loadConfig>,
  'auth' | 'media'
> & {
  auth?: AuthConfig;
  media?: MediaConfig;
};

export const API_CONFIG = Symbol('API_CONFIG');
