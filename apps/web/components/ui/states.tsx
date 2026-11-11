'use client';

import { BookOpen, CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-md bg-muted', className)}
    />
  );
}
export function CardSkeletons({ count = 3 }: { count?: number }) {
  return (
    <div role="status" className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
      <span className="sr-only">Loading courses</span>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="rounded-xl border bg-card p-4">
          <Skeleton className="mb-4 h-28" />
          <Skeleton className="mb-2 h-5 w-3/4" />
          <Skeleton className="h-4 w-5/6" />
        </div>
      ))}
    </div>
  );
}
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="grid justify-items-center gap-3 rounded-xl border border-dashed bg-card px-5 py-12 text-center">
      <span className="grid size-11 place-items-center rounded-full bg-secondary text-primary">
        <BookOpen className="size-5" aria-hidden="true" />
      </span>
      <h3 className="text-lg font-bold">{title}</h3>
      <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>
      {action}
    </div>
  );
}
export function ErrorState({
  title = 'Couldn’t load this view',
  description,
  retry,
}: {
  title?: string;
  description?: string;
  retry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-5"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-destructive-background text-destructive">
        <CircleAlert className="size-5" aria-hidden="true" />
      </span>
      <div className="flex-1 basis-48">
        <h3 className="font-bold">{title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {description ?? 'Please try again in a moment.'}
        </p>
      </div>
      {retry && (
        <Button type="button" variant="outline" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}
