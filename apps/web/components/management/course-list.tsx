'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import type { ManagedCourse, Page } from '@/lib/contracts';
import { useManagementQuery } from '@/lib/management';
import { titleCase } from '@/lib/utils';
import { Block, Data, Field, Pages, inputClass } from './common';
import { MetricGrid } from './metrics';

type Mode = 'instructor' | 'reviews' | 'moderation';
export function CourseList({
  viewerId,
  mode,
  name,
  overview,
}: {
  viewerId: string;
  mode: Mode;
  name?: string;
  overview?: boolean;
}) {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ search: '', status: '' });
  const owner = mode === 'instructor';
  const moderation = mode === 'moderation';
  const path = owner ? '/instructor/courses' : '/admin/courses';
  const query = useManagementQuery<Page<ManagedCourse>>(viewerId, path, {
    page,
    limit: overview ? 5 : 15,
    search: filters.search || undefined,
    status: filters.status || undefined,
    reviewStatus: owner ? undefined : moderation ? 'APPROVED' : 'PENDING',
  });

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    setFilters({
      search: String(input.get('search') ?? '').trim(),
      status: String(input.get('status') ?? ''),
    });
    setPage(1);
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">
          {overview
            ? `Welcome, ${name}.`
            : owner
              ? 'My courses'
              : moderation
                ? 'Course moderation'
                : 'Course approval'}
        </h1>
        {owner && (
          <Button asChild>
            <Link href="/instructor/create">Create course</Link>
          </Button>
        )}
      </header>
      {overview && query.data && (
        <MetricGrid
          values={[
            { label: 'Owned courses', value: query.data.pagination.total },
          ]}
        />
      )}
      <Block title={overview ? 'Recently updated courses' : 'Courses'}>
        {!overview && (
          <form className="flex flex-wrap items-end gap-3" onSubmit={filter}>
            <div className="min-w-40 flex-1">
              <Field label="Search by course title">
                <input name="search" className={inputClass} maxLength={120} />
              </Field>
            </div>
            {mode !== 'reviews' && (
              <Field label="Visibility">
                <select name="status" className={inputClass}>
                  <option value="">All</option>
                  <option value="PUBLISHED">Published</option>
                  <option value="HIDDEN">Hidden</option>
                  {owner && <option value="DRAFT">Draft</option>}
                </select>
              </Field>
            )}
            <Button type="submit">Apply filters</Button>
          </form>
        )}
        <Data query={query}>
          {(data) => (
            <>
              {data.items.length ? (
                <div className="overflow-x-auto">
                  <table className="min-w-[480px] w-full text-left text-sm">
                    <thead>
                      <tr className="border-b">
                        <th scope="col" className="py-2">
                          Course
                        </th>
                        <th scope="col">{owner ? 'Category' : 'Instructor'}</th>
                        <th scope="col">Visibility</th>
                        <th scope="col">Review status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.items.map((course) => (
                        <tr key={course.id}>
                          <td className="py-3 pr-3">
                            <Link
                              className="font-semibold text-primary hover:underline"
                              href={`/${owner ? 'instructor/courses' : moderation ? 'admin/moderation' : 'admin/reviews'}/${course.id}`}
                            >
                              {course.title}
                            </Link>
                          </td>
                          <td>
                            {owner
                              ? course.category.label
                              : course.instructor.user.displayName}
                          </td>
                          <td>
                            <Badge>
                              {course.archivedAt
                                ? 'Archived'
                                : titleCase(course.status)}
                            </Badge>
                          </td>
                          <td>{titleCase(course.reviewStatus)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  title="No matching courses"
                  description={
                    owner
                      ? 'Create a draft or adjust your filters.'
                      : 'Try a different title or filter.'
                  }
                />
              )}
              {overview ? (
                <Button asChild variant="outline">
                  <Link href={path}>View all courses</Link>
                </Button>
              ) : (
                <Pages data={data} onPage={setPage} />
              )}
            </>
          )}
        </Data>
      </Block>
    </div>
  );
}
