import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  backendRoute,
  platformBase,
  safeReturnTo,
} from '../lib/backend-policy';
import { dashboardLocation } from '../lib/dashboard-sections';

const course = '0fce4465-725c-4794-8dc0-425eb095780d';
const lesson = '837e0a30-2458-42e9-9ffb-2d2fdac685f4';

test('course and lesson reports require authenticated POST requests', () => {
  for (const path of [
    `courses/${course}/reports`,
    `courses/${course}/lessons/${lesson}/reports`,
  ]) {
    assert.equal(backendRoute('POST', path), 'private');
    assert.equal(backendRoute('GET', path), undefined);
  }
});

test('the web adapter accepts only explicitly mapped backend methods and paths', () => {
  assert.equal(backendRoute('GET', 'courses'), 'public');
  assert.equal(
    backendRoute('GET', `courses/${course}/previews/${lesson}`),
    'public',
  );
  assert.equal(
    backendRoute('GET', `courses/${course}/lessons/${lesson}`),
    'private',
  );
  assert.equal(
    backendRoute('PUT', `courses/${course}/lessons/${lesson}/completion`),
    'private',
  );
  assert.equal(
    backendRoute('POST', `admin/courses/${course}/approve`),
    'private',
  );
  assert.equal(backendRoute('POST', 'auth/login'), 'login');
  assert.equal(backendRoute('POST', 'auth/refresh'), 'refresh');
  assert.equal(backendRoute('POST', 'courses'), undefined);
  assert.equal(backendRoute('GET', 'notifications'), undefined);
  assert.equal(backendRoute('GET', 'me/../admin/users'), undefined);
  assert.equal(backendRoute('GET', 'https://example.test'), undefined);
});
test('login redirects stay within public course pages or the verified role workspace', () => {
  assert.equal(
    safeReturnTo(`/courses/${course}?from=catalog`, 'STUDENT'),
    `/courses/${course}?from=catalog`,
  );
  assert.equal(
    safeReturnTo('/student/learning', 'STUDENT'),
    '/student/learning',
  );
  assert.equal(safeReturnTo('/admin/users', 'STUDENT'), '/student');
  assert.equal(safeReturnTo('//outside.example', 'ADMIN'), '/admin');
  assert.equal(safeReturnTo('/\\outside.example', 'INSTRUCTOR'), '/instructor');
  assert.equal(safeReturnTo('https://outside.example', 'STUDENT'), '/student');
  assert.equal(dashboardLocation('STUDENT', ['users']), null);
  assert.equal(dashboardLocation('ADMIN', ['reviews', course])?.id, course);
});
test('server-side API URLs normalize the version prefix and reject credentials', () => {
  assert.equal(
    platformBase('https://api.example.test/'),
    'https://api.example.test/api/v1',
  );
  assert.equal(
    platformBase('https://api.example.test/api/v1/'),
    'https://api.example.test/api/v1',
  );
  assert.equal(platformBase('https://user:password@api.example.test'), null);
  assert.equal(platformBase('file:///private'), null);
});
