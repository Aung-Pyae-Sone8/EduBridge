import { isIP } from 'node:net';
import { ServiceUnavailableException } from '@nestjs/common';

export interface AuthConfig {
  jwtSecret: string;
  smtpUrl?: string;
  mailFrom?: string;
  webOrigin?: string;
  trustedProxyIps?: string[];
}

export function loadAuthConfig(): AuthConfig | undefined {
  const jwtSecret = process.env.AUTH_JWT_SECRET;
  if (!jwtSecret) return undefined;
  if (Buffer.byteLength(jwtSecret) < 32) {
    throw new Error('AUTH_JWT_SECRET must contain at least 32 bytes');
  }
  const smtpUrl = process.env.AUTH_SMTP_URL;
  if (smtpUrl && !['smtp:', 'smtps:'].includes(new URL(smtpUrl).protocol)) {
    throw new Error('AUTH_SMTP_URL must use smtp or smtps');
  }
  const webOrigin = process.env.AUTH_WEB_ORIGIN;
  if (webOrigin) {
    const origin = new URL(webOrigin);
    if (
      origin.origin !== webOrigin ||
      !['https:', 'http:'].includes(origin.protocol) ||
      (origin.protocol === 'http:' &&
        !['localhost', '127.0.0.1'].includes(origin.hostname))
    ) {
      throw new Error(
        'AUTH_WEB_ORIGIN must be an HTTPS origin or a local HTTP origin',
      );
    }
  }
  const trustedProxyIps = process.env.AUTH_TRUST_PROXY_IPS?.split(',').map(
    (ip) => ip.trim(),
  );
  if (trustedProxyIps?.some((ip) => isIP(ip) === 0)) {
    throw new Error(
      'AUTH_TRUST_PROXY_IPS must contain comma-separated IP addresses',
    );
  }
  return {
    jwtSecret,
    smtpUrl,
    mailFrom: process.env.AUTH_MAIL_FROM,
    webOrigin,
    trustedProxyIps,
  };
}

export function requireAuthConfig(config?: AuthConfig) {
  if (!config)
    throw new ServiceUnavailableException('Authentication is unavailable');
  return config;
}
