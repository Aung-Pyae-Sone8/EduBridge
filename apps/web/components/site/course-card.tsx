import Link from 'next/link';
import {
  ArrowUpRight,
  BookOpen,
  BriefcaseBusiness,
  Languages,
  Laptop,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { Course } from '@/lib/contracts';
import { cn, titleCase } from '@/lib/utils';

export function CategoryIcon({
  slug,
  className,
}: {
  slug: string;
  className?: string;
}) {
  const Icon =
    slug === 'technology'
      ? Laptop
      : slug === 'business'
        ? BriefcaseBusiness
        : slug === 'languages'
          ? Languages
          : BookOpen;
  return <Icon className={className} strokeWidth={1.7} aria-hidden="true" />;
}

export function CourseCard({ course }: { course: Course }) {
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-sm">
      {course.thumbnailUrl ? (
        <img
          className="h-[8.5rem] w-full object-cover"
          src={course.thumbnailUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div
          className={cn(
            'course-art flex h-[8.5rem] items-center justify-center',
            course.category.slug === 'business' && 'course-art-warm',
          )}
        >
          <div className="grid size-14 place-items-center rounded-xl border border-primary/15 bg-card/80 text-primary">
            <CategoryIcon slug={course.category.slug} className="size-7" />
          </div>
        </div>
      )}
      <div className="flex flex-1 flex-col p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Badge>{course.category.label}</Badge>
          <span className="text-xs text-muted-foreground">
            {titleCase(course.level)}
          </span>
        </div>
        <h3 className="font-display text-xl leading-tight font-bold tracking-tight">
          <Link
            href={`/courses/${course.id}`}
            className="rounded-sm after:absolute after:inset-0 after:content-[''] group-hover:text-primary"
          >
            {course.title}
          </Link>
        </h3>
        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
          {course.summary}
        </p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-5">
          <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">
            {course.instructor.user.displayName}
          </span>
          <ArrowUpRight
            className="size-4 shrink-0 text-primary"
            aria-hidden="true"
          />
        </div>
      </div>
    </article>
  );
}
