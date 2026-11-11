import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import {
  filters,
  ListQueryDto,
  paginated,
  pagination,
  sortOrder,
} from '../src/common/query.js';

const pipe = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
});
const validate = (query: Record<string, unknown>): Promise<ListQueryDto> =>
  pipe.transform(query, { type: 'query', metatype: ListQueryDto });

test('validates query DTO defaults, coercion and page bounds', async () => {
  assert.deepEqual(pagination(await validate({})), { skip: 0, take: 20 });
  const query = await validate({
    page: '3',
    limit: '10',
    sortDirection: 'desc',
    sortBy: 'title',
  });
  assert.deepEqual(pagination(query), { skip: 20, take: 10 });
  assert.deepEqual(paginated(['course'], 21, query), {
    items: ['course'],
    pagination: { page: 3, limit: 10, total: 21, totalPages: 3 },
  });
  for (const invalid of [
    { limit: '101' },
    { page: '0' },
    { page: '2e1' },
    { page: ['1', '2'] },
    { sortDirection: 'up' },
    { sortBy: null },
    { extra: 'value' },
  ]) {
    await assert.rejects(validate(invalid), BadRequestException);
  }
});

test('allowlists filters and sorts with a unique tie breaker', async () => {
  const fields = ['title', 'id'] as const;
  const query = await validate({ sortBy: 'title', sortDirection: 'desc' });
  assert.deepEqual(sortOrder(query, fields, 'id', 'id'), [
    { title: 'desc' },
    { id: 'asc' },
  ]);
  assert.deepEqual(sortOrder(await validate({}), fields, 'id', 'id'), [
    { id: 'asc' },
  ]);
  assert.throws(
    () => sortOrder({ ...query, sortBy: 'passwordHash' }, fields, 'id', 'id'),
    BadRequestException,
  );
  assert.deepEqual(
    filters({ active: false, score: 0, absent: undefined, ignored: 'x' }, [
      'active',
      'score',
      'absent',
    ]),
    { active: false, score: 0 },
  );
});
