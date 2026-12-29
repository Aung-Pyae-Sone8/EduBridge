'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ReportContent } from '@/components/management/report-content';
import { CertificateCard } from './certificate';
import { Button } from '@/components/ui/button';
import { CardSkeletons, EmptyState } from '@/components/ui/states';
import { api, errorMessage, statusOf } from '@/lib/api';
import type {
  CourseDetail,
  Enrollment,
  LessonContent,
  Page,
} from '@/lib/contracts';
import {
  courseApi,
  learningPath,
  lessonPath,
  type Activity,
  type Assignment,
  type Certificate,
  type Quiz,
} from '@/lib/student';
import { useViewer } from '@/lib/viewer';
import { AssignmentWork } from './assignment';
import { QuizWork } from './quiz';
import {
  PrivateFile,
  QueryContent,
  useCourseQuery,
  VideoDownload,
} from './course-data';
import { Panel } from './sections';

type Grant = { url: string; expiresIn: number };
type Resource = LessonContent['resources'][number];
export type WorkspaceRoute =
  | { kind: 'home' }
  | { kind: 'lesson' | 'assignment'; id: string }
  | { kind: 'quiz'; id: string; attemptId?: string };

function VideoLesson({
  endpoint,
  resource,
  captions,
  position,
  video,
  onPosition,
}: {
  endpoint: string;
  resource: Resource;
  captions?: Resource;
  position: number;
  video: React.RefObject<HTMLVideoElement | null>;
  onPosition: (seconds: number) => void;
}) {
  const resumeAt = useRef(position);
  const [failed, setFailed] = useState(false);
  const grant = useMutation({
    mutationFn: async () => {
      const media = api<Grant>(`${endpoint}/resources/${resource.id}/download`);
      const track =
        captions &&
        api<Grant>(`${endpoint}/resources/${captions.id}/download`).catch(
          () => undefined,
        );
      const [source, caption] = await Promise.all([media, track]);
      return { source, caption };
    },
    onSuccess: () => setFailed(false),
  });
  function load() {
    if (video.current && video.current.readyState > 0)
      resumeAt.current = video.current.currentTime;
    grant.mutate();
  }
  return (
    <div className="space-y-3">
      {grant.data && (
        <video
          key={grant.data.source.url}
          ref={video}
          controls
          controlsList="nodownload"
          playsInline
          preload="metadata"
          aria-label={resource.label}
          className="aspect-video w-full rounded-lg bg-black"
          crossOrigin={grant.data.caption ? 'anonymous' : undefined}
          src={grant.data.source.url}
          onLoadedMetadata={({ currentTarget }) => {
            if (resumeAt.current > 0 && Number.isFinite(currentTarget.duration))
              currentTarget.currentTime = Math.min(
                resumeAt.current,
                currentTarget.duration,
              );
          }}
          onTimeUpdate={({ currentTarget }) =>
            onPosition(currentTarget.currentTime)
          }
          onError={() => setFailed(true)}
        >
          {grant.data.caption && (
            <track
              kind="captions"
              label={captions?.label ?? 'Captions'}
              src={grant.data.caption.url}
            />
          )}
        </video>
      )}
      {!grant.data && (
        <div className="grid aspect-video place-items-center rounded-lg bg-muted">
          <Button onClick={load} disabled={grant.isPending}>
            {grant.isPending
              ? 'Loading video…'
              : position
                ? 'Load video at saved position'
                : 'Load video'}
          </Button>
        </div>
      )}
      {grant.data && (
        <Button
          size="sm"
          variant="outline"
          onClick={load}
          disabled={grant.isPending}
        >
          Refresh video link
        </Button>
      )}
      <VideoDownload
        endpoint={`${endpoint}/resources/${resource.id}/download`}
      />
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          The video couldn’t load. Refresh the video link to continue.
        </p>
      )}
      {grant.isError && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(grant.error)}
        </p>
      )}
    </div>
  );
}

function LessonStudy({
  viewerId,
  course,
  lesson,
  activity,
}: {
  viewerId: string;
  course: CourseDetail;
  lesson: LessonContent;
  activity: Activity;
}) {
  const client = useQueryClient();
  const endpoint = `${courseApi(course.id)}/lessons/${lesson.id}`;
  const revision = useRef(activity.revision);
  const busy = useRef(false);
  const playback = useRef<number>(undefined);
  const video = useRef<HTMLVideoElement>(null);
  const [saveError, setSaveError] = useState('');
  const [complete, setComplete] = useState(Boolean(activity.completedAt));
  const media = lesson.resources.find((resource) => resource.kind === 'VIDEO');
  const captions = lesson.resources.find(
    (resource) => resource.kind === 'CAPTIONS',
  );

  useEffect(() => {
    let active = true;
    const progressKey = [
      'student-course',
      viewerId,
      `${endpoint}/progress`,
      undefined,
    ];
    async function save(force = false) {
      if (busy.current || (!force && document.visibilityState !== 'visible'))
        return;
      busy.current = true;
      try {
        const positionSeconds =
          playback.current !== undefined && lesson.durationSeconds !== null
            ? Math.min(Math.floor(playback.current), lesson.durationSeconds)
            : undefined;
        const result = await api<Activity>(`${endpoint}/progress`, {
          method: 'PUT',
          data: { expectedRevision: revision.current, positionSeconds },
        });
        revision.current = result.revision;
        client.setQueryData(progressKey, result);
        if (active) setSaveError('');
      } catch (error) {
        if (statusOf(error) === 409) {
          try {
            const latest = await api<Activity>(`${endpoint}/progress`);
            revision.current = latest.revision;
            if (active)
              setSaveError(
                'Progress changed on another device. This lesson will sync again shortly.',
              );
          } catch (refreshError) {
            if (active) setSaveError(errorMessage(refreshError));
          }
        } else if (active) setSaveError(errorMessage(error));
      } finally {
        busy.current = false;
      }
    }
    const flush = () => void save(true);
    void save();
    const timer = window.setInterval(() => {
      if (lesson.format !== 'VIDEO' || (video.current && !video.current.paused))
        void save();
    }, 20_000);
    const onPause = (event: Event) => {
      if (event.target === video.current) flush();
    };
    const onVisibility = () => {
      if (
        document.visibilityState === 'hidden' &&
        playback.current !== undefined
      )
        flush();
    };
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('pause', onPause, true);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('pause', onPause, true);
      document.removeEventListener('visibilitychange', onVisibility);
      if (playback.current !== undefined) flush();
      void client.invalidateQueries({
        queryKey: ['student-dashboard', viewerId],
      });
    };
  }, [client, endpoint, lesson.durationSeconds, lesson.format, viewerId]);

  const mark = useMutation({
    mutationFn: () => api(`${endpoint}/completion`, { method: 'PUT' }),
    onSuccess: () => {
      setComplete(true);
      void client.invalidateQueries({
        queryKey: ['enrollment', viewerId, course.id],
      });
      void client.invalidateQueries({ queryKey: ['enrollments', viewerId] });
      void client.invalidateQueries({
        queryKey: ['student-dashboard', viewerId],
      });
    },
  });
  const lessons = course.sections.flatMap((section) => section.lessons);
  const index = lessons.findIndex(({ id }) => id === lesson.id);
  const prev = lessons[index - 1];
  const next = lessons[index + 1];
  return (
    <div className="space-y-5">
      <Panel title={lesson.title}>
        {media && (
          <VideoLesson
            endpoint={endpoint}
            resource={media}
            captions={captions}
            position={activity.positionSeconds ?? 0}
            video={video}
            onPosition={(seconds) => {
              if (Number.isFinite(seconds)) playback.current = seconds;
            }}
          />
        )}
        {lesson.body && (
          <div className="my-4 max-w-prose whitespace-pre-wrap break-words text-base leading-8">
            {lesson.body}
          </div>
        )}
        {lesson.resources.some((resource) => resource.kind !== 'VIDEO') && (
          <div className="mt-4 border-t pt-4">
            <h3 className="mb-2 font-bold">Lesson resources</h3>
            {lesson.resources
              .filter((resource) => resource.kind !== 'VIDEO')
              .map((resource) => (
                <PrivateFile
                  key={resource.id}
                  endpoint={`${endpoint}/resources/${resource.id}/download`}
                  label={resource.label}
                />
              ))}
          </div>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button
            onClick={() => mark.mutate()}
            disabled={complete || mark.isPending}
          >
            {complete
              ? 'Lesson completed'
              : mark.isPending
                ? 'Saving…'
                : 'Mark lesson complete'}
          </Button>
          <ReportContent
            viewerId={viewerId}
            courseId={course.id}
            lessonId={lesson.id}
          />
          {saveError && (
            <p role="status" className="text-sm text-muted-foreground">
              {saveError}
            </p>
          )}
        </div>
        {mark.isError && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {errorMessage(mark.error)}
          </p>
        )}
      </Panel>
      <nav
        aria-label="Lesson navigation"
        className="flex flex-wrap justify-between gap-2"
      >
        {prev && (
          <Button variant="outline" asChild>
            <Link href={lessonPath(course.id, prev.id)}>Previous lesson</Link>
          </Button>
        )}
        {next && (
          <Button className="ml-auto" asChild>
            <Link href={lessonPath(course.id, next.id)}>Next lesson</Link>
          </Button>
        )}
      </nav>
    </div>
  );
}

function LessonView({
  viewerId,
  course,
  id,
}: {
  viewerId: string;
  course: CourseDetail;
  id: string;
}) {
  const endpoint = `${courseApi(course.id)}/lessons/${id}`;
  const lesson = useCourseQuery<LessonContent>(viewerId, endpoint);
  const progress = useCourseQuery<Activity>(viewerId, `${endpoint}/progress`);
  return (
    <QueryContent query={lesson}>
      {(content) => (
        <QueryContent query={progress}>
          {(activity) => (
            <LessonStudy
              key={id}
              viewerId={viewerId}
              course={course}
              lesson={content}
              activity={activity}
            />
          )}
        </QueryContent>
      )}
    </QueryContent>
  );
}

function CourseTasks({
  viewerId,
  courseId,
  kind,
}: {
  viewerId: string;
  courseId: string;
  kind: 'quizzes' | 'assignments';
}) {
  const [page, setPage] = useState(1);
  const quiz = kind === 'quizzes';
  const query = useCourseQuery<Page<Quiz | Assignment>>(
    viewerId,
    `${courseApi(courseId)}/${kind}`,
    true,
    page,
  );
  return (
    <Panel title={quiz ? 'Quizzes' : 'Assignments'}>
      <QueryContent query={query}>
        {({ items, pagination }) =>
          items.length ? (
            <>
              <ul className="divide-y">
                {items.map((item) => (
                  <li key={item.id} className="py-3">
                    <Link
                      className="font-semibold text-primary hover:underline"
                      href={learningPath(
                        courseId,
                        `${quiz ? 'quiz' : 'assignment'}/${item.id}`,
                      )}
                    >
                      {item.title}
                    </Link>
                    <p className="text-sm text-muted-foreground">
                      {'allowText' in item
                        ? 'Required for certificate'
                        : `${item.required ? 'Required · ' : ''}${Math.ceil(item.timeLimitSeconds / 60)} min · Pass at ${item.passPercent}%`}
                    </p>
                  </li>
                ))}
              </ul>
              {pagination.totalPages > 1 && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page === 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </Button>
                  <span className="text-sm">
                    Page {page} of {pagination.totalPages}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </Button>
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              No {kind} have been added yet.
            </p>
          )
        }
      </QueryContent>
    </Panel>
  );
}

function CourseHome({
  viewerId,
  course,
  enrollment,
}: {
  viewerId: string;
  course: CourseDetail;
  enrollment: Enrollment;
}) {
  const cache = useQueryClient();
  const resume = useCourseQuery<Activity | null>(
    viewerId,
    `${courseApi(course.id)}/resume`,
  );
  const pending = enrollment.pendingAssignments ?? 0;
  const claim = useMutation({
    mutationFn: () =>
      api<Certificate>(`${courseApi(course.id)}/certificate`, {
        method: 'POST',
      }),
    onSuccess: () =>
      cache.invalidateQueries({ queryKey: ['certificates', viewerId] }),
  });
  const first = course.sections.flatMap((section) => section.lessons)[0];
  return (
    <div className="space-y-4">
      <Panel title="Course overview">
        <p className="mb-4 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
          {course.summary}
        </p>
        <QueryContent query={resume}>
          {(activity) => {
            const id = activity?.lessonId ?? first?.id;
            return id ? (
              <Button asChild>
                <Link href={lessonPath(course.id, id)}>
                  {activity ? 'Resume lesson' : 'Start first lesson'}
                </Link>
              </Button>
            ) : (
              <p className="text-sm">This course has no lessons yet.</p>
            );
          }}
        </QueryContent>
      </Panel>
      <CourseTasks viewerId={viewerId} courseId={course.id} kind="quizzes" />
      <CourseTasks
        viewerId={viewerId}
        courseId={course.id}
        kind="assignments"
      />
      {enrollment.completion.completed && (
        <Panel title="Course certificate">
          {claim.isSuccess ? (
            <>
              <CertificateCard certificate={claim.data} />
              <Button variant="ghost" asChild>
                <Link href="/student/certificates">View all certificates</Link>
              </Button>
            </>
          ) : (
            <>
              <p className="mb-4 text-sm text-muted-foreground">
                {pending
                  ? `Submit ${pending === 1 ? 'the remaining assignment' : 'the remaining ' + pending + ' assignments'} before claiming your certificate. You don’t need to wait for grading.`
                  : 'Complete every lesson and pass all required quizzes to earn your certificate.'}
              </p>
              <Button
                onClick={() => claim.mutate()}
                disabled={claim.isPending || pending > 0}
              >
                {claim.isPending ? 'Claiming…' : 'Claim certificate'}
              </Button>
            </>
          )}
          {claim.isError && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {errorMessage(claim.error)}
            </p>
          )}
        </Panel>
      )}
    </div>
  );
}

function Outline({
  course,
  lessonId,
}: {
  course: CourseDetail;
  lessonId?: string;
}) {
  return (
    <nav aria-label="Course outline" className="space-y-4 pt-3">
      <Link
        href={learningPath(course.id)}
        className="font-semibold text-primary hover:underline"
      >
        Course overview and assessments
      </Link>
      {course.sections.map((section) => (
        <div key={section.id}>
          <h3 className="mb-1 font-semibold">{section.title}</h3>
          <ul className="space-y-1">
            {section.lessons.map((lesson) => (
              <li key={lesson.id}>
                <Link
                  href={lessonPath(course.id, lesson.id)}
                  aria-current={lessonId === lesson.id ? 'page' : undefined}
                  className="block rounded-md px-2 py-1.5 text-sm hover:bg-muted aria-[current=page]:bg-secondary aria-[current=page]:font-semibold"
                >
                  {lesson.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function EnrolledWorkspace({
  viewerId,
  courseId,
  route,
}: {
  viewerId: string;
  courseId: string;
  route: WorkspaceRoute;
}) {
  const enrollment = useQuery({
    queryKey: ['enrollment', viewerId, courseId],
    queryFn: ({ signal }) =>
      api<Enrollment>(`${courseApi(courseId)}/enrollment`, { signal }),
    retry: (count, error) => statusOf(error) !== 404 && count < 2,
  });
  const course = useCourseQuery<CourseDetail>(
    viewerId,
    courseApi(courseId),
    enrollment.isSuccess,
  );
  if (enrollment.isError && statusOf(enrollment.error) === 404)
    return (
      <EmptyState
        title="Enroll to start learning"
        description="Open the course details to enroll and get access to the lessons."
        action={
          <Button asChild>
            <Link href={`/courses/${courseId}`}>Course details</Link>
          </Button>
        }
      />
    );
  return (
    <QueryContent query={enrollment}>
      {(membership) => (
        <QueryContent query={course}>
          {(detail) => (
            <>
              <header className="mb-5">
                <Link
                  href="/student/learning"
                  className="text-sm font-semibold text-primary hover:underline"
                >
                  Back to My Courses
                </Link>
                <h1 className="mt-2 break-words font-display text-3xl font-bold">
                  {detail.title}
                </h1>
                <div className="mt-3 flex max-w-sm items-center gap-3 text-sm">
                  <progress
                    max={100}
                    value={membership.completion.percent}
                    aria-label="Course completion"
                    className="w-full accent-primary"
                  />
                  <span className="whitespace-nowrap">
                    {membership.completion.percent}% complete
                  </span>
                </div>
              </header>
              <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(12rem,16rem)_minmax(0,1fr)]">
                <aside className="min-w-0 rounded-xl border bg-card p-4 xl:self-start">
                  <details className="xl:hidden">
                    <summary className="cursor-pointer font-bold">
                      Course outline
                    </summary>
                    <Outline
                      course={detail}
                      lessonId={route.kind === 'lesson' ? route.id : undefined}
                    />
                  </details>
                  <div className="hidden xl:block">
                    <h2 className="font-bold">Course outline</h2>
                    <Outline
                      course={detail}
                      lessonId={route.kind === 'lesson' ? route.id : undefined}
                    />
                  </div>
                </aside>
                <div className="min-w-0">
                  {route.kind === 'home' && (
                    <CourseHome
                      viewerId={viewerId}
                      course={detail}
                      enrollment={membership}
                    />
                  )}
                  {route.kind === 'lesson' && (
                    <LessonView
                      key={route.id}
                      viewerId={viewerId}
                      course={detail}
                      id={route.id}
                    />
                  )}
                  {route.kind === 'quiz' && (
                    <QuizWork
                      key={`${route.id}:${route.attemptId ?? ''}`}
                      viewerId={viewerId}
                      courseId={courseId}
                      quizId={route.id}
                      attemptId={route.attemptId}
                    />
                  )}
                  {route.kind === 'assignment' && (
                    <AssignmentWork
                      key={route.id}
                      viewerId={viewerId}
                      courseId={courseId}
                      assignmentId={route.id}
                    />
                  )}
                </div>
              </div>
            </>
          )}
        </QueryContent>
      )}
    </QueryContent>
  );
}

export function Workspace(props: { courseId: string; route: WorkspaceRoute }) {
  const { data: viewer } = useViewer();
  return viewer?.role.code === 'STUDENT' ? (
    <EnrolledWorkspace
      key={viewer.id + props.courseId}
      viewerId={viewer.id}
      {...props}
    />
  ) : (
    <CardSkeletons count={1} />
  );
}
