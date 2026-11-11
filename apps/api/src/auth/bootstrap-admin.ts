import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ConflictException } from '@nestjs/common';
import { createApp } from '../app.js';
import { loadConfig } from '../config.js';
import { AccountsService } from './accounts.service.js';
import { RegistrationDto } from './auth.dto.js';

async function bootstrap() {
  const input = plainToInstance(RegistrationDto, {
    email: process.env.BOOTSTRAP_ADMIN_EMAIL,
    displayName: process.env.BOOTSTRAP_ADMIN_NAME,
    password: process.env.BOOTSTRAP_ADMIN_PASSWORD,
  });
  if ((await validate(input)).length > 0) {
    console.error(
      'Set valid BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME, and BOOTSTRAP_ADMIN_PASSWORD values.',
    );
    process.exitCode = 1;
    return;
  }

  const app = await createApp(loadConfig(), { logging: false });
  try {
    await app.get(AccountsService).bootstrapAdmin(input);
    console.log('Initial administrator created.');
  } finally {
    await app.close();
  }
}

void bootstrap().catch((error: unknown) => {
  console.error(
    error instanceof ConflictException
      ? 'An administrator account already exists.'
      : 'Administrator setup failed.',
  );
  process.exitCode = 1;
});
