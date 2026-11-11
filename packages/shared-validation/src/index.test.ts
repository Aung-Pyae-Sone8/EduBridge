import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serviceHealthSchema } from './index.js';

test('validates the service health response', () => {
  assert.equal(
    serviceHealthSchema.safeParse({ status: 'ok', service: 'api' }).success,
    true,
  );
  assert.equal(
    serviceHealthSchema.safeParse({ status: 'error', service: 'api' }).success,
    false,
  );
});
