'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { CourseCard } from '@/components/site/course-card';
import { Button } from '@/components/ui/button';
import { Pagination } from '@/components/ui/navigation';
import { CardSkeletons, EmptyState, ErrorState } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import type { Course, Page } from '@/lib/contracts';
import {
  dateLabel,
  learningPath,
  lessonPath,
  type Certificate,
  type Notification,
  type StudentDashboard,
} from '@/lib/student';

export function Panel({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-xl border bg-card p-5">
      <h2 className="mb-4 font-display text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Rows({ children }: { children: ReactNode[] }) {
  return children.length ? (
    <ul className="divide-y">{children}</ul>
  ) : (
    <p className="text-sm text-muted-foreground">Nothing to show yet.</p>
  );
}

export function ActivityOverview({ viewerId }: { viewerId: string }) {
  const query = useQuery({
    queryKey: ['student-dashboard', viewerId],
    queryFn: ({ signal }) =>
      api<StudentDashboard>('/me/learning-dashboard', { signal }),
  });
  if (query.isPending) return <CardSkeletons count={2} />;
  if (query.isError)
    return (
      <ErrorState
        description={errorMessage(query.error)}
        retry={() => void query.refetch()}
      />
    );
  const { recent, activity, deadlines, scores, suggested } = query.data;
  const resume = recent[0];
  return (
    <div className="mb-6 grid gap-4 sm:grid-cols-2">
      <Panel title="Continue learning">
        {resume ? (
          <>
            <p className="text-sm text-muted-foreground">
              {resume.enrollment.course.title}
            </p>
            <p className="mb-3 font-semibold">{resume.lesson.title}</p>
            <Button asChild>
              <Link href={lessonPath(resume.courseId, resume.lessonId)}>
                Resume lesson
              </Link>
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Open a lesson in My Courses to pick up where you left off.
          </p>
        )}
      </Panel>
      <Panel title="Learning activity">
        <p className="text-sm">{activity.lessonsOpened} lessons opened</p>
        <p className="mt-2 text-sm">
          {Math.floor(activity.secondsSpent / 60)} minutes of learning
        </p>
        <Link
          className="mt-3 inline-block text-sm font-semibold text-primary hover:underline"
          href="/student/topics"
        >
          See topic progress
        </Link>
      </Panel>
      <Panel title="Recently accessed">
        <Rows>
          {recent.map((item) => (
            <li key={item.lessonId} className="py-2 text-sm">
              <Link
                className="font-semibold text-primary hover:underline"
                href={lessonPath(item.courseId, item.lessonId)}
              >
                {item.lesson.title}
              </Link>
              <p className="text-muted-foreground">
                {item.enrollment.course.title}
                {item.lastSeenAt && ` · ${dateLabel(item.lastSeenAt)}`}
              </p>
            </li>
          ))}
        </Rows>
      </Panel>
      <Panel title="Upcoming assignments">
        <Rows>
          {deadlines.map((item) => (
            <li key={item.id} className="py-2 text-sm">
              <Link
                className="font-semibold text-primary hover:underline"
                href={learningPath(item.courseId, `assignment/${item.id}`)}
              >
                {item.title}
              </Link>
              <p className="text-muted-foreground">
                {item.course.title} · Due {dateLabel(item.dueAt)}
              </p>
            </li>
          ))}
        </Rows>
      </Panel>
      <Panel title="Recent quiz scores">
        <Rows>
          {scores.map((item) => (
            <li key={item.id} className="py-2 text-sm">
              <Link
                className="font-semibold text-primary hover:underline"
                href={learningPath(
                  item.courseId,
                  `quiz/${item.quizId}/${item.id}`,
                )}
              >
                {item.quiz.title}
              </Link>
              <p className="text-muted-foreground">
                {item.correctCount} of {item.questionCount} correct
              </p>
            </li>
          ))}
        </Rows>
      </Panel>
      <Panel title="Suggested next lessons">
        <Rows>
          {suggested.map((item) => (
            <li key={item.id} className="py-2 text-sm">
              <Link
                className="font-semibold text-primary hover:underline"
                href={lessonPath(item.courseId, item.id)}
              >
                {item.title}
              </Link>
              <p className="text-muted-foreground">{item.courseTitle}</p>
            </li>
          ))}
        </Rows>
      </Panel>
    </div>
  );
}

export function Recommendations({ viewerId }: { viewerId: string }) {
  const query = useQuery({
    queryKey: ['recommendations', viewerId],
    queryFn: ({ signal }) => api<Course[]>('/me/recommendations', { signal }),
  });
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Recommended courses</h1>
      {query.isPending ? (
        <CardSkeletons />
      ) : query.isError ? (
        <ErrorState
          description={errorMessage(query.error)}
          retry={() => void query.refetch()}
        />
      ) : query.data.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {query.data.map((course) => (
            <CourseCard key={course.id} course={course} />
          ))}
        </div>
      ) : (
        <EmptyState
          title="You’re caught up"
          description="New courses will appear here as they become available."
        />
      )}
    </>
  );
}

function CertificateCard({ certificate }: { certificate: Certificate }) {
  return (
    <article className="rounded-xl border bg-card p-6 print:break-inside-avoid">
      <p className="text-sm text-muted-foreground">
        EduBridge Myanmar · Certificate of completion
      </p>
      <h2 className="my-2 text-2xl font-bold">
        {certificate.issuedCourseTitle}
      </h2>
      <p>{certificate.issuedName}</p>
      <p className="mt-3 text-sm text-muted-foreground">
        Issued {dateLabel(certificate.issuedAt)}
      </p>
      <p className="break-all text-xs text-muted-foreground">
        Reference {certificate.reference}
      </p>
    </article>
  );
}

export function StudentRecords({
  viewerId,
  kind,
}: {
  viewerId: string;
  kind: 'notifications' | 'certificates';
}) {
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();
  const notifications = kind === 'notifications';
  const key = [kind, viewerId];
  const query = useQuery({
    queryKey: [...key, page],
    queryFn: ({ signal }) =>
      api<Page<Notification | Certificate>>(`/me/${kind}`, {
        signal,
        params: { page },
      }),
  });
  const read = useMutation({
    mutationFn: (id: string) =>
      api(`/me/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  const data = query.data;
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">
        {notifications ? 'Notifications' : 'Certificates'}
      </h1>
      {query.isPending && <CardSkeletons count={2} />}
      {query.isError && (
        <ErrorState
          description={errorMessage(query.error)}
          retry={() => void query.refetch()}
        />
      )}
      {read.isError && (
        <ErrorState
          title="Couldn’t mark notification as read"
          description={errorMessage(read.error)}
        />
      )}
      {data &&
        (!data.items.length ? (
          <EmptyState
            title={
              notifications ? 'No notifications yet' : 'No certificates yet'
            }
            description={
              notifications
                ? 'Quiz results and assignment grades will appear here.'
                : 'Finish a course and pass its required quizzes, then claim your certificate from the learning workspace.'
            }
          />
        ) : (
          <ul className="grid gap-3">
            {data.items.map((item) =>
              'reference' in item ? (
                <li key={item.reference}>
                  <CertificateCard certificate={item} />
                </li>
              ) : (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-4"
                >
                  <div>
                    <p className={item.readAt ? '' : 'font-bold'}>
                      {item.message}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {dateLabel(item.createdAt)} ·{' '}
                      {item.readAt ? 'Read' : 'Unread'}
                    </p>
                  </div>
                  {!item.readAt && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={read.isPending}
                      onClick={() => read.mutate(item.id)}
                    >
                      Mark as read
                    </Button>
                  )}
                </li>
              ),
            )}
          </ul>
        ))}
      {data && data.pagination.totalPages > 1 && (
        <div className="mt-6">
          <Pagination
            label={`Page ${page} of ${data.pagination.totalPages}`}
            previous={page > 1 ? () => setPage(page - 1) : undefined}
            next={
              page < data.pagination.totalPages
                ? () => setPage(page + 1)
                : undefined
            }
          />
        </div>
      )}
    </>
  );
}
