'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownToLine,
  ArrowRight,
  BookOpen,
  ChevronDown,
  CirclePlay,
  FileText,
  GraduationCap,
  Layers,
  LockKeyhole,
  UserRound,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api, errorMessage, statusOf } from '@/lib/api';
import type {
  CourseDetail,
  Enrollment,
  LessonContent,
  LessonOutline,
} from '@/lib/contracts';
import { learningPath, lessonPath } from '@/lib/student';
import { titleCase } from '@/lib/utils';
import { useViewer } from '@/lib/viewer';
import { Confirm } from '@/components/management/common';
import { useManagementChange } from '@/lib/management';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Modal,
  ModalContent,
  ModalDescription,
  ModalTitle,
  ModalTrigger,
} from '@/components/ui/dialog';
import { Breadcrumbs } from '@/components/ui/navigation';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import { CategoryIcon } from './course-card';

type Grant = { url: string; expiresIn: number };

function Resource({
  endpoint,
  resource,
}: {
  endpoint: string;
  resource: LessonContent['resources'][number];
}) {
  const [active, setActive] = useState(false);
  const [data, setData] = useState<Grant>();
  const video = useRef<HTMLVideoElement>(null);
  const resumeAt = useRef(0);
  const isVideo = resource.kind === 'VIDEO';
  const grant = useMutation({
    mutationFn: () =>
      api<Grant>(`${endpoint}/resources/${resource.id}/download`),
    onSuccess: (result) => {
      setData(result);
      setActive(true);
    },
  });
  function requestGrant() {
    if (video.current) resumeAt.current = video.current.currentTime;
    grant.mutate();
  }
  useEffect(() => {
    if (!data) return;
    const timer = window.setTimeout(
      () => setActive(false),
      data.expiresIn * 1000,
    );
    return () => window.clearTimeout(timer);
  }, [data]);
  const canOpen = active && data;
  return (
    <li className="rounded-md border bg-background p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{resource.label}</span>
        {canOpen && !isVideo ? (
          <Button asChild size="sm" variant="outline">
            <a href={data.url} target="_blank" rel="noopener noreferrer">
              Open file <ArrowDownToLine aria-hidden="true" />
            </a>
          </Button>
        ) : (
          (!isVideo || !canOpen) && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={grant.isPending}
              onClick={requestGrant}
            >
              {grant.isPending
                ? 'Preparing…'
                : isVideo
                  ? data
                    ? 'Renew video link'
                    : 'Load video'
                  : 'Get file link'}
            </Button>
          )
        )}
      </div>
      {data && isVideo && (
        <video
          className="mt-3 max-h-64 w-full rounded-md bg-black"
          controls
          ref={video}
          preload="metadata"
          src={data.url}
          aria-label={resource.label}
          onError={() => setActive(false)}
          onLoadedMetadata={({ currentTarget }) => {
            if (
              resumeAt.current > 0 &&
              Number.isFinite(currentTarget.duration)
            ) {
              currentTarget.currentTime = Math.min(
                resumeAt.current,
                currentTarget.duration,
              );
            }
          }}
        />
      )}
      {grant.isError && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {errorMessage(grant.error)}
        </p>
      )}
    </li>
  );
}

function LessonDialog({
  courseId,
  lesson,
  mode,
}: {
  courseId: string;
  lesson: LessonOutline;
  mode: 'preview' | 'lesson';
}) {
  const [open, setOpen] = useState(false);
  const endpoint = `/courses/${courseId}/${mode === 'preview' ? 'previews' : 'lessons'}/${lesson.id}`;
  const cache = useQueryClient();
  const { data: viewer } = useViewer();
  const content = useQuery({
    queryKey: ['lesson', mode === 'lesson' ? viewer?.id : 'public', endpoint],
    queryFn: ({ signal }) => api<LessonContent>(endpoint, { signal }),
    enabled: open,
  });
  const completion = useMutation({
    mutationFn: () => api(`${endpoint}/completion`, { method: 'PUT' }),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({
          queryKey: ['enrollment', viewer?.id, courseId],
        }),
        cache.invalidateQueries({ queryKey: ['enrollments', viewer?.id] }),
        cache.invalidateQueries({ queryKey: ['topic-progress', viewer?.id] }),
      ]);
    },
  });
  return (
    <Modal open={open} onOpenChange={setOpen}>
      <ModalTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-primary"
        >
          <CirclePlay aria-hidden="true" />{' '}
          {mode === 'preview' ? 'Preview' : 'Open'}
          <span className="sr-only"> {lesson.title}</span>
        </Button>
      </ModalTrigger>
      <ModalContent className="max-w-2xl">
        <ModalTitle className="pr-8 text-2xl leading-tight font-bold">
          {lesson.title}
        </ModalTitle>
        <ModalDescription className="text-sm text-muted-foreground">
          {mode === 'preview'
            ? 'Public lesson preview'
            : titleCase(lesson.format) + ' lesson'}
        </ModalDescription>
        {content.isPending ? (
          <div role="status">
            <span className="sr-only">Loading lesson</span>
            <Skeleton className="h-24" />
          </div>
        ) : content.isError ? (
          <ErrorState
            description={errorMessage(content.error)}
            retry={() => void content.refetch()}
          />
        ) : (
          <div className="grid gap-4">
            {content.data.body && (
              <p className="text-sm leading-relaxed whitespace-pre-wrap">
                {content.data.body}
              </p>
            )}
            {content.data.resources.length > 0 && (
              <ul className="grid gap-2" aria-label="Lesson resources">
                {content.data.resources.map((resource) => (
                  <Resource
                    key={resource.id}
                    endpoint={endpoint}
                    resource={resource}
                  />
                ))}
              </ul>
            )}
            {!content.data.body && !content.data.resources.length && (
              <p className="text-sm text-muted-foreground">
                This lesson has no resources.
              </p>
            )}
          </div>
        )}
        {mode === 'lesson' && content.isSuccess && (
          <div className="grid gap-2 border-t pt-4">
            <Button
              type="button"
              size="sm"
              className="w-fit"
              disabled={completion.isPending || completion.isSuccess}
              onClick={() => completion.mutate()}
            >
              {completion.isPending
                ? 'Saving…'
                : completion.isSuccess
                  ? 'Completion saved'
                  : 'Mark lesson complete'}
            </Button>
            {completion.isError && (
              <p role="alert" className="text-sm text-destructive">
                {errorMessage(completion.error)}
              </p>
            )}
          </div>
        )}
      </ModalContent>
    </Modal>
  );
}

export function CourseDetails({ id }: { id: string }) {
  const cache = useQueryClient();
  const { data: viewer } = useViewer();
  const report = useManagementChange(viewer?.id ?? '', []);
  const course = useQuery({
    queryKey: ['course', id],
    queryFn: ({ signal }) => api<CourseDetail>(`/courses/${id}`, { signal }),
  });
  const enrollment = useQuery({
    queryKey: ['enrollment', viewer?.id, id],
    enabled: viewer?.role.code === 'STUDENT' && course.isSuccess,
    queryFn: async ({ signal }) => {
      try {
        return await api<Enrollment>(`/courses/${id}/enrollment`, { signal });
      } catch (error) {
        if (statusOf(error) === 404) return null;
        throw error;
      }
    },
  });
  const join = useMutation({
    mutationFn: () => api(`/courses/${id}/enrollment`, { method: 'POST' }),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['enrollment', viewer?.id, id] }),
        cache.invalidateQueries({ queryKey: ['enrollments', viewer?.id] }),
      ]);
    },
  });
  if (course.isPending)
    return (
      <div className="site-width py-12" role="status">
        <span className="sr-only">Loading course</span>
        <Skeleton className="mb-5 h-8 max-w-sm" />
        <Skeleton className="h-72" />
      </div>
    );
  if (course.isError)
    return (
      <div className="site-width py-12">
        {statusOf(course.error) === 404 ? (
          <EmptyState
            title="Course not found"
            description="This course may no longer be published."
            action={
              <Button asChild variant="outline">
                <Link href="/courses">Back to courses</Link>
              </Button>
            }
          />
        ) : (
          <ErrorState
            title="Couldn’t load this course"
            description={errorMessage(course.error)}
            retry={() => void course.refetch()}
          />
        )}
      </div>
    );
  const {
    title,
    summary,
    category,
    topics,
    level,
    instructor,
    sections,
    objectives,
    thumbnailUrl,
  } = course.data;
  const count = sections.reduce(
    (total, section) => total + section.lessons.length,
    0,
  );
  return (
    <div className="site-width pt-8 pb-14 sm:pt-11 sm:pb-20">
      <Breadcrumbs
        items={[
          { label: 'Home', href: '/' },
          { label: 'Courses', href: '/courses' },
          { label: title },
        ]}
      />
      <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
        <div className="rounded-[1.55rem] border bg-card px-6 py-8 sm:px-10 sm:py-11">
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{category.label}</Badge>
            <Badge className="bg-muted text-muted-foreground">
              {titleCase(level)}
            </Badge>
          </div>
          <h1 className="mt-5 text-4xl leading-[1.04] font-bold tracking-[-0.055em] sm:text-5xl">
            {title}
          </h1>
          <p className="mt-5 text-base leading-7 whitespace-pre-wrap text-muted-foreground">
            {summary}
          </p>
          {objectives?.length ? (
            <section className="mt-6">
              <h2 className="text-xl font-bold">What you’ll learn</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {objectives.map((objective, index) => (
                  <li key={index}>{objective}</li>
                ))}
              </ul>
            </section>
          ) : null}
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-2">
              <UserRound className="size-4 text-primary" aria-hidden="true" />{' '}
              {instructor.user.displayName}
            </span>
            <span className="inline-flex items-center gap-2">
              <Layers className="size-4 text-primary" aria-hidden="true" />{' '}
              {sections.length} {sections.length === 1 ? 'section' : 'sections'}
            </span>
            <span className="inline-flex items-center gap-2">
              <BookOpen className="size-4 text-primary" aria-hidden="true" />{' '}
              {count} {count === 1 ? 'lesson' : 'lessons'}
            </span>
          </div>
          {topics.length > 0 && (
            <ul
              aria-label="Course topics"
              className="mt-6 flex flex-wrap gap-2"
            >
              {topics.map(({ topic }) => (
                <li key={topic.id}>
                  <Link
                    className="rounded-full"
                    href={`/courses?topic=${encodeURIComponent(topic.slug)}`}
                  >
                    <Badge className="hover:bg-accent">{topic.label}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <aside className="overflow-hidden rounded-xl border bg-card">
          {thumbnailUrl ? (
            <img
              className="h-32 w-full object-cover"
              src={thumbnailUrl}
              alt=""
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="course-art grid h-32 place-items-center">
              <div className="grid size-14 place-items-center rounded-xl bg-card/85 text-primary">
                <CategoryIcon slug={category.slug} className="size-7" />
              </div>
            </div>
          )}
          <div className="grid gap-3 p-5">
            <h2 className="text-xl font-bold tracking-tight">
              {enrollment.data ? 'You’re enrolled' : 'Start this course'}
            </h2>
            {enrollment.data ? (
              <>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">
                    Course completion
                  </span>
                  <strong>{enrollment.data.completion.percent}%</strong>
                </div>
                <progress
                  aria-label="Course completion"
                  max={100}
                  value={enrollment.data.completion.percent}
                  className="h-2 w-full accent-primary"
                />
                <Button asChild variant="outline">
                  <Link href={learningPath(id)}>
                    Open learning workspace <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              </>
            ) : viewer?.role.code === 'STUDENT' ? (
              <>
                <Button
                  type="button"
                  onClick={() => join.mutate()}
                  disabled={
                    enrollment.isPending || join.isPending || enrollment.isError
                  }
                >
                  <GraduationCap aria-hidden="true" />{' '}
                  {join.isPending ? 'Enrolling…' : 'Enroll for free'}
                </Button>
                {enrollment.isError && (
                  <ErrorState
                    description={errorMessage(enrollment.error)}
                    retry={() => void enrollment.refetch()}
                  />
                )}
                {join.isError && (
                  <p role="alert" className="text-sm text-destructive">
                    {errorMessage(join.error)}
                  </p>
                )}
              </>
            ) : !viewer ? (
              <Button asChild>
                <Link
                  href={`/login?next=${encodeURIComponent(`/courses/${id}`)}`}
                >
                  Sign in to enroll <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <p className="text-sm leading-relaxed text-muted-foreground">
                Enrollment is available to student accounts.
              </p>
            )}
          </div>
          {viewer && viewer.role.code !== 'ADMIN' && (
            <div className="border-t p-5">
              {report.isSuccess ? (
                <p role="status" className="text-sm text-muted-foreground">
                  Your report is on file.
                </p>
              ) : (
                <Confirm
                  label="Report course"
                  description="Tell the moderation team what needs review."
                  reason
                  submit={(reason) =>
                    report.mutateAsync({
                      path: `/courses/${id}/reports`,
                      method: 'POST',
                      data: { reason },
                    })
                  }
                />
              )}
            </div>
          )}
        </aside>
        <section id="curriculum" className="min-w-0 scroll-mt-4">
          <h2 className="mb-4 text-2xl font-bold tracking-tight">
            Course content
          </h2>
          <div className="grid gap-3">
            {sections.map((section, index) => (
              <details
                key={section.id}
                open={index === 0}
                className="group rounded-xl border bg-card"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-4 font-semibold sm:px-5 [&::-webkit-details-marker]:hidden">
                  {section.title}
                  <ChevronDown
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <ul className="border-t px-4 sm:px-5">
                  {section.lessons.map((lesson) => (
                    <li
                      key={lesson.id}
                      className="flex min-h-12 items-center justify-between gap-3 py-2 not-last:border-b"
                    >
                      <span className="flex min-w-0 items-center gap-2 text-sm">
                        {lesson.format === 'VIDEO' ? (
                          <CirclePlay
                            className="size-4 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                        ) : (
                          <FileText
                            className="size-4 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                        )}
                        {lesson.title}
                      </span>
                      {enrollment.data ? (
                        <Button variant="outline" size="sm" asChild>
                          <Link href={lessonPath(id, lesson.id)}>
                            Open lesson
                          </Link>
                        </Button>
                      ) : lesson.previewable ? (
                        <LessonDialog
                          courseId={id}
                          lesson={lesson}
                          mode="preview"
                        />
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                          <LockKeyhole className="size-3" aria-hidden="true" />{' '}
                          Enrolled students
                        </span>
                      )}
                    </li>
                  ))}
                  {!section.lessons.length && (
                    <li className="py-4 text-sm text-muted-foreground">
                      No lessons in this section.
                    </li>
                  )}
                </ul>
              </details>
            ))}
            {!sections.length && (
              <EmptyState
                title="No lessons listed"
                description="The course outline is not available."
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
