import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { NextRequest } from 'next/server';
import { api } from '../lib/api';
import { backendRoute } from '../lib/backend-policy';
import { dashboardLocation } from '../lib/dashboard-sections';
import { newCourseSlug, resourceContentType } from '../lib/management';
import { DELETE, GET, POST } from '../app/api/platform/[...path]/route';

const id = '0fce4465-725c-4794-8dc0-425eb095780d';
test('the management navigation recognizes role-specific course sections', () => {
  assert.equal(
    dashboardLocation('INSTRUCTOR', ['courses', id, 'quizzes'])?.tab,
    'quizzes',
  );
  assert.equal(dashboardLocation('INSTRUCTOR', ['courses', id, 'other']), null);
  assert.equal(
    dashboardLocation('STUDENT', ['courses', id, 'analytics']),
    null,
  );
  assert.equal(dashboardLocation('ADMIN', ['moderation', id])?.id, id);
  assert.equal(dashboardLocation('INSTRUCTOR', ['reports']), null);
  assert.equal(
    dashboardLocation('INSTRUCTOR', ['notifications'])?.screen,
    'notifications',
  );
});

test('removing admin analytics preserves the overview and instructor analytics', () => {
  assert.equal(dashboardLocation('ADMIN', ['analytics']), null);
  assert.equal(dashboardLocation('ADMIN', [])?.screen, 'overview');
  assert.equal(
    dashboardLocation('INSTRUCTOR', ['courses', id, 'analytics'])?.tab,
    'analytics',
  );
});

test('the adapter permits only explicitly supported management methods', () => {
  assert.equal(backendRoute('DELETE', `admin/categories/${id}`), 'private');
  assert.equal(
    backendRoute('GET', `instructor/courses/${id}/enrollments`),
    'private',
  );
  assert.equal(backendRoute('POST', 'uploads'), 'media-upload');
  assert.equal(backendRoute('GET', 'uploads'), undefined);
  assert.equal(backendRoute('DELETE', `admin/users/${id}`), undefined);
  assert.equal(backendRoute('POST', `admin/courses/${id}/publish`), undefined);
});

function configurePlatform(context: TestContext) {
  const environment = {
    API_BASE_URL: process.env.API_BASE_URL,
    WEB_ORIGIN: process.env.WEB_ORIGIN,
  };
  process.env.API_BASE_URL = 'https://backend.example.test';
  process.env.WEB_ORIGIN = 'https://web.example.test';
  context.after(() => {
    for (const [key, value] of Object.entries(environment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

test('bodyless management deletes reach the API and return an empty 204', async (context) => {
  configurePlatform(context);
  const course = `instructor/courses/${id}`;
  const paths = [
    `admin/categories/${id}`,
    `${course}/sections/${id}`,
    `${course}/lessons/${id}`,
    `${course}/lessons/${id}/resources/${id}`,
    `${course}/quizzes/${id}`,
    `${course}/assignments/${id}`,
  ];
  const forwarded: [string, RequestInit][] = [];
  context.mock.method(
    globalThis,
    'fetch',
    async (url: string, init: RequestInit) => {
      forwarded.push([url, init]);
      return new Response(null, { status: 204 });
    },
  );
  for (const path of paths) {
    const url = `https://web.example.test/api/platform/${path}`;
    const params = { params: Promise.resolve({ path: path.split('/') }) };
    const options = {
      method: 'DELETE',
      headers: {
        origin: 'https://web.example.test',
        cookie: 'edubridge_access=fixture',
      },
      duplex: 'half' as const,
      // Next.js can expose an empty stream without either content header.
      body: new ReadableStream({
        start(controller) {
          controller.close();
        },
      }),
    };
    const response = await DELETE(new NextRequest(url, options), params);
    assert.equal(response.status, 204, path);
    assert.equal(response.body, null);
    const [target, init] = forwarded.at(-1)!;
    assert.equal(target, `https://backend.example.test/api/v1/${path}`);
    assert.equal(init.method, 'DELETE');
    assert.equal(init.body, undefined);
    const headers = new Headers(init.headers);
    assert.equal(headers.get('authorization'), 'Bearer fixture');
    assert.equal(headers.has('content-type'), false);
    const invalid = new NextRequest(url, { ...options, body: 'unexpected' });
    assert.equal((await DELETE(invalid, params)).status, 415);
  }
  assert.equal(forwarded.length, paths.length);
});

test('removing a resource accepts a 204 without a JSON envelope', async () => {
  const result = await api<void>(
    `/instructor/courses/${id}/lessons/${id}/resources/${id}`,
    {
      method: 'DELETE',
      adapter: async (config) => {
        assert.equal(config.data, undefined);
        return {
          config,
          data: null,
          headers: {},
          status: 204,
          statusText: 'No Content',
        };
      },
    },
  );
  assert.equal(result, undefined);
});

test('course thumbnail requests forward image bytes without a session', async (context) => {
  configurePlatform(context);
  const path = `courses/thumbnails/${id}`;
  const bytes = new Uint8Array([1, 2, 3]);
  context.mock.method(
    globalThis,
    'fetch',
    async (url: string, init: RequestInit) => {
      assert.equal(url, `https://backend.example.test/api/v1/${path}`);
      assert.equal(new Headers(init.headers).has('authorization'), false);
      return new Response(bytes, { headers: { 'content-type': 'image/webp' } });
    },
  );
  const result = await GET(
    new NextRequest(`https://web.example.test/api/platform/${path}`),
    { params: Promise.resolve({ path: path.split('/') }) },
  );
  assert.equal(result.headers.get('content-type'), 'image/webp');
  assert.deepEqual(new Uint8Array(await result.arrayBuffer()), bytes);
});

test('instructor media preserves content length and streams only allowed file types', async (context) => {
  configurePlatform(context);
  const fixture = 'WEBVTT\n\n';
  const content = [
    { type: 'text/vtt', length: fixture.length },
    { type: 'video/webm', length: 300 * 1024 * 1024 },
    { type: 'video/quicktime', length: 300 * 1024 * 1024 },
  ];
  const videoChunk = new Uint8Array(1024 * 1024);
  let forwarded = 0;
  const fetchMock = context.mock.method(
    globalThis,
    'fetch',
    async (url: string, options: RequestInit & { duplex: string }) => {
      assert.equal(
        url,
        'https://backend.example.test/api/v1/uploads?fileName=subtitles.vtt',
      );
      const headers = new Headers(options.headers);
      const expected = content[forwarded++];
      assert.ok(expected);
      const { type, length } = expected;
      assert.equal(headers.get('authorization'), 'Bearer fixture');
      assert.equal(headers.get('content-type'), type);
      assert.equal(headers.get('content-length'), String(length));
      assert.equal(options.duplex, 'half');
      if (type === 'text/vtt') {
        assert.equal(await new Response(options.body).text(), fixture);
      } else {
        assert.ok(options.body instanceof ReadableStream);
        const reader = options.body.getReader();
        let received = 0;
        for (
          let part = await reader.read();
          !part.done;
          part = await reader.read()
        )
          received += part.value.byteLength;
        assert.equal(received, length);
      }
      return Response.json({ data: { id } }, { status: 201 });
    },
  );
  const params = { params: Promise.resolve({ path: ['uploads'] }) };
  const request = (type: string, length: number) => {
    let remaining = length;
    const body = type.startsWith('video/')
      ? new ReadableStream<Uint8Array>({
          pull(controller) {
            if (remaining === 0) return controller.close();
            const chunk = videoChunk.subarray(
              0,
              Math.min(remaining, videoChunk.length),
            );
            controller.enqueue(chunk);
            remaining -= chunk.length;
          },
        })
      : fixture;
    const options = {
      method: 'POST',
      duplex: 'half' as const,
      body,
      headers: {
        origin: 'https://web.example.test',
        cookie: 'edubridge_access=fixture',
        'content-type': type,
        'content-length': String(length),
      },
    };
    return new NextRequest(
      'https://web.example.test/api/platform/uploads?fileName=subtitles.vtt',
      options,
    );
  };
  assert.equal(
    (await POST(request('text/html', fixture.length), params)).status,
    415,
  );
  assert.equal((await POST(request('text/vtt', 300_000), params)).status, 413);
  assert.equal(
    (await POST(request('text/vtt', fixture.length), params)).status,
    201,
  );
  for (const { type, length } of content.slice(1)) {
    assert.equal((await POST(request(type, length + 1), params)).status, 413);
    assert.equal((await POST(request(type, length), params)).status, 201);
  }
  assert.equal(fetchMock.mock.callCount(), content.length);
  assert.equal(
    resourceContentType(new File(['sample'], 'recording.MOV')),
    'video/quicktime',
  );
});

test('new course slugs support repeated, long and Myanmar titles', () => {
  const first = newCourseSlug('Web Design');
  assert.match(first, /^web-design-/);
  assert.notEqual(first, newCourseSlug('Web Design'));
  assert.match(newCourseSlug('မြန်မာစာ'), /^course-/);
  const long = newCourseSlug('Design & Art '.repeat(13));
  assert.ok(long.length <= 140);
  assert.match(long, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
});
