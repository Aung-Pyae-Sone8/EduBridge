'use client';

import {
  lessonFormats,
  lessonMedia,
  lessonMediaTypes,
  lessonVideoMaxBytes,
} from '@edubridge/shared-types';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { PrivateFile } from '@/components/student/course-data';
import { errorMessage, statusOf } from '@/lib/api';
import { courseLevels } from '@/lib/contracts';
import { dateLabel } from '@/lib/student';
import {
  attachResource,
  authorCourse,
  instructorPage,
  useManagementChange,
  useCategoryOptions,
  useManagementQuery,
  resourceContentType,
  type CourseAction,
  type EnrollmentRow,
  type LearningMetrics,
  type LessonContent,
  type ManagedDetail,
  type Page,
} from '@/lib/management';
import { titleCase } from '@/lib/utils';
import { CourseImage } from './course-image';
import { Assessments } from './assessments';
import {
  Block,
  Check,
  Confirm,
  Data,
  Field,
  Pages,
  ValidatedForm,
  inputClass,
} from './common';
import { Metrics } from './metrics';

const title = z.string().trim().min(1).max(180);
const titleInput = z.object({ title });
const courseInput = z.object({
  title,
  summary: z.string().trim().min(1).max(4000),
  slug: z
    .string()
    .max(140)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  level: z.enum(courseLevels),
  categoryId: z.uuidv4(),
  objectives: z.array(z.string().min(1).max(300)).max(20),
  thumbnailImage: z.string().max(320000).optional(),
  thumbnailUrl: z.null().optional(),
});

export function CourseForm({
  viewerId,
  course,
}: {
  viewerId: string;
  course?: ManagedDetail;
}) {
  const router = useRouter();
  const endpoint = course ? authorCourse(course.id) : '/instructor/courses';
  const categories = useCategoryOptions(viewerId);
  const save = useManagementChange<ManagedDetail>(
    viewerId,
    [endpoint, '/instructor/courses'],
    (result) => {
      if (!course) router.push(instructorPage(result.id, 'sections'));
    },
  );
  return (
    <Block title={course ? 'Edit course details' : 'Course information'}>
      <Data query={categories}>
        {(items) =>
          items.length ? (
            <ValidatedForm
              schema={courseInput}
              read={(form) => ({
                ...Object.fromEntries(form),
                objectives: String(form.get('objectives'))
                  .split('\n')
                  .map((value) => value.trim())
                  .filter(Boolean),
                thumbnailUrl: form.has('removeImage') ? null : undefined,
              })}
              save={(data) =>
                save.mutate({
                  path: endpoint,
                  method: course ? 'PATCH' : 'POST',
                  data,
                })
              }
              action={course ? 'Save course' : 'Create draft'}
              busy={save.isPending}
              error={save.error}
              success={
                course && save.isSuccess ? 'Course details saved.' : undefined
              }
            >
              <Field label="Course title">
                <input
                  name="title"
                  className={inputClass}
                  defaultValue={course?.title}
                  maxLength={180}
                  required
                />
              </Field>
              <Field label="Course URL slug">
                <input
                  name="slug"
                  className={inputClass}
                  defaultValue={course?.slug}
                  readOnly={Boolean(course?.publishedAt)}
                  placeholder="digital-skills"
                  maxLength={140}
                  required
                />
              </Field>
              <Field label="Description">
                <textarea
                  name="summary"
                  className={inputClass}
                  defaultValue={course?.summary}
                  rows={5}
                  maxLength={4000}
                  required
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Category">
                  <select
                    name="categoryId"
                    className={inputClass}
                    defaultValue={course?.category.id ?? ''}
                    required
                  >
                    <option value="" disabled>
                      Choose a category
                    </option>
                    {items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Difficulty">
                  <select
                    name="level"
                    className={inputClass}
                    defaultValue={course?.level ?? 'BEGINNER'}
                  >
                    {courseLevels.map((level) => (
                      <option key={level} value={level}>
                        {titleCase(level)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Learning objectives">
                <textarea
                  name="objectives"
                  rows={4}
                  className={inputClass}
                  defaultValue={course?.objectives.join('\n')}
                />
              </Field>
              <CourseImage
                key={course?.thumbnailUrl}
                current={course?.thumbnailUrl}
              />
            </ValidatedForm>
          ) : (
            <EmptyState
              title="A course category is required"
              description="Ask a platform administrator to create a category before starting your draft."
            />
          )
        }
      </Data>
    </Block>
  );
}

const tabs = [
  ['edit', 'Course details'],
  ['sections', 'Sections and lessons'],
  ['quizzes', 'Quizzes'],
  ['assignments', 'Assignments'],
  ['enrollments', 'Enrollments'],
  ['analytics', 'Analytics'],
] as const;

export function InstructorCourse({
  viewerId,
  courseId,
  tab,
}: {
  viewerId: string;
  courseId: string;
  tab?: string;
}) {
  const endpoint = authorCourse(courseId);
  const query = useManagementQuery<ManagedDetail>(viewerId, endpoint);
  const change = useManagementChange(viewerId, [
    endpoint,
    '/instructor/courses',
  ]);
  const selected = tab ?? 'edit';
  return (
    <Data query={query}>
      {(course) => {
        const draft =
          !course.archivedAt &&
          !course.publishedAt &&
          course.reviewStatus !== 'PENDING';
        const canEdit = !course.archivedAt && course.reviewStatus !== 'PENDING';
        const actions: {
          action: CourseAction;
          label: string;
          description: string;
        }[] = [];
        if (draft && course.reviewStatus !== 'APPROVED')
          actions.push({
            action: 'submit',
            label: 'Submit for review',
            description:
              'Send this draft to the review queue. Editing is paused during review.',
          });
        if (
          !course.archivedAt &&
          !course.moderatedAt &&
          course.reviewStatus === 'APPROVED' &&
          course.status !== 'PUBLISHED'
        )
          actions.push({
            action: 'publish',
            label: 'Publish course',
            description:
              'Make the course available in the catalog. Publication freezes its curriculum.',
          });
        if (!course.archivedAt && course.status === 'PUBLISHED')
          actions.push({
            action: 'unpublish',
            label: 'Unpublish',
            description:
              'Hide the course from the catalog and pause access for enrolled students.',
          });
        if (
          !course.archivedAt &&
          course.status !== 'PUBLISHED' &&
          course.reviewStatus !== 'PENDING'
        )
          actions.push({
            action: 'archive',
            label: 'Archive course',
            description:
              'Archive this course and retain its enrollment and grading history.',
          });
        return (
          <div className="space-y-5">
            <header className="space-y-3">
              <Link
                className="text-sm font-semibold text-primary hover:underline"
                href="/instructor/courses"
              >
                Back to My Courses
              </Link>
              <h1 className="break-words font-display text-3xl font-bold">
                {course.title}
              </h1>
              <p className="text-sm text-muted-foreground">
                {course.archivedAt ? 'Archived' : titleCase(course.status)} ·{' '}
                {titleCase(course.reviewStatus)}
              </p>
              {course.reviewReason && (
                <p className="text-sm">{course.reviewReason}</p>
              )}
              <div className="flex flex-wrap gap-2">
                {actions.map(({ action, label, description }) => (
                  <Confirm
                    key={action}
                    label={label}
                    description={description}
                    destructive={action === 'archive' || action === 'unpublish'}
                    submit={() =>
                      change.mutateAsync({
                        path: `${endpoint}/${action}`,
                        method: 'POST',
                      })
                    }
                  />
                ))}
              </div>
            </header>
            <nav
              aria-label="Course management"
              className="flex flex-wrap gap-2"
            >
              {tabs.map(([value, label]) => (
                <Button
                  key={value}
                  size="sm"
                  variant={selected === value ? 'default' : 'outline'}
                  asChild
                >
                  <Link
                    aria-current={selected === value ? 'page' : undefined}
                    href={instructorPage(courseId, value)}
                  >
                    {label}
                  </Link>
                </Button>
              ))}
            </nav>
            {selected === 'edit' &&
              (canEdit ? (
                <CourseForm viewerId={viewerId} course={course} />
              ) : (
                <Block title="Course details">
                  <p className="whitespace-pre-wrap">{course.summary}</p>
                  {course.objectives.length > 0 && (
                    <ul className="list-disc pl-5">
                      {course.objectives.map((objective, index) => (
                        <li key={index}>{objective}</li>
                      ))}
                    </ul>
                  )}
                </Block>
              ))}
            {selected === 'sections' && (
              <Curriculum
                viewerId={viewerId}
                course={course}
                editable={draft}
              />
            )}
            {(selected === 'quizzes' || selected === 'assignments') && (
              <Assessments
                key={selected}
                viewerId={viewerId}
                course={course}
                editable={draft}
                kind={selected}
              />
            )}
            {selected === 'enrollments' && (
              <Enrollments viewerId={viewerId} courseId={courseId} />
            )}
            {selected === 'analytics' && (
              <CourseAnalytics viewerId={viewerId} courseId={courseId} />
            )}
          </div>
        );
      }}
    </Data>
  );
}

function Enrollments({
  viewerId,
  courseId,
}: {
  viewerId: string;
  courseId: string;
}) {
  const [page, setPage] = useState(1);
  const query = useManagementQuery<Page<EnrollmentRow>>(
    viewerId,
    `${authorCourse(courseId)}/enrollments`,
    { page },
  );
  return (
    <Block title="Student enrollments">
      <Data query={query}>
        {(data) =>
          data.items.length ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[340px] text-left text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="py-2" scope="col">
                        Name
                      </th>
                      <th scope="col">Enrolled</th>
                      <th scope="col">Lessons completed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {data.items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-3 font-medium">{item.name}</td>
                        <td>{dateLabel(item.enrolledAt)}</td>
                        <td>
                          {item.completedLessons} / {item.totalLessons}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pages data={data} onPage={setPage} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              No students are enrolled yet.
            </p>
          )
        }
      </Data>
    </Block>
  );
}

function CourseAnalytics({
  viewerId,
  courseId,
}: {
  viewerId: string;
  courseId: string;
}) {
  const query = useManagementQuery<LearningMetrics>(
    viewerId,
    `${authorCourse(courseId)}/analytics`,
  );
  return (
    <Block title="Course analytics">
      <Data query={query}>{(data) => <Metrics metrics={data} />}</Data>
    </Block>
  );
}

function TitleForm({
  initial,
  label,
  save,
}: {
  initial?: string;
  label: string;
  save: (title: string) => Promise<unknown>;
}) {
  const action = useMutation({ mutationFn: save });
  return (
    <ValidatedForm
      schema={titleInput}
      save={({ title }) => action.mutate(title)}
      action={label}
      busy={action.isPending}
      error={action.error}
      success={action.isSuccess ? 'Saved.' : undefined}
    >
      <Field label="Title">
        <input
          className={inputClass}
          defaultValue={initial}
          name="title"
          maxLength={180}
          required
        />
      </Field>
    </ValidatedForm>
  );
}

function move(ids: string[], id: string, direction: -1 | 1) {
  const index = ids.indexOf(id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= ids.length) return ids;
  const next = ids.slice();
  next.splice(target, 0, ...next.splice(index, 1));
  return next;
}

function OrderButtons({
  name,
  up,
  down,
  busy,
}: {
  name: string;
  up?: () => void;
  down?: () => void;
  busy: boolean;
}) {
  return (
    <div className="flex gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={!up || busy}
        onClick={up}
        aria-label={`Move ${name} up`}
      >
        Up
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={!down || busy}
        onClick={down}
        aria-label={`Move ${name} down`}
      >
        Down
      </Button>
    </div>
  );
}

function Curriculum({
  viewerId,
  course,
  editable,
}: {
  viewerId: string;
  course: ManagedDetail;
  editable: boolean;
}) {
  const endpoint = authorCourse(course.id);
  const change = useManagementChange(viewerId, [endpoint]);
  const sections = course.sections.map(({ id }) => id);
  function reorder(path: string, ids: string[], id: string, direction: -1 | 1) {
    change.mutate({
      path,
      method: 'PUT',
      data: { ids: move(ids, id, direction) },
    });
  }
  return (
    <div className="space-y-4">
      {!editable && (
        <p className="text-sm text-muted-foreground">
          The curriculum is locked during review and after first publication.
        </p>
      )}
      {change.isError && (
        <ErrorState
          title="Couldn’t update the curriculum"
          description={errorMessage(change.error)}
        />
      )}
      {course.sections.map((section, index) => {
        const path = `${endpoint}/sections/${section.id}`;
        const lessons = section.lessons.map(({ id }) => id);
        return (
          <Block key={section.id} title={section.title}>
            {editable && (
              <div className="flex flex-wrap gap-2">
                <OrderButtons
                  name={section.title}
                  busy={change.isPending}
                  up={
                    index > 0
                      ? () =>
                          reorder(
                            `${endpoint}/sections/order`,
                            sections,
                            section.id,
                            -1,
                          )
                      : undefined
                  }
                  down={
                    index < sections.length - 1
                      ? () =>
                          reorder(
                            `${endpoint}/sections/order`,
                            sections,
                            section.id,
                            1,
                          )
                      : undefined
                  }
                />
                <Confirm
                  label="Delete section"
                  description={`Delete “${section.title}” and all its lessons and resource links. Remove any linked quizzes first.`}
                  destructive
                  submit={() => change.mutateAsync({ path, method: 'DELETE' })}
                />
              </div>
            )}
            {editable && (
              <details>
                <summary className="cursor-pointer text-sm font-semibold">
                  Rename section
                </summary>
                <TitleForm
                  initial={section.title}
                  label="Save section name"
                  save={(title) =>
                    change.mutateAsync({
                      path,
                      method: 'PATCH',
                      data: { title },
                    })
                  }
                />
              </details>
            )}
            <ul className="divide-y">
              {section.lessons.map((lesson, index) => (
                <li key={lesson.id} className="py-3">
                  <LessonDisclosure
                    title={`${lesson.title} · ${titleCase(lesson.format)}`}
                    viewerId={viewerId}
                    courseId={course.id}
                    lessonId={lesson.id}
                    editable={editable}
                  />
                  {editable && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <OrderButtons
                        name={lesson.title}
                        busy={change.isPending}
                        up={
                          index > 0
                            ? () =>
                                reorder(
                                  `${path}/lessons/order`,
                                  lessons,
                                  lesson.id,
                                  -1,
                                )
                            : undefined
                        }
                        down={
                          index < lessons.length - 1
                            ? () =>
                                reorder(
                                  `${path}/lessons/order`,
                                  lessons,
                                  lesson.id,
                                  1,
                                )
                            : undefined
                        }
                      />
                      <Confirm
                        label="Delete lesson"
                        description="Delete this lesson and its resource links. Remove any linked quizzes first."
                        destructive
                        submit={() =>
                          change.mutateAsync({
                            path: `${endpoint}/lessons/${lesson.id}`,
                            method: 'DELETE',
                          })
                        }
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {editable && (
              <details>
                <summary className="cursor-pointer text-sm font-semibold">
                  Add lesson
                </summary>
                <ValidatedForm
                  schema={newLessonInput}
                  save={(data) =>
                    change.mutate({
                      path: `${path}/lessons`,
                      method: 'POST',
                      data,
                    })
                  }
                  action="Add lesson"
                  busy={change.isPending}
                >
                  <Field label="Title">
                    <input
                      className={inputClass}
                      name="title"
                      maxLength={180}
                      required
                    />
                  </Field>
                  <LessonFormatFields />
                </ValidatedForm>
              </details>
            )}
          </Block>
        );
      })}
      {editable && (
        <Block title="Add a section">
          <TitleForm
            label="Add section"
            save={(title) =>
              change.mutateAsync({
                path: `${endpoint}/sections`,
                method: 'POST',
                data: { title },
              })
            }
          />
        </Block>
      )}
      {!course.sections.length && !editable && (
        <p>No sections have been added.</p>
      )}
    </div>
  );
}

const newLessonInput = titleInput.extend({ format: z.enum(lessonFormats) });
const lessonInput = newLessonInput.extend({
  body: z.string().max(16000),
  previewable: z.boolean(),
  durationSeconds: z.coerce.number().int().min(1).max(86400).optional(),
});
function LessonFormatFields({ lesson }: { lesson?: LessonContent }) {
  const [format, setFormat] = useState<string>(
    lesson?.format === 'TEXT' ? '' : (lesson?.format ?? 'VIDEO'),
  );
  return (
    <>
      <Field label="Format">
        <select
          className={inputClass}
          name="format"
          required
          value={format}
          onChange={(event) => setFormat(event.target.value)}
        >
          {!format && (
            <option value="" disabled>
              Choose a format
            </option>
          )}
          {lessonFormats.map((value) => (
            <option key={value} value={value}>
              {titleCase(value)}
            </option>
          ))}
        </select>
      </Field>
      {lesson && format === 'VIDEO' && (
        <Field label="Video duration in seconds">
          <input
            type="number"
            min="1"
            max="86400"
            className={inputClass}
            name="durationSeconds"
            defaultValue={lesson.durationSeconds ?? ''}
          />
        </Field>
      )}
    </>
  );
}

const resourceInput = z.object({
  label: title,
  file: z
    .file()
    .min(1)
    .superRefine((file, context) => {
      const type = resourceContentType(file);
      if (!type) {
        context.addIssue({
          code: 'custom',
          message: 'Choose an MP4, WebM, MOV, PDF, or WebVTT file.',
        });
      } else if (file.size > lessonMedia[type].max) {
        context.addIssue({
          code: 'custom',
          message: 'The file exceeds its size limit.',
        });
      }
    }),
});
const resourceAccept = [
  ...lessonMediaTypes,
  ...lessonMediaTypes.map((type) => lessonMedia[type].extension),
].join(',');

function LessonDisclosure({
  title,
  ...props
}: {
  title: string;
  viewerId: string;
  courseId: string;
  lessonId: string;
  editable: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  return (
    <details
      onToggle={(event) => {
        if (event.currentTarget.open) setLoaded(true);
      }}
    >
      <summary className="cursor-pointer font-semibold">{title}</summary>
      {loaded && <LessonEditor {...props} />}
    </details>
  );
}

function LessonEditor({
  viewerId,
  courseId,
  lessonId,
  editable,
}: {
  viewerId: string;
  courseId: string;
  lessonId: string;
  editable: boolean;
}) {
  const endpoint = `${authorCourse(courseId)}/lessons/${lessonId}`;
  const query = useManagementQuery<LessonContent>(viewerId, endpoint);
  const affected = [authorCourse(courseId), endpoint];
  const change = useManagementChange(viewerId, affected);
  const remove = useManagementChange<void>(viewerId, affected);
  const cache = useQueryClient();
  const [cached, setCached] = useState<{ file: File; id: string }>();
  const upload = useMutation({
    mutationFn: async ({ file, label }: z.infer<typeof resourceInput>) => {
      const result = await attachResource(
        courseId,
        lessonId,
        label,
        file,
        file === cached?.file ? cached.id : undefined,
      );
      setCached({ file, id: result.assetId });
      await result.attach();
    },
    onSettled: (_, error) => {
      if (error && statusOf(error) !== 409) return;
      setCached(undefined);
      return cache.invalidateQueries({
        queryKey: ['management', viewerId, endpoint],
      });
    },
  });
  return (
    <div className="my-3 space-y-3 rounded-lg border p-3">
      <Data query={query}>
        {(lesson) => (
          <>
            {editable ? (
              <ValidatedForm
                schema={lessonInput}
                read={(form) => ({
                  ...Object.fromEntries(form),
                  previewable: form.has('previewable'),
                  durationSeconds:
                    form.get('format') === 'VIDEO'
                      ? form.get('durationSeconds') || undefined
                      : undefined,
                })}
                save={(data) =>
                  change.mutate({ path: endpoint, method: 'PATCH', data })
                }
                error={change.error}
                busy={change.isPending}
                success={change.isSuccess ? 'Lesson saved.' : undefined}
              >
                <Field label="Lesson title">
                  <input
                    className={inputClass}
                    name="title"
                    defaultValue={lesson.title}
                    maxLength={180}
                    required
                  />
                </Field>
                <LessonFormatFields lesson={lesson} />
                <Field label="Lesson notes (optional)">
                  <textarea
                    className={inputClass}
                    name="body"
                    defaultValue={lesson.body}
                    rows={5}
                    maxLength={16000}
                  />
                </Field>
                <Check
                  label="Allow public preview"
                  name="previewable"
                  checked={lesson.previewable}
                />
              </ValidatedForm>
            ) : (
              <p className="whitespace-pre-wrap">{lesson.body}</p>
            )}
            <h3 className="border-t pt-3 font-semibold">Resources</h3>
            {lesson.resources.map((resource) => (
              <div
                key={resource.id}
                className="flex flex-wrap items-center gap-2"
              >
                <div className="min-w-0 flex-1">
                  <PrivateFile
                    video={resource.kind === 'VIDEO'}
                    endpoint={`${endpoint}/resources/${resource.id}/download`}
                    label={resource.label}
                  />
                </div>
                {editable && (
                  <Confirm
                    label="Remove resource"
                    description={`Remove “${resource.label}” from this lesson?`}
                    destructive
                    submit={() =>
                      remove.mutateAsync({
                        path: `${endpoint}/resources/${resource.id}`,
                        method: 'DELETE',
                      })
                    }
                  />
                )}
              </div>
            ))}
            {editable && lesson.resources.length > 0 && (
              <p className="text-sm text-muted-foreground">
                Each lesson can have one file. Remove the current file to upload
                a replacement.
              </p>
            )}
            {editable && lesson.resources.length === 0 && (
              <ValidatedForm
                schema={resourceInput}
                save={(input) => {
                  remove.reset();
                  upload.mutate(input);
                }}
                action="Upload and attach"
                error={upload.error}
                busy={upload.isPending}
                success={remove.isSuccess ? 'Resource removed.' : undefined}
              >
                <Field label="Resource label">
                  <input
                    className={inputClass}
                    name="label"
                    maxLength={180}
                    required
                  />
                </Field>
                <Field label="Resource file">
                  <input
                    className={inputClass}
                    name="file"
                    type="file"
                    accept={resourceAccept}
                    required
                  />
                  <span className="text-xs text-muted-foreground">
                    One file per lesson. MP4, WebM, or MOV up to{' '}
                    {lessonVideoMaxBytes / 1024 ** 2} MiB. MP4 and WebM have
                    broader browser playback support. PDF and WebVTT are also
                    accepted.
                  </span>
                </Field>
              </ValidatedForm>
            )}
          </>
        )}
      </Data>
    </div>
  );
}
