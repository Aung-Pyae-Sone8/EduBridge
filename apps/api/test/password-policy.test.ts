import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { validateSync } from 'class-validator';
import {
  LoginDto,
  NewPasswordDto,
  RegistrationDto,
  VerifyEmailDto,
} from '../src/auth/auth.dto.js';

const email = 'student@example.test';
const token = 'a'.repeat(43);

test('registration, reset and invitation passwords require all four character types and 8–128 characters', () => {
  for (const input of [
    Object.assign(new RegistrationDto(), { email, displayName: 'Student' }),
    Object.assign(new NewPasswordDto(), { token }),
  ]) {
    for (const password of [
      'Aa1!test',
      'Aa1!' + 'x'.repeat(124),
      'Aa1_မြန်မာ',
    ]) {
      input.password = password;
      assert.deepEqual(validateSync(input), []);
    }
    for (const password of [
      'Aa1!abc',
      'abcd123!',
      'ABCD123!',
      'Abcdefg!',
      'Abcdefg1',
      'Abcdef1 ',
      'Aa1!' + 'x'.repeat(125),
    ]) {
      input.password = password;
      assert.equal(validateSync(input)[0]?.property, 'password');
    }
  }
});

test('login and email verification accept existing passwords', () => {
  const password = 'existing passphrase';
  const login = Object.assign(new LoginDto(), {
    email,
    password,
    installationId: randomUUID(),
  });
  const verification = Object.assign(new VerifyEmailDto(), { token, password });
  assert.deepEqual(validateSync(login), []);
  assert.deepEqual(validateSync(verification), []);
});
