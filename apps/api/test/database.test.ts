import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { ServiceUnavailableException } from '@nestjs/common';
import { createApp } from '../src/app.js';
import type { ApiConfig } from '../src/config.js';
import { PrismaService } from '../src/database/prisma.service.js';

const config: ApiConfig = {
  host: '127.0.0.1',
  port: 3001,
  logFormat: 'json',
  databaseUrl: process.env.TEST_DATABASE_URL,
  redisUrl: process.env.TEST_REDIS_URL,
};

test('Prisma reports an unconfigured database and prevents queries', async () => {
  const prisma = new PrismaService({ ...config, databaseUrl: undefined });
  assert.equal(await prisma.check(), 'unconfigured');
  assert.throws(() => prisma.client, ServiceUnavailableException);
  await prisma.onApplicationShutdown();
});

test(
  'migrated PostgreSQL enforces constraints and rolls back transactions',
  {
    skip:
      !config.databaseUrl &&
      'Set TEST_DATABASE_URL to a migrated disposable database',
  },
  async (context) => {
    const prisma = new PrismaService(config);
    context.after(() => prisma.onApplicationShutdown());
    assert.equal(await prisma.check(), 'up');

    const code = `t-${randomUUID()}`;
    const rollback = new Error('intentional rollback');
    await assert.rejects(
      prisma.transaction(async (tx) => {
        await tx.role.create({ data: { code } });
        throw rollback;
      }),
      rollback,
    );
    assert.equal(
      await prisma.client.role.findUnique({ where: { code } }),
      null,
    );

    // The FK deliberately points at a different course from the enrollment.
    await assert.rejects(
      prisma.transaction(async (tx) => {
        const role = await tx.role.create({ data: { code } });
        const student = await tx.user.create({
          data: {
            roleId: role.id,
            email: `${code}@example.test`,
            displayName: 'Student',
            passwordHash: 'fixture',
            studentProfile: { create: {} },
          },
        });
        const instructor = await tx.user.create({
          data: {
            roleId: role.id,
            email: `instructor-${code}@example.test`,
            displayName: 'Instructor',
            passwordHash: 'fixture',
            instructorProfile: { create: {} },
          },
        });
        const category = await tx.courseCategory.create({
          data: { slug: code, label: 'Fixture' },
        });
        const base = {
          categoryId: category.id,
          instructorId: instructor.id,
          level: 'BEGINNER' as const,
          title: 'Fixture',
          summary: 'Fixture',
        };
        const course = await tx.course.create({
          data: { ...base, slug: code },
        });
        const otherCourse = await tx.course.create({
          data: { ...base, slug: `${code}-other` },
        });
        const section = await tx.courseSection.create({
          data: { courseId: otherCourse.id, title: 'Fixture', position: 1 },
        });
        const lesson = await tx.lesson.create({
          data: {
            courseId: otherCourse.id,
            sectionId: section.id,
            title: 'Fixture',
            body: 'Fixture',
            position: 1,
          },
        });
        const enrollment = await tx.enrollment.create({
          data: { courseId: course.id, studentId: student.id },
        });
        await tx.lessonProgress.create({
          data: {
            enrollmentId: enrollment.id,
            lessonId: lesson.id,
            courseId: course.id,
          },
        });
      }),
      { code: 'P2003' },
    );

    await assert.rejects(
      prisma.transaction(async (tx) => {
        const role = await tx.role.create({ data: { code } });
        await tx.$executeRaw`INSERT INTO "User" ("id", "roleId", "email", "displayName", "passwordHash", "updatedAt")
      VALUES (${randomUUID()}::uuid, ${role.id}::uuid, 'UPPER@example.test', 'Fixture', 'fixture', now())`;
      }),
      /User_email_normalized_check/,
    );

    assert.equal(
      await prisma.client.role.findUnique({ where: { code } }),
      null,
    );
  },
);

test(
  'versioned readiness reports live dependencies',
  {
    skip:
      !config.databaseUrl &&
      'Set TEST_DATABASE_URL to run dependency readiness checks',
  },
  async (context) => {
    const app = await createApp(config, { logging: false });
    context.after(() => app.close());
    await app.listen(0, config.host);
    const response = await fetch(`${await app.getUrl()}/api/v1/health/ready`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      data: {
        status: config.redisUrl ? 'ok' : 'degraded',
        dependencies: {
          postgres: 'up',
          redis: config.redisUrl ? 'up' : 'unconfigured',
        },
      },
    });
  },
);
