'use client';

import Link from 'next/link';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import type { FormEventHandler } from 'react';
import { Button } from './button';
import { Input } from './input';

export function Breadcrumbs({
  items,
}: {
  items: { label: string; href?: string }[];
}) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {items.map(({ label, href }, index) => (
          <li
            key={`${label}-${index}`}
            className="flex min-w-0 items-center gap-2"
          >
            {index > 0 && (
              <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            {href ? (
              <Link href={href} className="rounded-sm hover:text-primary">
                {label}
              </Link>
            ) : (
              <span
                aria-current="page"
                className="truncate font-medium text-foreground"
              >
                {label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
export function Pagination({
  previous,
  next,
  label,
}: {
  previous?: () => void;
  next?: () => void;
  label?: string;
}) {
  if (!previous && !next && !label) return null;
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={previous}
        disabled={!previous}
      >
        <ChevronLeft aria-hidden="true" /> Previous
      </Button>
      {label && <span className="text-sm text-muted-foreground">{label}</span>}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={next}
        disabled={!next}
      >
        Next <ChevronRight aria-hidden="true" />
      </Button>
    </nav>
  );
}
export function SearchBar({
  value,
  onChange,
  onSubmit,
  id = 'course-search',
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
  id?: string;
}) {
  return (
    <form
      role="search"
      onSubmit={onSubmit}
      className="flex min-w-0 flex-1 items-center gap-2"
    >
      <label className="sr-only" htmlFor={id}>
        Search courses
      </label>
      <div className="relative min-w-0 flex-1">
        <Search
          className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          id={id}
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Search courses"
          maxLength={120}
          className="pl-9 pr-10 [&::-webkit-search-cancel-button]:hidden"
        />
        {value && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="absolute top-1 right-1 size-9"
            aria-label="Clear search"
            onClick={() => onChange('')}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
      <Button type="submit" className="h-11">
        Search
      </Button>
    </form>
  );
}
