'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { CatalogPage, Page, Taxonomy } from '@/lib/contracts';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  CardSkeletons,
  EmptyState,
  ErrorState,
  Skeleton,
} from '@/components/ui/states';
import { CategoryIcon, CourseCard } from './course-card';

export function HomeCatalog() {
  const categories = useQuery({
    queryKey: ['categories', 6],
    queryFn: ({ signal }) =>
      api<Page<Taxonomy>>('/categories', { signal, params: { limit: 6 } }),
  });
  const courses = useQuery({
    queryKey: ['featured-courses'],
    queryFn: ({ signal }) =>
      api<CatalogPage>('/courses', { signal, params: { limit: 3 } }),
  });
  return (
    <>
      <section className="border-y bg-card">
        <div className="site-width py-11 sm:py-14">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-3xl leading-tight font-bold tracking-[-0.05em] sm:text-[2.2rem]">
                Explore by category
              </h2>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Find a subject you want to learn.
              </p>
            </div>
            <Link
              href="/courses"
              className="inline-flex items-center gap-2 rounded-sm pb-1 text-sm font-semibold text-primary hover:underline"
            >
              Browse catalog{' '}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          {categories.isPending ? (
            <div role="status" className="grid gap-3 sm:grid-cols-3">
              <span className="sr-only">Loading categories</span>
              {[1, 2, 3].map((n) => (
                <Skeleton key={n} className="h-[78px]" />
              ))}
            </div>
          ) : categories.isError ? (
            <ErrorState
              title="Categories are unavailable"
              description={errorMessage(categories.error)}
              retry={() => void categories.refetch()}
            />
          ) : categories.data.items.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {categories.data.items.map((category) => (
                <Link
                  key={category.id}
                  href={`/courses?category=${encodeURIComponent(category.slug)}`}
                  className={cn(
                    'group flex items-center gap-3.5 rounded-xl border bg-background px-4 py-3.5 transition-colors hover:border-primary/40 hover:bg-secondary',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-12 shrink-0 place-items-center rounded-lg bg-secondary text-primary',
                      category.slug === 'business' && 'bg-feature-warm',
                    )}
                  >
                    <CategoryIcon slug={category.slug} className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1 font-display text-base font-bold">
                    {category.label}
                  </span>
                  <ArrowUpRight
                    className="size-4 shrink-0 text-muted-foreground group-hover:text-primary"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              title="Categories will appear here"
              description="You can still browse the course catalog."
            />
          )}
        </div>
      </section>
      <section className="site-width py-12 sm:py-16">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl font-bold tracking-[-0.05em] sm:text-[2.2rem]">
              Recently published
            </h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              See what’s new in the catalog.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link href="/courses">
              All courses <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
        {courses.isPending ? (
          <CardSkeletons />
        ) : courses.isError ? (
          <ErrorState
            title="Courses are unavailable"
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
            title="No published courses yet"
            description="Courses will appear here when they’re available."
          />
        )}
      </section>
    </>
  );
}
