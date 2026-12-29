'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { PrivateFile } from '@/components/student/course-data';
import { EmptyState } from '@/components/ui/states';
import { roles, type Viewer } from '@/lib/contracts';
import { dateLabel } from '@/lib/student';
import {
  adminCourse,
  useManagementChange,
  useManagementQuery,
  type LearningMetrics,
  type LessonContent,
  type ManagedDetail,
  type ManagedUser,
  type Page,
  type PlatformOverview,
  type Report,
  type Taxonomy,
} from '@/lib/management';
import { titleCase } from '@/lib/utils';
import {
  Block,
  Confirm,
  Data,
  Field,
  Pages,
  ValidatedForm,
  inputClass,
} from './common';
import { MetricGrid, Metrics } from './metrics';

export function PlatformDashboard({ viewerId }: { viewerId: string }) {
  const overview = useManagementQuery<PlatformOverview>(
    viewerId,
    '/admin/analytics/overview',
  );
  const learning = useManagementQuery<LearningMetrics>(
    viewerId,
    '/admin/analytics/learning',
  );
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold">Platform overview</h1>
      <Block title="Platform at a glance">
        <Data query={overview}>
          {(data) => (
            <MetricGrid
              values={[
                { label: 'Total students', value: data.students },
                { label: 'Total instructors', value: data.instructors },
                { label: 'Published courses', value: data.publishedCourses },
                { label: 'Pending reviews', value: data.pendingCourses },
                {
                  label: 'Active users in the last 30 days',
                  value: data.activeUsers,
                },
              ]}
            />
          )}
        </Data>
      </Block>
      <Block title="Enrollment and completion">
        <Data query={learning}>
          {(data) => <Metrics metrics={data} summaryOnly />}
        </Data>
      </Block>
    </div>
  );
}

const inviteInput = z.object({
  email: z.email().max(254),
  displayName: z.string().trim().min(1).max(120),
  reason: z.string().trim().min(1).max(500),
});
export function Accounts({
  viewer,
  instructors,
}: {
  viewer: Viewer;
  instructors: boolean;
}) {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ email: '', role: '' });
  const path = '/admin/users';
  const query = useManagementQuery<Page<ManagedUser>>(viewer.id, path, {
    page,
    email: filters.email || undefined,
    role: instructors ? 'INSTRUCTOR' : filters.role || undefined,
  });
  const change = useManagementChange(viewer.id, [
    path,
    '/admin/analytics/overview',
  ]);
  const invite = useManagementChange(viewer.id, [
    path,
    '/admin/analytics/overview',
  ]);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    setFilters({
      email: String(input.get('email') ?? '').trim(),
      role: String(input.get('role') ?? ''),
    });
    setPage(1);
  }

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold">
        {instructors ? 'Instructor management' : 'User management'}
      </h1>
      {instructors && (
        <Block title="Invite an instructor">
          <ValidatedForm
            schema={inviteInput}
            save={(data) =>
              invite.mutate({
                path: `${path}/instructors`,
                method: 'POST',
                data,
              })
            }
            action="Send invitation"
            busy={invite.isPending}
            error={invite.error}
            success={
              invite.isSuccess ? 'Instructor invitation requested.' : undefined
            }
          >
            <Field label="Email address">
              <input
                name="email"
                className={inputClass}
                type="email"
                maxLength={254}
                required
              />
            </Field>
            <Field label="Name">
              <input
                name="displayName"
                className={inputClass}
                maxLength={120}
                required
              />
            </Field>
            <Field label="Reason for invitation">
              <textarea
                name="reason"
                className={inputClass}
                maxLength={500}
                required
              />
            </Field>
          </ValidatedForm>
        </Block>
      )}
      <Block title={instructors ? 'Instructor accounts' : 'Platform accounts'}>
        <form className="flex flex-wrap items-end gap-3" onSubmit={filter}>
          <div className="min-w-40 flex-1">
            <Field label="Find by email">
              <input
                name="email"
                type="email"
                className={inputClass}
                maxLength={254}
              />
            </Field>
          </div>
          {!instructors && (
            <Field label="Role">
              <select className={inputClass} name="role">
                <option value="">All roles</option>
                {Object.entries(roles).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Button type="submit">Apply filters</Button>
        </form>
        <Data query={query}>
          {(data) => (
            <>
              {data.items.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[510px] text-left text-sm">
                    <thead>
                      <tr className="border-b">
                        <th scope="col" className="py-2">
                          User
                        </th>
                        <th scope="col">Role</th>
                        <th scope="col">Status</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.items.map((user) => (
                        <tr key={user.id}>
                          <td className="py-3 pr-3">
                            <p className="font-semibold">{user.displayName}</p>
                            <p className="text-xs text-muted-foreground">
                              {user.email}
                            </p>
                          </td>
                          <td>{roles[user.role.code]}</td>
                          <td>
                            {user.active
                              ? user.emailVerifiedAt
                                ? 'Active'
                                : 'Email pending'
                              : 'Disabled'}
                          </td>
                          <td>
                            {user.id !== viewer.id && (
                              <Confirm
                                label={user.active ? 'Deactivate' : 'Activate'}
                                reason
                                destructive={user.active}
                                description={
                                  user.active
                                    ? `Deactivate ${user.displayName} and revoke their sessions.`
                                    : `Restore sign-in access for ${user.displayName}.`
                                }
                                submit={(reason) =>
                                  change.mutateAsync({
                                    path: `${path}/${user.id}/status`,
                                    method: 'PATCH',
                                    data: { reason, active: !user.active },
                                  })
                                }
                              />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No accounts match these filters.
                </p>
              )}
              <Pages data={data} onPage={setPage} />
            </>
          )}
        </Data>
      </Block>
    </div>
  );
}

export function AdminCourseDetail({
  viewerId,
  courseId,
  moderation,
}: {
  viewerId: string;
  courseId: string;
  moderation: boolean;
}) {
  const endpoint = adminCourse(courseId);
  const query = useManagementQuery<ManagedDetail>(viewerId, endpoint);
  const change = useManagementChange(viewerId, [
    endpoint,
    '/admin/courses',
    '/admin/analytics/overview',
    '/admin/reports',
  ]);
  return (
    <Data query={query}>
      {(course) => {
        const decisions = moderation
          ? course.moderatedAt
            ? [['restore', 'Restore course']]
            : course.status === 'PUBLISHED'
              ? [['hide', 'Hide course']]
              : []
          : course.reviewStatus === 'PENDING'
            ? [
                ['approve', 'Approve submission'],
                ['reject', 'Reject submission'],
              ]
            : [];
        return (
          <div className="space-y-5">
            <header className="space-y-2">
              <Link
                className="text-sm font-semibold text-primary hover:underline"
                href={moderation ? '/admin/moderation' : '/admin/reviews'}
              >
                {moderation ? 'Back to moderation' : 'Back to course approval'}
              </Link>
              <h1 className="break-words text-3xl font-bold">{course.title}</h1>
              <p className="text-sm text-muted-foreground">
                {course.instructor.user.displayName} ·{' '}
                {titleCase(course.status)} · {titleCase(course.reviewStatus)}
              </p>
              <p className="whitespace-pre-wrap">{course.summary}</p>
              {course.reviewReason && (
                <p className="text-sm">Review reason: {course.reviewReason}</p>
              )}
              {!course.archivedAt && (
                <div className="flex flex-wrap gap-2">
                  {decisions.map(([action, label]) => (
                    <Confirm
                      key={action}
                      label={label!}
                      reason
                      destructive={action === 'hide' || action === 'reject'}
                      description={
                        action === 'hide'
                          ? 'Remove this course from the catalog and block lesson access until it is restored.'
                          : 'Record this decision and its reason.'
                      }
                      submit={(reason) =>
                        change.mutateAsync({
                          path: `${endpoint}/${action}`,
                          method: 'POST',
                          data: { reason },
                        })
                      }
                    />
                  ))}
                </div>
              )}
            </header>
            {course.objectives.length > 0 && (
              <Block title="Learning objectives">
                <ul className="list-disc space-y-1 pl-5">
                  {course.objectives.map((objective, index) => (
                    <li key={index}>{objective}</li>
                  ))}
                </ul>
              </Block>
            )}
            <Block title="Curriculum review">
              {course.sections.length ? (
                course.sections.map((section) => (
                  <section
                    className="space-y-2 border-b pb-3 last:border-0"
                    key={section.id}
                  >
                    <h3 className="font-bold">{section.title}</h3>
                    {section.lessons.map((lesson) => (
                      <AdminLesson
                        key={lesson.id}
                        title={lesson.title}
                        viewerId={viewerId}
                        path={`${endpoint}/lessons/${lesson.id}`}
                      />
                    ))}
                  </section>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">
                  This course has no sections.
                </p>
              )}
            </Block>
          </div>
        );
      }}
    </Data>
  );
}

function AdminLesson({
  viewerId,
  path,
  title,
}: {
  viewerId: string;
  path: string;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  const query = useManagementQuery<LessonContent>(
    viewerId,
    path,
    undefined,
    open,
  );
  return (
    <details
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="rounded-lg border p-3"
    >
      <summary className="cursor-pointer font-medium">{title}</summary>
      {open && (
        <Data query={query}>
          {(lesson) => (
            <div className="mt-3 space-y-3">
              <p className="text-sm text-muted-foreground">
                {titleCase(lesson.format)}
                {lesson.previewable ? ' · Public preview' : ''}
              </p>
              {lesson.body && (
                <p className="whitespace-pre-wrap break-words text-sm">
                  {lesson.body}
                </p>
              )}
              {lesson.resources.map((resource) => (
                <PrivateFile
                  video={resource.kind === 'VIDEO'}
                  key={resource.id}
                  label={resource.label}
                  endpoint={`${path}/resources/${resource.id}/download`}
                />
              ))}
            </div>
          )}
        </Data>
      )}
    </details>
  );
}

const categoryInput = z.object({
  label: z.string().trim().min(1).max(120),
  slug: z
    .string()
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
});
function CategoryForm({
  viewerId,
  category,
}: {
  viewerId: string;
  category?: Taxonomy;
}) {
  const change = useManagementChange(viewerId, ['/categories']);
  return (
    <ValidatedForm
      schema={categoryInput}
      save={(data) =>
        change.mutate({
          path: category
            ? `/admin/categories/${category.id}`
            : '/admin/categories',
          method: category ? 'PATCH' : 'POST',
          data,
        })
      }
      action={category ? 'Save category' : 'Create category'}
      error={change.error}
      busy={change.isPending}
      success={change.isSuccess ? 'Category saved.' : undefined}
    >
      <Field label="Category name">
        <input
          name="label"
          className={inputClass}
          defaultValue={category?.label}
          maxLength={120}
          required
        />
      </Field>
      <Field label="URL slug">
        <input
          name="slug"
          className={inputClass}
          defaultValue={category?.slug}
          placeholder="digital-skills"
          maxLength={80}
          required
        />
      </Field>
    </ValidatedForm>
  );
}
export function Categories({ viewerId }: { viewerId: string }) {
  const [page, setPage] = useState(1);
  const list = useManagementQuery<Page<Taxonomy>>(viewerId, '/categories', {
    page,
    limit: 12,
  });
  const change = useManagementChange(viewerId, ['/categories']);
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold">Category management</h1>
      <Block title="Create a category">
        <CategoryForm viewerId={viewerId} />
      </Block>
      <Block title="Existing categories">
        <Data query={list}>
          {(data) => (
            <>
              {data.items.length ? (
                <ul className="divide-y">
                  {data.items.map((item) => (
                    <li className="space-y-2 py-3" key={item.id}>
                      <p className="font-semibold">
                        {item.label}{' '}
                        <span className="font-normal text-muted-foreground">
                          · {item.slug}
                        </span>
                      </p>
                      <details>
                        <summary className="cursor-pointer text-sm font-medium">
                          Edit category
                        </summary>
                        <CategoryForm viewerId={viewerId} category={item} />
                      </details>
                      <Confirm
                        label="Delete category"
                        destructive
                        description={`Delete ${item.label}. The API allows deletion when the category is unused.`}
                        submit={async () => {
                          await change.mutateAsync({
                            path: `/admin/categories/${item.id}`,
                            method: 'DELETE',
                          });
                          if (page > 1 && data.items.length === 1)
                            setPage(page - 1);
                        }}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No categories have been added.
                </p>
              )}
              <Pages data={data} onPage={setPage} />
            </>
          )}
        </Data>
      </Block>
    </div>
  );
}

export function Reports({ viewerId }: { viewerId: string }) {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('open');
  const path = '/admin/reports';
  const query = useManagementQuery<Page<Report>>(viewerId, path, {
    page,
    status,
  });
  const change = useManagementChange(viewerId, [path]);
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold">Reported content</h1>
      <Block title="Course and lesson reports">
        <Field label="Report status">
          <select
            className={inputClass}
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="open">Open</option>
            <option value="resolved">Resolved</option>
          </select>
        </Field>
        <Data query={query}>
          {(data) => (
            <>
              {data.items.length ? (
                <ul className="divide-y">
                  {data.items.map((report) => (
                    <li key={report.id} className="space-y-2 py-4">
                      <Link
                        className="font-semibold text-primary hover:underline"
                        href={`/admin/moderation/${report.course.id}`}
                      >
                        {report.course.title}
                      </Link>
                      {report.lesson ? (
                        <AdminLesson
                          viewerId={viewerId}
                          path={`${adminCourse(report.course.id)}/lessons/${report.lesson.id}`}
                          title={`Lesson: ${report.lesson.title}`}
                        />
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          Entire course
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {report.reporter.displayName} ·{' '}
                        {dateLabel(report.createdAt)}
                      </p>
                      <p className="whitespace-pre-wrap break-words text-sm">
                        {report.reason}
                      </p>
                      {report.resolvedAt ? (
                        <p className="whitespace-pre-wrap break-words text-sm">
                          {report.reporterNotified
                            ? 'Reply sent'
                            : 'Private resolution'}
                          : {report.resolution}
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {[true, false].map((notifyReporter) => (
                            <Confirm
                              key={notifyReporter ? 'reply' : 'private'}
                              label={
                                notifyReporter
                                  ? 'Reply and resolve'
                                  : 'Resolve privately'
                              }
                              reason
                              reasonLabel={
                                notifyReporter
                                  ? 'Response to reporter'
                                  : 'Private resolution'
                              }
                              confirmLabel={
                                notifyReporter
                                  ? 'Send reply and resolve'
                                  : 'Resolve privately'
                              }
                              description={
                                notifyReporter
                                  ? `This will close the report and send your reply to ${report.reporter.displayName} in Notifications.`
                                  : 'Close the report with an internal note. The reporter will not receive this note.'
                              }
                              submit={async (reason) => {
                                await change.mutateAsync({
                                  path: `${path}/${report.id}`,
                                  method: 'PATCH',
                                  data: { reason, notifyReporter },
                                });
                                if (page > 1 && data.items.length === 1)
                                  setPage(page - 1);
                              }}
                            />
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  title={
                    status === 'open'
                      ? 'No open reports'
                      : 'No resolved reports'
                  }
                  description="Reports filed by learners or instructors appear here."
                />
              )}
              <Pages data={data} onPage={setPage} />
            </>
          )}
        </Data>
      </Block>
    </div>
  );
}
