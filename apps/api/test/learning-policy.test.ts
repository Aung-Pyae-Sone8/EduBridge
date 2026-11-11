import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BadRequestException,
  ConflictException,
  ValidationPipe,
} from '@nestjs/common';
import { validateSubmission } from '../src/assignments/assignments.service.js';
import {
  creditedSeconds,
  progressPercent,
} from '../src/learning/learning-metrics.js';
import {
  answerDigest,
  canonicalAnswers,
  gradeAnswers,
  quizScore,
  validateQuestions,
} from '../src/quizzes/quiz-grading.js';
import { SubmitQuizDto } from '../src/quizzes/quiz.dto.js';

test('quiz scoring requires exact option sets and applies thresholds before rounding', () => {
  const key = [
    {
      id: 'one',
      kind: 'MULTIPLE' as const,
      options: [
        { id: 'a', isCorrect: true },
        { id: 'b', isCorrect: false },
        { id: 'c', isCorrect: true },
      ],
    },
    { id: 'two', kind: 'SHORT_ANSWER' as const, options: [] },
  ];
  assert.equal(
    gradeAnswers(key, [{ questionId: 'one', optionIds: ['c', 'a'] }])[0]
      ?.isCorrect,
    true,
  );
  assert.equal(
    gradeAnswers(key, [{ questionId: 'one', optionIds: ['a'] }])[0]?.isCorrect,
    false,
  );
  assert.equal(
    gradeAnswers(key, [{ questionId: 'one', optionIds: ['a', 'b', 'c'] }])[0]
      ?.isCorrect,
    false,
  );
  assert.equal(
    gradeAnswers(key, [{ questionId: 'two', text: 'Answer' }])[1]?.isCorrect,
    null,
  );
  assert.equal(gradeAnswers(key, [])[1]?.isCorrect, false);
  assert.throws(
    () => gradeAnswers(key, [{ questionId: 'one', optionIds: ['foreign'] }]),
    BadRequestException,
  );
  assert.throws(
    () => gradeAnswers(key, [{ questionId: 'one', optionIds: ['a', 'a'] }]),
    BadRequestException,
  );
  assert.deepEqual(quizScore(2, 3, 67), { percent: 66.67, passed: false });
  assert.deepEqual(quizScore(2, 3, 66), { percent: 66.67, passed: true });
  const a = canonicalAnswers([
    { questionId: 'TWO', text: 'text' },
    { questionId: 'one', optionIds: ['B', 'a'] },
  ]);
  const b = canonicalAnswers([
    { questionId: 'one', optionIds: ['a', 'b'] },
    { questionId: 'two', text: 'text' },
  ]);
  assert.equal(answerDigest(a), answerDigest(b));
});

test('question definitions and malformed nested DTOs are rejected', async () => {
  assert.throws(
    () =>
      validateQuestions([
        {
          kind: 'TRUE_FALSE',
          prompt: 'Valid?',
          options: [
            { text: 'True', correct: true },
            { text: 'Maybe', correct: false },
          ],
        },
      ]),
    BadRequestException,
  );
  assert.throws(
    () =>
      validateQuestions([
        {
          kind: 'SINGLE',
          prompt: 'One?',
          options: [
            { text: 'A', correct: true },
            { text: 'B', correct: true },
          ],
        },
      ]),
    BadRequestException,
  );
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  for (const responses of [
    [[]],
    [{ questionId: 42 }],
    [{ questionId: null }],
  ]) {
    await assert.rejects(
      pipe.transform({ responses }, { type: 'body', metatype: SubmitQuizDto }),
      BadRequestException,
    );
  }
});

test('progress percentages and heartbeat credit are server bounded', () => {
  assert.equal(progressPercent(1, 3), 33);
  assert.equal(progressPercent(0, 0), 0);
  assert.equal(progressPercent(7, 7), 100);
  const start = new Date(0);
  assert.equal(creditedSeconds(start, new Date(21_000)), 21);
  assert.equal(creditedSeconds(start, new Date(50_000)), 30);
  assert.equal(creditedSeconds(start, new Date(61_000)), 0);
  assert.equal(creditedSeconds(start, new Date(-1000)), 0);
});

test('assignment deadlines and optimistic submission revisions are enforced', () => {
  const deadline = new Date(10000);
  const now = new Date(9999);
  const rules = { dueAt: deadline, allowResubmission: true };
  validateSubmission(rules, null, 0, now);
  validateSubmission(rules, { revision: 1, gradedAt: null }, 1, now);
  assert.throws(
    () => validateSubmission(rules, null, 0, deadline),
    ConflictException,
  );
  assert.throws(
    () => validateSubmission(rules, { revision: 2, gradedAt: null }, 1, now),
    ConflictException,
  );
  assert.throws(
    () => validateSubmission(rules, { revision: 1, gradedAt: now }, 1, now),
    ConflictException,
  );
  assert.throws(
    () =>
      validateSubmission(
        { ...rules, allowResubmission: false },
        { revision: 1, gradedAt: null },
        1,
        now,
      ),
    ConflictException,
  );
});
