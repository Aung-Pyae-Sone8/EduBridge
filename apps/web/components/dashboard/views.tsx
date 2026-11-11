'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  GraduationCap,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form';
import { Pagination } from '@/components/ui/navigation';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import {
  roles,
  type Enrollment,
  type Page,
  type Role,
  type TopicPerformance,
  type Viewer,
} from '@/lib/contracts';
import {
  ActivityOverview,
  Recommendations,
  StudentRecords,
} from '@/components/student/sections';
import { CourseList } from '@/components/management/course-list';
import {
  CourseForm,
  InstructorCourse,
} from '@/components/management/instructor';
import {
  Accounts,
  AdminCourseDetail,
  Categories,
  PlatformDashboard,
  Reports,
} from '@/components/management/admin';
import { learningPath } from '@/lib/student';
import type { DashboardScreen } from '@/lib/dashboard-sections';
import { titleCase } from '@/lib/utils';
import { useViewer, viewerKey } from '@/lib/viewer';

const pageSize = 9;
function Heading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-3xl leading-tight font-bold tracking-[-0.055em] sm:text-4xl">
          {title}
        </h1>
        {description && (
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}
function LoadingRows() {
  return (
    <div role="status" className="grid gap-3 rounded-xl border bg-card p-5">
      <span className="sr-only">Loading dashboard data</span>
      {[1, 2, 3].map((row) => (
        <Skeleton key={row} className="h-12" />
      ))}
    </div>
  );
}
function Panel({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
        <h2 className="text-xl font-bold tracking-tight">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
function Metric({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  icon: LucideIcon;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border bg-card p-5">
      <div>
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <p className="mt-1.5 font-display text-3xl font-bold tracking-tight">
          {value}
        </p>
      </div>
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-secondary text-primary">
        <Icon className="size-5" aria-hidden="true" />
      </span>
    </div>
  );
}
function Browse() {
  return (
    <Button asChild>
      <Link href="/courses">
        Browse courses <ArrowRight aria-hidden="true" />
      </Link>
    </Button>
  );
}
function ViewLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2 rounded-sm text-sm font-semibold text-primary hover:underline"
    >
      {children}
      <ArrowRight className="size-4" aria-hidden="true" />
    </Link>
  );
}
function PageControl<T>({
  data,
  change,
}: {
  data: Page<T>;
  change: (page: number) => void;
}) {
  const { page, totalPages } = data.pagination;
  if (totalPages <= 1) return null;
  return (
    <div className="mt-5">
      <Pagination
        label={`Page ${page} of ${totalPages}`}
        previous={page > 1 ? () => change(page - 1) : undefined}
        next={page < totalPages ? () => change(page + 1) : undefined}
      />
    </div>
  );
}

function EnrollmentRows({ items }: { items: Enrollment[] }) {
  if (!items.length)
    return (
      <EmptyState
        title="No enrollments yet"
        description="Explore the catalog to find a course and start learning."
        action={<Browse />}
      />
    );
  return (
    <ul className="divide-y">
      {items.map(({ id, courseId, course, completion }) => {
        const available = course.status === 'PUBLISHED' && !course.archivedAt;
        return (
          <li
            key={id}
            className="flex flex-wrap items-center gap-x-5 gap-y-3 p-4 sm:p-5"
          >
            <div className="flex min-w-0 flex-1 basis-52 items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-secondary text-primary">
                <BookOpen className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-base font-bold">
                  {course.title}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {course.category.label} · {titleCase(course.level)}
                </p>
              </div>
            </div>
            <div className="w-32 shrink-0">
              <div className="mb-1 flex justify-between gap-2 text-xs text-muted-foreground">
                <span>{completion.completed ? 'Complete' : 'Progress'}</span>
                <strong className="text-foreground">
                  {completion.percent}%
                </strong>
              </div>
              <progress
                max={100}
                value={completion.percent}
                aria-label={`${course.title} completion`}
                className="h-2 w-full accent-primary"
              />
            </div>
            {available ? (
              <Button asChild variant="outline" size="sm">
                <Link href={learningPath(courseId)}>
                  Open course <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <Badge className="bg-muted text-muted-foreground">
                {course.archivedAt ? 'Archived' : 'Unavailable'}
              </Badge>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function StudentCourses({
  viewer,
  overview,
}: {
  viewer: Viewer;
  overview: boolean;
}) {
  const [page, setPage] = useState(1);
  const enrollments = useQuery({
    queryKey: ['enrollments', viewer.id, page, overview],
    queryFn: ({ signal }) =>
      api<Page<Enrollment>>('/me/enrollments', {
        signal,
        params: { page, limit: overview ? 4 : pageSize },
      }),
  });
  return (
    <>
      <Heading
        title={overview ? `Welcome, ${viewer.displayName}.` : 'My courses'}
        description={
          overview
            ? 'Pick up a course or see how your learning is going.'
            : 'Your enrolled courses and their completion progress.'
        }
        action={<Browse />}
      />
      {overview && <ActivityOverview viewerId={viewer.id} />}
      {enrollments.isSuccess && overview && (
        <div className="mb-5 grid gap-3 sm:grid-cols-2">
          <Metric
            label="Enrolled courses"
            value={enrollments.data.pagination.total}
            icon={GraduationCap}
          />
          <Link
            href="/student/topics"
            className="flex items-center justify-between gap-3 rounded-xl border bg-card p-5 hover:border-primary/40"
          >
            <div>
              <p className="font-display text-xl font-bold">Topic progress</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Review your learning by subject.
              </p>
            </div>
            <ArrowRight
              className="size-5 shrink-0 text-primary"
              aria-hidden="true"
            />
          </Link>
        </div>
      )}
      {enrollments.isPending ? (
        <LoadingRows />
      ) : enrollments.isError ? (
        <ErrorState
          description={errorMessage(enrollments.error)}
          retry={() => void enrollments.refetch()}
        />
      ) : (
        <>
          <Panel
            title={overview ? 'Your courses' : 'Enrolled courses'}
            action={
              overview && <ViewLink href="/student/learning">View all</ViewLink>
            }
          >
            <EnrollmentRows items={enrollments.data.items} />
          </Panel>
          {!overview && (
            <PageControl data={enrollments.data} change={setPage} />
          )}
        </>
      )}
    </>
  );
}

function TopicProgress({ viewer }: { viewer: Viewer }) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['topic-progress', viewer.id, page],
    queryFn: ({ signal }) =>
      api<Page<TopicPerformance>>('/me/analytics/topics', {
        signal,
        params: { page, limit: pageSize },
      }),
  });
  return (
    <>
      <Heading
        title="Topic progress"
        description="See lesson completion and quiz performance grouped by topic."
      />
      {query.isPending ? (
        <LoadingRows />
      ) : query.isError ? (
        <ErrorState
          description={errorMessage(query.error)}
          retry={() => void query.refetch()}
        />
      ) : query.data.items.length ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {query.data.items.map(
              ({
                topic,
                lessonsCompleted,
                totalLessons,
                completionPercent,
                meanBestQuizPercent,
                secondsSpent,
              }) => (
                <article
                  key={topic.id}
                  className="rounded-xl border bg-card p-5"
                >
                  <h2 className="text-xl font-bold tracking-tight">
                    {topic.label}
                  </h2>
                  <div className="mt-3 flex justify-between gap-2 text-sm text-muted-foreground">
                    <span>
                      {lessonsCompleted} of {totalLessons} lessons
                    </span>
                    <strong className="text-foreground">
                      {completionPercent}%
                    </strong>
                  </div>
                  <progress
                    max={100}
                    value={completionPercent}
                    className="mt-2 h-2 w-full accent-primary"
                    aria-label={`${topic.label} completion`}
                  />
                  <dl className="mt-4 grid gap-2 border-t pt-3 text-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">
                        Best quiz average
                      </dt>
                      <dd className="font-semibold">
                        {meanBestQuizPercent === null
                          ? '—'
                          : `${meanBestQuizPercent}%`}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">
                        Estimated learning time
                      </dt>
                      <dd className="font-semibold">
                        {Math.round(secondsSpent / 60)} min
                      </dd>
                    </div>
                  </dl>
                </article>
              ),
            )}
          </div>
          <PageControl data={query.data} change={setPage} />
        </>
      ) : (
        <EmptyState
          title="No topic progress yet"
          description="Topic reports will appear after you enroll in a course with topic tags."
          action={<Browse />}
        />
      )}
    </>
  );
}

const profileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Enter a display name.')
    .max(120)
    .refine((value) => !/\p{Cc}/u.test(value), 'Enter a valid name.'),
});
function Account({ viewer }: { viewer: Viewer }) {
  const cache = useQueryClient();
  const form = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: { displayName: viewer.displayName },
  });
  const update = useMutation({
    mutationFn: (data: { displayName: string }) =>
      api<Viewer>('/me', { method: 'PATCH', data }),
    onSuccess: (profile) => {
      cache.setQueryData(viewerKey, profile);
      form.reset({ displayName: profile.displayName });
    },
  });
  return (
    <>
      <Heading
        title="Account settings"
        description="Manage your profile and check your account details."
      />
      <div className="max-w-2xl">
        <Panel title="Profile">
          <form
            className="grid gap-4 p-5"
            onSubmit={form.handleSubmit((data) => update.mutate(data))}
          >
            <FormField
              label="Display name"
              autoComplete="name"
              maxLength={120}
              error={form.formState.errors.displayName?.message}
              {...form.register('displayName')}
            />
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Email address</dt>
                <dd className="mt-1 font-medium">{viewer.email}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Account role</dt>
                <dd className="mt-1 font-medium">{roles[viewer.role.code]}</dd>
              </div>
            </dl>
            {update.isError && (
              <p role="alert" className="text-sm text-destructive">
                {errorMessage(update.error)}
              </p>
            )}
            {update.isSuccess && (
              <p role="status" className="text-sm text-primary">
                Profile saved.
              </p>
            )}
            <Button
              type="submit"
              className="w-fit"
              disabled={update.isPending || !form.formState.isDirty}
            >
              {update.isPending ? 'Saving…' : 'Save changes'}
            </Button>
          </form>
        </Panel>
      </div>
    </>
  );
}

export function DashboardView({
  role,
  screen,
  courseId,
  tab,
}: {
  role: Role;
  screen: DashboardScreen;
  courseId?: string;
  tab?: string;
}) {
  const { data: viewer } = useViewer();
  if (!viewer || viewer.role.code !== role) return <LoadingRows />;
  if (screen === 'account') return <Account key={viewer.id} viewer={viewer} />;
  if (role === 'STUDENT') {
    if (screen === 'recommendations')
      return <Recommendations viewerId={viewer.id} />;
    if (screen === 'notifications' || screen === 'certificates')
      return <StudentRecords key={screen} viewerId={viewer.id} kind={screen} />;
    return screen === 'topics' ? (
      <TopicProgress viewer={viewer} />
    ) : (
      <StudentCourses viewer={viewer} overview={screen === 'overview'} />
    );
  }
  if (role === 'INSTRUCTOR') {
    if (screen === 'create')
      return (
        <div className="space-y-5">
          <h1 className="text-3xl font-bold">Create course</h1>
          <CourseForm viewerId={viewer.id} />
        </div>
      );
    return courseId ? (
      <InstructorCourse
        key={courseId}
        viewerId={viewer.id}
        courseId={courseId}
        tab={tab}
      />
    ) : (
      <CourseList
        key={screen}
        viewerId={viewer.id}
        mode="instructor"
        name={viewer.displayName}
        overview={screen === 'overview'}
      />
    );
  }
  if (screen === 'overview' || screen === 'analytics')
    return (
      <PlatformDashboard viewerId={viewer.id} detail={screen === 'analytics'} />
    );
  if (screen === 'users' || screen === 'instructors')
    return (
      <Accounts
        key={screen}
        viewer={viewer}
        instructors={screen === 'instructors'}
      />
    );
  if (screen === 'categories') return <Categories viewerId={viewer.id} />;
  if (screen === 'reports') return <Reports viewerId={viewer.id} />;
  return courseId ? (
    <AdminCourseDetail
      key={courseId}
      viewerId={viewer.id}
      courseId={courseId}
      moderation={screen === 'moderation'}
    />
  ) : (
    <CourseList
      key={screen}
      viewerId={viewer.id}
      mode={screen === 'moderation' ? 'moderation' : 'reviews'}
    />
  );
}
