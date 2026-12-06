import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serviceHealthSchema } from '@edubridge/shared-validation';
import { createApp } from '../src/app.js';

test('API responds over HTTP and reports missing readiness dependencies', async (context) => {
  const app = await createApp(
    {
      host: '127.0.0.1',
      port: 3001,
      logFormat: 'pretty',
      databaseUrl: undefined,
      redisUrl: undefined,
    },
    { logging: false },
  );
  context.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();
  const live = await fetch(`${url}/health`);
  assert.equal(live.status, 200);
  assert.equal(live.headers.get('cache-control'), 'no-store');
  assert.deepEqual(serviceHealthSchema.parse(await live.json()), {
    status: 'ok',
    service: 'api',
  });

  const ready = await fetch(`${url}/health/ready`);
  assert.equal(ready.status, 503);
  assert.deepEqual(await ready.json(), {
    status: 'unavailable',
    dependencies: { postgres: 'unconfigured', redis: 'unconfigured' },
  });
});

test('versioned API uses response envelopes and publishes OpenAPI', async (context) => {
  const app = await createApp(
    {
      host: '127.0.0.1',
      port: 3001,
      logFormat: 'json',
      databaseUrl: undefined,
      redisUrl: undefined,
      auth: { jwtSecret: 'local-test-secret-with-at-least-32-bytes' },
    },
    { logging: false },
  );
  context.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();
  assert.equal((await fetch(`${url}/api/v1/me`)).status, 401);
  assert.equal(
    (
      await fetch(`${url}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
    ).status,
    503,
  );
  const live = await fetch(`${url}/api/v1/health`);
  assert.equal(live.status, 200);
  assert.deepEqual(await live.json(), {
    data: { status: 'ok', service: 'api' },
  });

  const ready = await fetch(`${url}/api/v1/health/ready`);
  assert.equal(ready.status, 503);
  assert.deepEqual(await ready.json(), {
    error: {
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Service Unavailable',
      details: { postgres: 'unconfigured', redis: 'unconfigured' },
    },
    requestId: ready.headers.get('x-request-id'),
  });

  const missing = await fetch(`${url}/api/v2/health`);
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error.code, 'NOT_FOUND');

  const docs = await fetch(`${url}/api/v1/docs-json`);
  assert.equal(docs.status, 200);
  const document = await docs.json();
  assert.ok(document.paths['/api/v1/health'].get);
  assert.ok(document.paths['/api/v1/health/ready'].get);
  assert.ok(document.paths['/api/v1/auth/login'].post);
  assert.ok(document.paths['/api/v1/courses'].get);
  const uploadContent =
    document.paths['/api/v1/uploads'].post.requestBody.content;
  for (const type of ['video/mp4', 'video/webm', 'video/quicktime'])
    assert.ok(uploadContent[type]);
  assert.deepEqual(
    document.paths['/api/v1/admin/courses/{courseId}/approve'].post.security,
    [{ bearer: [] }],
  );
  assert.deepEqual(document.paths['/api/v1/me'].get.security, [{ bearer: [] }]);
  assert.ok(
    document.paths['/api/v1/courses/{courseId}/lessons/{lessonId}/progress']
      .put,
  );
  assert.ok(
    document.paths['/api/v1/courses/{courseId}/quizzes/{quizId}/attempts'].post,
  );
  assert.ok(
    document.paths[
      '/api/v1/courses/{courseId}/assignments/{assignmentId}/uploads'
    ].post.requestBody.content['application/pdf'],
  );
  assert.deepEqual(
    document.paths['/api/v1/admin/analytics/learning'].get.security,
    [{ bearer: [] }],
  );
  assert.equal(document.paths['/health'], undefined);
});
