import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { dashboardLocation } from '../lib/dashboard-sections';
import { QuizProgress } from '../components/student/quiz-progress';
import {
  answerDraft,
  assignmentInput,
  quizResponses,
  secondsLeft,
} from '../lib/student';
import { POST, GET } from '../app/api/platform/[...path]/route';

const course = '0fce4465-725c-4794-8dc0-425eb095780d';
const task = '837e0a30-2458-42e9-9ffb-2d2fdac685f4';

test('student navigation keeps My courses and removes topic progress and recommendations', () => {
  assert.equal(dashboardLocation('STUDENT', ['topics']), null);
  assert.equal(dashboardLocation('STUDENT', ['recommendations']), null);
  assert.equal(dashboardLocation('STUDENT', ['learning'])?.screen, 'learning');
  assert.equal(dashboardLocation('STUDENT', [])?.screen, 'overview');
});

test('quiz navigation announces the current question and answer status', () => {
  const html = renderToStaticMarkup(
    createElement(QuizProgress, {
      current: 1,
      answered: [true, false],
      onSelect() {},
    }),
  );
  assert.match(html, /aria-label="Question 1, answered"/);
  assert.match(html, /aria-label="Question 2, unanswered" aria-current="step"/);
  assert.equal(html.match(/aria-current="step"/g)?.length, 1);
});

test('student input keeps valid quiz responses and validates assignment formats', () => {
  const answers = answerDraft.parse({ [course]: [task, task] });
  assert.deepEqual(
    quizResponses(
      [
        {
          id: course,
          prompt: 'Choose',
          kind: 'SINGLE',
          options: [{ id: task, text: 'A' }],
        },
      ],
      answers,
    ),
    [{ questionId: course, optionIds: [task] }],
  );
  assert.equal(
    secondsLeft('2026-11-11T00:00:02Z', Date.parse('2026-11-11T00:00:01.100Z')),
    1,
  );
  assert.equal(
    secondsLeft('2026-11-11T00:00:02Z', Date.parse('2026-11-11T00:00:03Z')),
    0,
  );
  assert.equal(
    assignmentInput.safeParse({ mode: 'text', text: '  ' }).success,
    false,
  );
  assert.equal(
    assignmentInput.safeParse({
      mode: 'file',
      file: new File(['hello'], 'sample.txt', { type: 'text/plain' }),
    }).success,
    false,
  );
  assert.equal(
    assignmentInput.safeParse({
      mode: 'file',
      file: new File(['%PDF'], 'sample.pdf', { type: 'application/pdf' }),
    }).success,
    true,
  );
});

test('student adapter protects private endpoints and forwards same-origin PDF uploads with authorization', async (context) => {
  const apiBase = process.env.API_BASE_URL;
  const webOrigin = process.env.WEB_ORIGIN;
  process.env.API_BASE_URL = 'https://backend.example.test';
  process.env.WEB_ORIGIN = 'https://web.example.test';
  context.after(() => {
    if (apiBase === undefined) delete process.env.API_BASE_URL;
    else process.env.API_BASE_URL = apiBase;
    if (webOrigin === undefined) delete process.env.WEB_ORIGIN;
    else process.env.WEB_ORIGIN = webOrigin;
  });
  const fixture = '%PDF-1.7\n%%EOF';
  const fetchMock = context.mock.method(
    globalThis,
    'fetch',
    async (url: string, init: RequestInit) => {
      assert.equal(
        url,
        `https://backend.example.test/api/v1/courses/${course}/assignments/${task}/uploads?fileName=sample.pdf`,
      );
      const headers = new Headers(init.headers);
      assert.equal(headers.get('authorization'), 'Bearer session');
      assert.equal(headers.get('content-type'), 'application/pdf');
      assert.equal(headers.get('content-length'), String(fixture.length));
      assert.equal(new TextDecoder().decode(init.body as ArrayBuffer), fixture);
      return Response.json({ data: { id: task } }, { status: 201 });
    },
  );
  const params = {
    params: Promise.resolve({
      path: ['courses', course, 'assignments', task, 'uploads'],
    }),
  };
  const url =
    'https://web.example.test/api/platform/upload?fileName=sample.pdf';
  const upload = (origin: string, contentType = 'application/pdf') =>
    new NextRequest(url, {
      method: 'POST',
      body: fixture,
      headers: {
        origin,
        cookie: 'edubridge_access=session',
        'content-length': String(fixture.length),
        'content-type': contentType,
      },
    });
  assert.equal(
    (
      await GET(
        new NextRequest(
          'https://web.example.test/api/platform/me/certificates',
        ),
        { params: Promise.resolve({ path: ['me', 'certificates'] }) },
      )
    ).status,
    401,
  );
  assert.equal(
    (await POST(upload('https://other.example.test'), params)).status,
    403,
  );
  assert.equal(
    (await POST(upload('https://web.example.test', 'text/plain'), params))
      .status,
    415,
  );
  const response = await POST(upload('https://web.example.test'), params);
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { data: { id: task } });
  assert.equal(fetchMock.mock.callCount(), 1);
});
