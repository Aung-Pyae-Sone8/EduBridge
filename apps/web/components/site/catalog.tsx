'use client';

import { useQuery } from '@tanstack/react-query';
import { Filter, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '@/lib/api';
import {
  courseLevels,
  type CatalogPage,
  type CourseLevel,
  type Page,
  type Taxonomy,
} from '@/lib/contracts';
import { titleCase } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Breadcrumbs, Pagination, SearchBar } from '@/components/ui/navigation';
import { CardSkeletons, EmptyState, ErrorState } from '@/components/ui/states';
import { CourseCard } from './course-card';

export type CatalogFilters = {
  search?: string;
  category?: string;
  topic?: string;
  level?: CourseLevel;
  cursor?: string;
  sort?: 'popular';
};
const selectClass =
  'h-11 w-full rounded-md border border-input bg-card px-3 text-sm font-medium text-foreground md:w-auto';
function SelectFilter({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value?: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="min-w-0 flex-1 md:flex-initial">
      <span className="sr-only">{label}</span>
      <select
        className={selectClass}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{label}</option>
        {value && !options.some((item) => item.value === value) && (
          <option value={value}>{value}</option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Catalog({ filters }: { filters: CatalogFilters }) {
  const router = useRouter();
  const [search, setSearch] = useState(filters.search ?? '');
  const [previousCursors, setPreviousCursors] = useState<
    Record<string, string>
  >({});
  const categories = useQuery({
    queryKey: ['categories', 100],
    queryFn: ({ signal }) =>
      api<Page<Taxonomy>>('/categories', { signal, params: { limit: 100 } }),
  });
  const topics = useQuery({
    queryKey: ['topics', 100],
    queryFn: ({ signal }) =>
      api<Page<Taxonomy>>('/topics', { signal, params: { limit: 100 } }),
  });
  const courses = useQuery({
    queryKey: ['catalog', filters],
    queryFn: ({ signal }) =>
      api<CatalogPage>('/courses', {
        signal,
        params: { ...filters, limit: 9 },
      }),
  });
  const filtered = Boolean(
    filters.search || filters.category || filters.topic || filters.level,
  );

  function navigate(values: CatalogFilters) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(values))
      if (value) query.set(key, value);
    const suffix = query.toString();
    router.push(suffix ? `/courses?${suffix}` : '/courses', { scroll: false });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate({ ...filters, search: search.trim(), cursor: undefined });
  }
  const options = (data?: Page<Taxonomy>) =>
    data?.items.map(({ slug, label }) => ({ value: slug, label })) ?? [];
  return (
    <div className="site-width pt-8 pb-14 sm:pt-11 sm:pb-20">
      <Breadcrumbs
        items={[{ label: 'Home', href: '/' }, { label: 'Courses' }]}
      />
      <div className="mt-6 rounded-[1.55rem] border bg-secondary px-6 py-9 sm:px-10 sm:py-12">
        <h1 className="text-4xl font-bold tracking-[-0.06em] sm:text-6xl">
          Course catalog
        </h1>
        <p className="mt-3 max-w-xl text-sm leading-7 text-muted-foreground sm:text-base">
          Find a course by subject, topic, or skill level.
        </p>
      </div>
      <section className="mt-7 grid gap-3" aria-label="Filter courses">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3 sm:p-4">
          <div className="basis-full lg:basis-auto lg:flex-1">
            <SearchBar value={search} onChange={setSearch} onSubmit={submit} />
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
            <Filter
              className="mr-1 hidden size-4 text-muted-foreground sm:block"
              aria-hidden="true"
            />
            <SelectFilter
              label="All categories"
              value={filters.category}
              options={options(categories.data)}
              onChange={(value) =>
                navigate({
                  ...filters,
                  category: value || undefined,
                  cursor: undefined,
                })
              }
            />
            <SelectFilter
              label="All topics"
              value={filters.topic}
              options={options(topics.data)}
              onChange={(value) =>
                navigate({
                  ...filters,
                  topic: value || undefined,
                  cursor: undefined,
                })
              }
            />
            <SelectFilter
              label="All levels"
              value={filters.level}
              options={courseLevels.map((value) => ({
                value,
                label: titleCase(value),
              }))}
              onChange={(value) =>
                navigate({
                  ...filters,
                  level: (value || undefined) as CourseLevel | undefined,
                  cursor: undefined,
                })
              }
            />
            <SelectFilter
              label="Newest first"
              value={filters.sort}
              options={[{ value: 'popular', label: 'Most popular' }]}
              onChange={(value) =>
                navigate({
                  ...filters,
                  sort: value === 'popular' ? 'popular' : undefined,
                  cursor: undefined,
                })
              }
            />
          </div>
        </div>
        {filtered && (
          <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>
              {filters.search
                ? `Results for “${filters.search}”`
                : 'Filtered courses'}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => navigate({})}
            >
              <X aria-hidden="true" /> Clear filters
            </Button>
          </div>
        )}
      </section>
      <section aria-label="Course results" className="mt-6">
        {courses.isPending ? (
          <CardSkeletons />
        ) : courses.isError ? (
          <ErrorState
            title="Couldn’t load the course catalog"
            description={errorMessage(courses.error)}
            retry={() => void courses.refetch()}
          />
        ) : courses.data.items.length ? (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {courses.data.items.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
        ) : (
          <EmptyState
            title={
              filtered
                ? 'No courses match these filters'
                : 'No published courses yet'
            }
            description={
              filtered
                ? 'Try another search or clear the filters to see more courses.'
                : 'Courses will appear here after publication.'
            }
            action={
              filtered && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigate({})}
                >
                  Clear filters
                </Button>
              )
            }
          />
        )}
        {courses.data && (filters.cursor || courses.data.nextCursor) && (
          <div className="mt-8">
            <Pagination
              label={`${courses.data.items.length} courses on this page`}
              previous={
                filters.cursor
                  ? () =>
                      navigate({
                        ...filters,
                        cursor: previousCursors[filters.cursor!] || undefined,
                      })
                  : undefined
              }
              next={
                courses.data.nextCursor
                  ? () => {
                      const cursor = courses.data.nextCursor!;
                      setPreviousCursors((known) => ({
                        ...known,
                        [cursor]: filters.cursor ?? '',
                      }));
                      navigate({ ...filters, cursor });
                    }
                  : undefined
              }
            />
          </div>
        )}
      </section>
    </div>
  );
}
