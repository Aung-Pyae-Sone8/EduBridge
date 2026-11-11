import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DatabaseModule } from '../database/database.module.js';
import { AccountsService } from './accounts.service.js';
import { AuthMail } from './auth-mail.js';
import {
  AccountAdminController,
  AccountController,
  AuthController,
} from './auth.controller.js';
import { AccessGuard } from './authorization.js';
import { Credentials } from './credentials.js';
import { AuthRateLimit } from './rate-limit.js';
import { RefreshTransport } from './refresh-transport.js';
import { SessionsService } from './sessions.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [AuthController, AccountController, AccountAdminController],
  providers: [
    AccountsService,
    SessionsService,
    AuthMail,
    Credentials,
    RefreshTransport,
    AuthRateLimit,
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
  exports: [AccountsService],
})
export class AuthModule {}
