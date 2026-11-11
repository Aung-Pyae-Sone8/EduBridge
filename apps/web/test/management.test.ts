import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { ActivityChart } from '../components/management/metrics';
import { backendRoute } from '../lib/backend-policy';
import { dashboardLocation } from '../lib/dashboard-sections';
import { POST } from '../app/api/platform/[...path]/route';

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
});

test('the platform activity chart offers an accessible table of exact values', () => {
  const output = renderToStaticMarkup(
    createElement(ActivityChart, {
      points: [{ day: '2026-11-11', enrollments: 2, lessonsCompleted: 3 }],
    }),
  );
  assert.match(output, /Daily activity over the last 14 days/);
  assert.match(output, /View activity data/);
  assert.match(output, /<th scope="col">Enrollments<\/th>/);
  assert.match(output, /2026-11-11<\/td><td>2<\/td><td>3<\/td>/);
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

test('instructor media preserves content length and streams only allowed file types', async (context) => {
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
  const fixture = 'WEBVTT\n\n';
  const fetchMock = context.mock.method(
    globalThis,
    'fetch',
    async (url: string, options: RequestInit & { duplex: string }) => {
      assert.equal(
        url,
        'https://backend.example.test/api/v1/uploads?fileName=subtitles.vtt',
      );
      const headers = new Headers(options.headers);
      assert.equal(headers.get('authorization'), 'Bearer fixture');
      assert.equal(headers.get('content-type'), 'text/vtt');
      assert.equal(headers.get('content-length'), String(fixture.length));
      assert.equal(options.duplex, 'half');
      assert.equal(await new Response(options.body).text(), fixture);
      return Response.json({ data: { id } }, { status: 201 });
    },
  );
  const params = { params: Promise.resolve({ path: ['uploads'] }) };
  const request = (type: string, length: number) =>
    new NextRequest(
      'https://web.example.test/api/platform/uploads?fileName=subtitles.vtt',
      {
        method: 'POST',
        body: fixture,
        headers: {
          origin: 'https://web.example.test',
          cookie: 'edubridge_access=fixture',
          'content-type': type,
          'content-length': String(length),
        },
      },
    );
  assert.equal(
    (await POST(request('text/html', fixture.length), params)).status,
    415,
  );
  assert.equal((await POST(request('text/vtt', 300_000), params)).status, 413);
  assert.equal(
    (await POST(request('text/vtt', fixture.length), params)).status,
    201,
  );
  assert.equal(fetchMock.mock.callCount(), 1);
});
