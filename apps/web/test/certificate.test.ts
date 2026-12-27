import assert from 'node:assert/strict';
import { test } from 'node:test';
import { issueDate, wrapText } from '../lib/certificate';

test('the certificate date stays on the Myanmar calendar day', () => {
  assert.equal(issueDate('2026-12-25T18:00:00Z'), '26 December 2026');
});

test('certificate text wraps between words and preserves combining marks', () => {
  assert.deepEqual(
    wrapText('Intro to Computing', (line) => line.length <= 9),
    ['Intro to', 'Computing'],
  );
  const word = 'ကိ'.repeat(12);
  const lines = wrapText(word, (line) => line.length <= 5);
  assert.equal(lines.join(''), word);
  assert.ok(lines.every((line) => line === 'ကိကိ'));
});
