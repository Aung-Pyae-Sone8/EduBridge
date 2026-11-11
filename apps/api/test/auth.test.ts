import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createApp } from '../src/app.js';
import { AccountsService } from '../src/auth/accounts.service.js';
import { AuthMail } from '../src/auth/auth-mail.js';
import { Permission } from '../src/auth/authorization.js';
import { digestToken, opaqueToken } from '../src/auth/credentials.js';
import { PrismaService } from '../src/database/prisma.service.js';
import type { AccountChallengeKind } from '../generated/prisma/client.js';

const databaseUrl = process.env.TEST_AUTH_DATABASE_URL;
const redisUrl = process.env.TEST_REDIS_URL;
const webOrigin = 'https://edubridge.example.test';
const password = 'a long student password';
const newPassword = 'another long password';
type Tokens = { accessToken: string; refreshToken: string };

test(
  'authentication and authorization over HTTP',
  {
    skip:
      !(databaseUrl && redisUrl) &&
      'Set TEST_AUTH_DATABASE_URL and TEST_REDIS_URL',
  },
  async (context) => {
    const app = await createApp(
      {
        host: '127.0.0.1',
        port: 3001,
        logFormat: 'json',
        databaseUrl,
        redisUrl,
        auth: {
          jwtSecret: opaqueToken(),
          smtpUrl: 'smtps://example.test',
          mailFrom: 'auth@example.test',
          webOrigin,
        },
      },
      { logging: false },
    );
    const prisma = app.get(PrismaService).client;
    const domain = `${randomUUID()}.example.test`;
    const adminEmail = `admin@${domain}`;
    const studentEmail = `student@${domain}`;
    const instructorEmail = `instructor@${domain}`;
    const emails = [adminEmail, studentEmail, instructorEmail];
    context.after(async () => {
      try {
        const users = await prisma.user.findMany({
          where: { email: { in: emails } },
          select: { id: true },
        });
        const inScope = { in: users.map(({ id }) => id) };
        await prisma.$transaction([
          prisma.auditEvent.deleteMany({
            where: { OR: [{ actorId: inScope }, { targetUserId: inScope }] },
          }),
          prisma.refreshSession.deleteMany({ where: { userId: inScope } }),
          prisma.userDevice.deleteMany({ where: { userId: inScope } }),
          prisma.studentProfile.deleteMany({ where: { userId: inScope } }),
          prisma.instructorProfile.deleteMany({ where: { userId: inScope } }),
          prisma.user.deleteMany({ where: { id: inScope } }),
        ]);
      } finally {
        await app.close();
      }
    });
    const messages: {
      kind: AccountChallengeKind;
      email: string;
      token: string;
    }[] = [];
    context.mock.method(
      app.get(AuthMail),
      'send',
      async (kind: AccountChallengeKind, email: string, token: string) => {
        messages.push({ kind, email, token });
      },
    );
    const message = (kind: AccountChallengeKind, email: string) => {
      const result = messages
        .slice()
        .reverse()
        .find((entry) => entry.kind === kind && entry.email === email);
      assert.ok(result);
      return result.token;
    };
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1`;
    const request = (
      path: string,
      {
        method = 'GET',
        body,
        access,
        headers = {},
      }: {
        method?: string;
        body?: object;
        access?: string;
        headers?: Record<string, string>;
      } = {},
    ) =>
      fetch(`${base}${path}`, {
        method,
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(access ? { Authorization: `Bearer ${access}` } : {}),
          ...headers,
        },
        body: body && JSON.stringify(body),
      });
    const post = (path: string, body: object, access?: string) =>
      request(path, { method: 'POST', body, access });
    const login = (
      email: string,
      secret: string,
      installationId = randomUUID(),
    ) => post('/auth/login', { email, password: secret, installationId });
    const tokens = async (response: Response): Promise<Tokens> => {
      assert.equal(
        response.status,
        200,
        response.status !== 200 ? await response.text() : undefined,
      );
      return (await response.json()).data;
    };

    const accounts = app.get(AccountsService);
    const adminAccount = await accounts.bootstrapAdmin({
      email: adminEmail,
      displayName: 'Administrator',
      password,
    });
    await assert.rejects(
      accounts.bootstrapAdmin({
        email: `different@${domain}`,
        displayName: 'Other',
        password,
      }),
      /already exists/,
    );
    const admin = await tokens(await login(adminEmail, password));
    assert.equal((await request('/me')).status, 401);

    const register = {
      email: studentEmail.toUpperCase(),
      password,
      displayName: ' Student ',
    };
    assert.equal(
      (await post('/auth/register', { ...register, role: 'ADMIN' })).status,
      400,
    );
    const accepted = await post('/auth/register', register);
    assert.equal(accepted.status, 202);
    const duplicate = await post('/auth/register', register);
    assert.equal(duplicate.status, 202);
    assert.deepEqual(await duplicate.json(), await accepted.json());
    assert.equal((await login(studentEmail, password)).status, 401);

    const verifyCode = message('VERIFY_EMAIL', studentEmail);
    const studentRecord = await prisma.user.findUniqueOrThrow({
      where: { email: studentEmail },
      include: { role: true },
    });
    assert.equal(studentRecord.role.code, 'STUDENT');
    assert.match(studentRecord.passwordHash ?? '', /^\$argon2id\$/);
    assert.equal(
      (
        await prisma.accountChallenge.findUniqueOrThrow({
          where: {
            userId_kind: { userId: studentRecord.id, kind: 'VERIFY_EMAIL' },
          },
        })
      ).tokenHash,
      digestToken(verifyCode),
    );
    assert.equal(
      (
        await post('/auth/verify-email', {
          token: verifyCode,
          password: newPassword,
        })
      ).status,
      400,
    );
    assert.equal(
      (await post('/auth/verify-email', { token: verifyCode, password }))
        .status,
      200,
    );
    assert.equal(
      (await post('/auth/verify-email', { token: verifyCode, password }))
        .status,
      400,
    );

    const student = await tokens(await login(studentEmail, password));
    assert.equal(
      (
        await prisma.refreshSession.findUniqueOrThrow({
          where: { tokenHash: digestToken(student.refreshToken) },
        })
      ).userId,
      studentRecord.id,
    );
    const profile = await request('/me', { access: student.accessToken });
    const profileBody = (await profile.json()).data;
    assert.equal(profileBody.displayName, 'Student');
    assert.equal(profileBody.role.code, 'STUDENT');
    assert.equal(profileBody.passwordHash, undefined);
    assert.equal(
      (
        await request('/me', {
          method: 'PATCH',
          access: student.accessToken,
          body: { displayName: 'Updated' },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await request('/me', {
          method: 'PATCH',
          access: student.accessToken,
          body: { displayName: 'Updated', role: 'ADMIN' },
        })
      ).status,
      400,
    );
    assert.equal(
      (await request('/admin/users', { access: student.accessToken })).status,
      403,
    );

    const provision = {
      email: instructorEmail,
      displayName: 'Instructor',
      reason: 'Approved onboarding',
    };
    assert.equal(
      (await post('/admin/users/instructors', provision, student.accessToken))
        .status,
      403,
    );
    const invitation = await post(
      '/admin/users/instructors',
      provision,
      admin.accessToken,
    );
    assert.equal(
      invitation.status,
      201,
      invitation.status === 201 ? undefined : await invitation.text(),
    );
    const instructorId = (await invitation.json()).data.id;
    assert.equal((await login(instructorEmail, password)).status, 401);
    const originalInvite = message('INSTRUCTOR_INVITE', instructorEmail);
    assert.equal(
      (await post('/auth/resend-verification', { email: instructorEmail }))
        .status,
      202,
    );
    const invite = message('INSTRUCTOR_INVITE', instructorEmail);
    assert.notEqual(invite, originalInvite);
    assert.equal(
      (
        await post('/auth/accept-invitation', {
          token: originalInvite,
          password,
        })
      ).status,
      400,
    );
    assert.equal(
      (await post('/auth/verify-email', { token: invite, password })).status,
      400,
    );
    assert.equal(
      (await post('/auth/accept-invitation', { token: invite, password }))
        .status,
      200,
    );
    const instructor = await tokens(await login(instructorEmail, password));
    const filtered = await request('/admin/users?role=INSTRUCTOR', {
      access: admin.accessToken,
    });
    assert.equal(filtered.status, 200);
    const filteredAccounts = (await filtered.json()).data.items;
    assert.ok(
      filteredAccounts.some(
        (account: { id: string }) => account.id === instructorId,
      ),
    );
    assert.ok(
      filteredAccounts.every(
        (account: { role: { code: string } }) =>
          account.role.code === 'INSTRUCTOR',
      ),
    );
    assert.equal(
      (await request('/admin/users', { access: instructor.accessToken }))
        .status,
      403,
    );
    const adminList = await request(
      `/admin/users?email=${encodeURIComponent(instructorEmail)}`,
      { access: admin.accessToken },
    );
    assert.equal(adminList.status, 200);
    assert.equal(
      (await adminList.json()).data.items[0].role.code,
      'INSTRUCTOR',
    );

    const roles = await prisma.role.findMany({
      where: { code: { in: ['STUDENT', 'INSTRUCTOR', 'ADMIN'] } },
      select: {
        code: true,
        permissions: { select: { permission: { select: { code: true } } } },
      },
    });
    const rolePermissions = Object.fromEntries(
      roles.map((role) => [
        role.code,
        role.permissions.map(({ permission }) => permission.code),
      ]),
    );
    assert.ok(rolePermissions.STUDENT?.includes(Permission.TakeQuizzes));
    assert.ok(
      rolePermissions.INSTRUCTOR?.includes(Permission.ManageOwnCourses),
    );
    assert.ok(rolePermissions.ADMIN?.includes(Permission.ManageUsers));
    assert.ok(!rolePermissions.STUDENT?.includes(Permission.ManageUsers));

    const adminGrant = await prisma.rolePermission.findFirstOrThrow({
      where: {
        role: { code: 'ADMIN' },
        permission: { code: Permission.ManageUsers },
      },
      select: { roleId: true, permissionId: true },
    });
    try {
      await prisma.rolePermission.delete({
        where: { roleId_permissionId: adminGrant },
      });
      assert.equal(
        (await request('/admin/users', { access: admin.accessToken })).status,
        403,
      );
    } finally {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: adminGrant },
        create: adminGrant,
        update: {},
      });
    }

    const sessions = await request('/me/sessions', {
      access: student.accessToken,
    });
    const ownedSession = (await sessions.json()).data.items[0];
    assert.equal(ownedSession.current, true);
    assert.equal(ownedSession.tokenHash, undefined);
    assert.equal(
      (
        await request(`/me/sessions/${ownedSession.id}`, {
          method: 'DELETE',
          access: instructor.accessToken,
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await request(`/me/devices/${ownedSession.device.id}`, {
          method: 'DELETE',
          access: instructor.accessToken,
        })
      ).status,
      404,
    );

    const rotated = await Promise.all([
      post('/auth/refresh', { refreshToken: student.refreshToken }),
      post('/auth/refresh', { refreshToken: student.refreshToken }),
    ]);
    assert.deepEqual(
      rotated.map((response) => response.status).sort(),
      [200, 401],
    );
    const replacement = await tokens(rotated.find((response) => response.ok)!);
    assert.notEqual(replacement.refreshToken, student.refreshToken);
    assert.equal(
      (await request('/me', { access: replacement.accessToken })).status,
      401,
    );
    assert.equal(
      (await post('/auth/refresh', { refreshToken: replacement.refreshToken }))
        .status,
      401,
    );

    const cookieLogin = await request('/auth/login', {
      method: 'POST',
      headers: { Origin: webOrigin },
      body: {
        email: studentEmail,
        password,
        installationId: randomUUID(),
        transport: 'cookie',
      },
    });
    assert.equal(cookieLogin.status, 200);
    const setCookie = cookieLogin.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /^__Host-edubridge-refresh=/);
    assert.match(setCookie, /Path=\/; .*HttpOnly; Secure; SameSite=Strict/);
    const cookie = setCookie.split(';')[0]!;
    assert.equal((await cookieLogin.json()).data.refreshToken, undefined);
    assert.equal(
      (
        await request('/auth/refresh', {
          method: 'POST',
          headers: {
            Cookie: cookie,
            Origin: 'https://unexpected.example.test',
          },
        })
      ).status,
      403,
    );
    const cookieRefresh = await request('/auth/refresh', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: webOrigin },
    });
    assert.equal(cookieRefresh.status, 200);
    assert.equal((await cookieRefresh.json()).data.refreshToken, undefined);

    const oldSession = await tokens(await login(studentEmail, password));
    const resetKnown = await post('/auth/forgot-password', {
      email: studentEmail,
    });
    const resetUnknown = await post('/auth/forgot-password', {
      email: `unknown@${domain}`,
    });
    assert.equal(resetKnown.status, 202);
    assert.equal(resetUnknown.status, 202);
    assert.deepEqual(await resetKnown.json(), await resetUnknown.json());
    const resetToken = message('RESET_PASSWORD', studentEmail);
    assert.equal(
      (
        await post('/auth/reset-password', {
          token: resetToken,
          password: newPassword,
        })
      ).status,
      200,
    );
    assert.equal(
      (await post('/auth/reset-password', { token: resetToken, password }))
        .status,
      400,
    );
    assert.equal(
      (await request('/me', { access: oldSession.accessToken })).status,
      401,
    );
    assert.equal(
      (await post('/auth/refresh', { refreshToken: oldSession.refreshToken }))
        .status,
      401,
    );
    const resetSession = await tokens(await login(studentEmail, newPassword));
    const resetDevices = (
      await (
        await request('/me/devices', { access: resetSession.accessToken })
      ).json()
    ).data.items;
    const currentDevice = (
      await (
        await request('/me/sessions', { access: resetSession.accessToken })
      ).json()
    ).data.items[0].device.id;
    assert.ok(
      resetDevices.some(
        (device: { id: string }) => device.id === currentDevice,
      ),
    );
    assert.equal(
      (
        await request(`/me/devices/${currentDevice}`, {
          method: 'DELETE',
          access: resetSession.accessToken,
        })
      ).status,
      204,
    );
    assert.equal(
      (await request('/me', { access: resetSession.accessToken })).status,
      401,
    );

    const setStatus = (id: string, active: boolean) =>
      request(`/admin/users/${id}/status`, {
        method: 'PATCH',
        access: admin.accessToken,
        body: { active, reason: 'Administrative review' },
      });
    assert.equal((await setStatus(adminAccount.id, false)).status, 409);
    assert.equal((await setStatus(instructorId, false)).status, 200);
    assert.equal(
      (await request('/me', { access: instructor.accessToken })).status,
      401,
    );
    assert.equal(
      (await post('/auth/refresh', { refreshToken: instructor.refreshToken }))
        .status,
      401,
    );
    assert.equal((await login(instructorEmail, password)).status, 401);
    assert.equal((await setStatus(instructorId, true)).status, 200);
    const reactivated = await tokens(await login(instructorEmail, password));
    assert.equal(
      (await post('/auth/logout', {}, reactivated.accessToken)).status,
      200,
    );
    assert.equal(
      (await post('/auth/refresh', { refreshToken: reactivated.refreshToken }))
        .status,
      401,
    );

    const audit = await prisma.auditEvent.findMany({
      where: { targetUserId: instructorId },
      select: { action: true },
    });
    assert.deepEqual(audit.map(({ action }) => action).sort(), [
      'DISABLE_ACCOUNT',
      'ENABLE_ACCOUNT',
      'PROVISION_INSTRUCTOR',
    ]);

    const unknown = `rate-limit@${domain}`;
    for (let attempt = 0; attempt < 8; attempt++) {
      assert.equal((await login(unknown, password)).status, 401);
    }
    const limited = await login(unknown, password);
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
  },
);
