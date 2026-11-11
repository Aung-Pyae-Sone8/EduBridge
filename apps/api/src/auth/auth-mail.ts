import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  type OnApplicationShutdown,
} from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import type { AccountChallengeKind } from '../../generated/prisma/client.js';
import { API_CONFIG, type ApiConfig } from '../config.js';
import { requireAuthConfig } from './auth.config.js';

const subjects: Record<AccountChallengeKind, string> = {
  VERIFY_EMAIL: 'Verify your EduBridge email address',
  RESET_PASSWORD: 'Reset your EduBridge password',
  INSTRUCTOR_INVITE: 'Accept your EduBridge instructor invitation',
};

@Injectable()
export class AuthMail implements OnApplicationShutdown {
  private readonly logger = new Logger(AuthMail.name);
  private transport?: Transporter;

  constructor(@Inject(API_CONFIG) private readonly config: ApiConfig) {}

  assertAvailable() {
    const auth = requireAuthConfig(this.config.auth);
    if (!auth.smtpUrl || !auth.mailFrom) {
      throw new ServiceUnavailableException(
        'Account email delivery is unavailable',
      );
    }
    return { url: auth.smtpUrl, from: auth.mailFrom };
  }

  async send(kind: AccountChallengeKind, email: string, token: string) {
    const { url, from } = this.assertAvailable();
    try {
      if (!this.transport) {
        const relay = new URL(url);
        const secure = relay.protocol === 'smtps:';
        this.transport = nodemailer.createTransport({
          host: relay.hostname.replace(/^\[|\]$/g, ''),
          port: Number(relay.port || (secure ? 465 : 587)),
          secure,
          requireTLS: !secure,
          auth: relay.username
            ? {
                user: decodeURIComponent(relay.username),
                pass: decodeURIComponent(relay.password),
              }
            : undefined,
          connectionTimeout: 5000,
          greetingTimeout: 5000,
          socketTimeout: 10000,
          disableFileAccess: true,
          disableUrlAccess: true,
        });
      }
      await this.transport.sendMail({
        from,
        to: email,
        subject: subjects[kind],
        text: `${subjects[kind]}. Enter this single-use code in EduBridge:\n\n${token}\n\nIf you did not request this, you can ignore this message.`,
      });
    } catch {
      this.logger.warn({ event: 'auth.email_delivery_failed', kind });
    }
  }

  onApplicationShutdown() {
    this.transport?.close();
  }
}
