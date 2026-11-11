import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BadRequestException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
  ValidationPipe,
} from '@nestjs/common';
import { CatalogQuery, LessonPatchDto } from '../src/courses/course.dto.js';
import { orderedPositions } from '../src/courses/curriculum.service.js';
import { lessonCompletion } from '../src/enrollments/enrollments.service.js';
import {
  uploadHeaders,
  validateSignature,
} from '../src/uploads/media-policy.js';

test('curriculum ordering requires exactly the scoped siblings', () => {
  const siblings = [{ id: 'a' }, { id: 'b' }];
  assert.deepEqual(orderedPositions(siblings, ['B', 'a']), [
    { id: 'b', position: 1 },
    { id: 'a', position: 2 },
  ]);
  for (const ids of [['a'], ['a', 'c'], ['a', 'A']]) {
    assert.throws(() => orderedPositions(siblings, ids), BadRequestException);
  }
});

test('completion derives status from canonical lesson totals', () => {
  assert.equal(lessonCompletion(0, 0).completed, false);
  assert.deepEqual(lessonCompletion(2, 3), {
    completedLessons: 2,
    totalLessons: 3,
    completed: false,
    percent: 66,
  });
  assert.equal(lessonCompletion(3, 3).completed, true);
});

test('media limits and byte signatures reject mislabeled or oversized files', () => {
  assert.deepEqual(uploadHeaders('text/vtt; charset=utf-8', '23'), {
    contentType: 'text/vtt',
    size: 23,
  });
  assert.throws(
    () => uploadHeaders('application/pdf', '15728641'),
    PayloadTooLargeException,
  );
  assert.throws(
    () => uploadHeaders('image/svg+xml', '20'),
    UnsupportedMediaTypeException,
  );
  assert.throws(
    () => uploadHeaders('video/mp4', '20', 'gzip'),
    UnsupportedMediaTypeException,
  );
  assert.throws(
    () => uploadHeaders('application/pdf', '1e2'),
    BadRequestException,
  );
  const pdf = Buffer.from('%PDF-1.7\n%%EOF\n');
  validateSignature('application/pdf', pdf, pdf, pdf.length);
  assert.throws(
    () =>
      validateSignature('application/pdf', pdf, Buffer.from('bad'), pdf.length),
    UnsupportedMediaTypeException,
  );
  const captions = Buffer.from('WEBVTT\n\n00:00.000 --> 00:01.000\nHello\n');
  validateSignature('text/vtt', captions, Buffer.alloc(0), captions.length);
  assert.throws(
    () =>
      validateSignature('text/vtt', Buffer.from([0xff]), Buffer.alloc(0), 1),
    UnsupportedMediaTypeException,
  );
  const mp4 = Buffer.from(
    '00000018667479706d7034320000000069736f6d6d703432',
    'hex',
  );
  validateSignature('video/mp4', mp4, Buffer.alloc(0), mp4.length);
  assert.throws(
    () => validateSignature('video/mp4', mp4, Buffer.alloc(0), 16),
    UnsupportedMediaTypeException,
  );
});

test('course DTOs validate pagination and preserve omitted patch fields', async () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const filter = await pipe.transform(
    { limit: '3', level: 'BEGINNER' },
    { type: 'query', metatype: CatalogQuery },
  );
  assert.equal(filter.limit, 3);
  await assert.rejects(
    pipe.transform({ page: '2' }, { type: 'query', metatype: CatalogQuery }),
    BadRequestException,
  );
  await assert.rejects(
    pipe.transform(
      { previewable: null },
      { type: 'body', metatype: LessonPatchDto },
    ),
    BadRequestException,
  );
  const patch = await pipe.transform(
    { title: ' Changed ' },
    { type: 'body', metatype: LessonPatchDto },
  );
  assert.equal(patch.title, 'Changed');
  assert.equal(patch.previewable, undefined);
});
