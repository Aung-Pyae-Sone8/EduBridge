'use client';

import { useState } from 'react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { PrivateFile } from '@/components/student/course-data';
import { dateLabel, type Attempt } from '@/lib/student';
import {
  authorCourse,
  useManagementChange,
  useManagementQuery,
  type Assignment,
  type ManagedDetail,
  type Page,
  type Quiz,
  type QuizDefinition,
  type SubmissionRow,
} from '@/lib/management';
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

type Kind = 'quizzes' | 'assignments';
const title = z.string().trim().min(1).max(180);

export function Assessments({
  viewerId,
  course,
  editable,
  kind,
}: {
  viewerId: string;
  course: ManagedDetail;
  editable: boolean;
  kind: Kind;
}) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState('');
  const endpoint = `${authorCourse(course.id)}/${kind}`;
  const quiz = kind === 'quizzes';
  const list = useManagementQuery<Page<Quiz | Assignment>>(viewerId, endpoint, {
    page,
  });
  const remove = useManagementChange(
    viewerId,
    [endpoint, authorCourse(course.id)],
    () => {
      setSelected('');
      if (page > 1 && list.data?.items.length === 1) setPage(page - 1);
    },
  );
  return (
    <div className="space-y-4">
      <Block title={quiz ? 'Course quizzes' : 'Course assignments'}>
        {editable && (
          <Button size="sm" onClick={() => setSelected('new')}>
            {quiz ? 'Create quiz' : 'Create assignment'}
          </Button>
        )}
        <Data query={list}>
          {(data) => (
            <>
              {data.items.length ? (
                <ul className="divide-y">
                  {data.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div>
                        <p className="font-semibold">{item.title}</p>
                        <p className="text-sm text-muted-foreground">
                          {'dueAt' in item
                            ? `Due ${dateLabel(item.dueAt)}`
                            : `Pass at ${item.passPercent}% · ${item.timeLimitSeconds} seconds`}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setSelected(item.id)}
                        >
                          {quiz
                            ? editable
                              ? 'Edit quiz'
                              : 'View quiz'
                            : editable
                              ? 'Edit assignment'
                              : 'Grade submissions'}
                        </Button>
                        {editable && (
                          <Confirm
                            label="Delete"
                            description={
                              quiz
                                ? 'Remove this quiz and its questions from the draft.'
                                : 'Remove this assignment from the draft.'
                            }
                            destructive
                            submit={() =>
                              remove.mutateAsync({
                                path: `${endpoint}/${item.id}`,
                                method: 'DELETE',
                              })
                            }
                          />
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No {kind} have been created.
                </p>
              )}
              <Pages
                data={data}
                onPage={(page) => {
                  setPage(page);
                  setSelected('');
                }}
              />
            </>
          )}
        </Data>
      </Block>
      {editable && quiz && selected === 'new' && (
        <QuizEditor
          key="new"
          viewerId={viewerId}
          course={course}
          endpoint={endpoint}
          editable
        />
      )}
      {quiz && selected && selected !== 'new' && (
        <QuizDetail
          key={selected}
          viewerId={viewerId}
          course={course}
          endpoint={endpoint}
          id={selected}
          editable={editable}
        />
      )}
      {editable && !quiz && selected === 'new' && (
        <AssignmentEditor
          key="new"
          viewerId={viewerId}
          endpoint={endpoint}
          courseId={course.id}
        />
      )}
      {!quiz &&
        selected &&
        selected !== 'new' &&
        (() => {
          const item = list.data?.items.find(
            (item): item is Assignment =>
              item.id === selected && 'dueAt' in item,
          );
          return (
            item && (
              <div key={selected} className="space-y-4">
                {editable ? (
                  <AssignmentEditor
                    viewerId={viewerId}
                    endpoint={endpoint}
                    courseId={course.id}
                    assignment={item}
                  />
                ) : (
                  <Block title={item.title}>
                    <p className="whitespace-pre-wrap">{item.prompt}</p>
                  </Block>
                )}
                <Grading
                  viewerId={viewerId}
                  endpoint={`${endpoint}/${selected}/submissions`}
                />
              </div>
            )
          );
        })()}
    </div>
  );
}

const kinds = ['SINGLE', 'MULTIPLE', 'TRUE_FALSE', 'SHORT_ANSWER'] as const;
const questionLabels = {
  SINGLE: 'Single choice',
  MULTIPLE: 'Multiple answers',
  TRUE_FALSE: 'True or false',
  SHORT_ANSWER: 'Written response',
};
const optionSchema = z.object({
  text: z.string().trim().min(1).max(300),
  correct: z.boolean(),
});
const quizInput = z.object({
  title,
  lessonId: z.uuidv4().optional(),
  passPercent: z.coerce.number().int().min(0).max(100),
  timeLimitSeconds: z.coerce.number().int().min(30).max(10800),
  required: z.boolean(),
  randomizeQuestions: z.boolean(),
  randomizeOptions: z.boolean(),
  questions: z
    .array(
      z.object({
        kind: z.enum(kinds),
        prompt: z.string().trim().min(1).max(1000),
        explanation: z.string().trim().min(1).max(1500).optional(),
        options: z.array(optionSchema).max(8),
      }),
    )
    .min(1)
    .max(30),
});

type QuestionDraft = {
  key: string;
  kind: (typeof kinds)[number];
  prompt: string;
  explanation: string;
  options: { key: string; text: string; correct: boolean }[];
};
function option(text = '', correct = false) {
  return { key: crypto.randomUUID(), text, correct };
}
function question(): QuestionDraft {
  return {
    key: crypto.randomUUID(),
    kind: 'SINGLE',
    prompt: '',
    explanation: '',
    options: [option(), option()],
  };
}

function QuizDetail({
  viewerId,
  course,
  endpoint,
  id,
  editable,
}: {
  viewerId: string;
  course: ManagedDetail;
  endpoint: string;
  id: string;
  editable: boolean;
}) {
  const query = useManagementQuery<QuizDefinition>(
    viewerId,
    `${endpoint}/${id}`,
  );
  return (
    <Data query={query}>
      {(definition) => (
        <div className="space-y-4">
          <QuizEditor
            viewerId={viewerId}
            course={course}
            endpoint={endpoint}
            definition={definition}
            editable={editable}
          />
          {!editable && (
            <WrittenQuizGrading
              viewerId={viewerId}
              endpoint={`${endpoint}/${id}/attempts`}
            />
          )}
        </div>
      )}
    </Data>
  );
}

type InstructorAttempt = Attempt & { studentName?: string };
function WrittenQuizGrading({
  viewerId,
  endpoint,
}: {
  viewerId: string;
  endpoint: string;
}) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState('');
  const list = useManagementQuery<Page<InstructorAttempt>>(viewerId, endpoint, {
    page,
  });
  const labels = {
    IN_PROGRESS: 'In progress',
    PENDING_GRADE: 'Needs grading',
    EXPIRED: 'Expired',
    GRADED: 'Graded',
  };
  return (
    <Block title="Quiz attempts">
      <Data query={list}>
        {(data) => (
          <>
            {data.items.length ? (
              <ul className="divide-y">
                {data.items.map((attempt) => (
                  <li
                    key={attempt.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <div>
                      <p className="font-semibold">
                        {attempt.studentName ?? 'Student'} ·{' '}
                        {labels[attempt.status]}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {dateLabel(attempt.startedAt)}
                      </p>
                    </div>
                    {attempt.status === 'PENDING_GRADE' && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSelected(attempt.id)}
                      >
                        Grade written responses
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No students have attempted this quiz.
              </p>
            )}
            <Pages
              data={data}
              onPage={(page) => {
                setPage(page);
                setSelected('');
              }}
            />
          </>
        )}
      </Data>
      {selected && (
        <QuizGrade
          key={selected}
          viewerId={viewerId}
          endpoint={endpoint}
          id={selected}
        />
      )}
    </Block>
  );
}
const writtenGrades = z
  .array(
    z.object({
      questionId: z.uuidv4(),
      correct: z.boolean(),
      feedback: z.string().max(1000).optional(),
    }),
  )
  .min(1)
  .max(30);
function QuizGrade({
  viewerId,
  endpoint,
  id,
}: {
  viewerId: string;
  endpoint: string;
  id: string;
}) {
  const path = `${endpoint}/${id}`;
  const result = useManagementQuery<Attempt>(viewerId, path);
  const save = useManagementChange(viewerId, [endpoint, path]);
  const [draft, setDraft] = useState<z.infer<typeof writtenGrades>>();
  return (
    <Data query={result}>
      {(attempt) => {
        const pending =
          attempt.responses?.filter(({ isCorrect }) => isCorrect === null) ??
          [];
        if (attempt.status !== 'PENDING_GRADE' || !pending.length)
          return (
            <p role="status" className="text-sm">
              Grading complete.
            </p>
          );
        return (
          <>
            <ValidatedForm
              schema={writtenGrades}
              read={(form) =>
                pending.map(({ questionId }) => ({
                  questionId,
                  correct: form.get(questionId) === 'correct',
                  feedback:
                    String(form.get(`feedback-${questionId}`)).trim() ||
                    undefined,
                }))
              }
              save={setDraft}
              action="Review written grades"
            >
              {pending.map(({ questionId, question, text }) => (
                <fieldset
                  className="space-y-2 rounded-lg border p-3"
                  key={questionId}
                >
                  <legend className="px-1 font-semibold">
                    {question.prompt}
                  </legend>
                  <p className="whitespace-pre-wrap break-words text-sm">
                    {text}
                  </p>
                  <Field label="Result">
                    <select
                      name={questionId}
                      className={inputClass}
                      defaultValue=""
                      required
                    >
                      <option value="" disabled>
                        Select a result
                      </option>
                      <option value="correct">Correct</option>
                      <option value="incorrect">Incorrect</option>
                    </select>
                  </Field>
                  <Field label="Feedback">
                    <textarea
                      name={`feedback-${questionId}`}
                      className={inputClass}
                      maxLength={1000}
                      rows={2}
                    />
                  </Field>
                </fieldset>
              ))}
            </ValidatedForm>
            {draft && (
              <Confirm
                label="Publish quiz grades"
                description="Publish grades and feedback for all written responses in this attempt."
                submit={() =>
                  save.mutateAsync({
                    path: `${path}/grade`,
                    method: 'PUT',
                    data: { answers: draft },
                  })
                }
              />
            )}
          </>
        );
      }}
    </Data>
  );
}

function QuizEditor({
  viewerId,
  course,
  endpoint,
  definition,
  editable,
}: {
  viewerId: string;
  course: ManagedDetail;
  endpoint: string;
  definition?: QuizDefinition;
  editable: boolean;
}) {
  const [questions, setQuestions] = useState<QuestionDraft[]>(
    () =>
      definition?.questions.map((item) => ({
        key: item.id,
        kind: item.kind,
        prompt: item.prompt,
        explanation: item.explanation ?? '',
        options: item.options.map(({ id, text, isCorrect }) => ({
          key: id,
          text,
          correct: isCorrect,
        })),
      })) ?? [
        {
          key: 'initial',
          kind: 'SINGLE',
          prompt: '',
          explanation: '',
          options: [
            { key: 'first', text: '', correct: false },
            { key: 'second', text: '', correct: false },
          ],
        },
      ],
  );
  const [preview, setPreview] = useState(!editable);
  const [created, setCreated] = useState<string>();
  const id = definition?.id ?? created;
  const path = id ? `${endpoint}/${id}` : endpoint;
  const change = useManagementChange<QuizDefinition>(
    viewerId,
    [endpoint, path, authorCourse(course.id)],
    (result) => setCreated(result.id),
  );

  function update(key: string, fields: Partial<QuestionDraft>) {
    setQuestions((current) =>
      current.map((item) => (item.key === key ? { ...item, ...fields } : item)),
    );
  }

  return (
    <Block title={definition?.title ?? 'Quiz builder'}>
      {editable && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setPreview(!preview)}
        >
          {preview ? 'Close preview' : 'Preview questions'}
        </Button>
      )}
      {(preview || !editable) && (
        <section
          className="space-y-3 rounded-lg border bg-background p-4"
          aria-label="Quiz preview"
        >
          <h3 className="font-semibold">Student question preview</h3>
          {questions.map((item, index) => (
            <fieldset key={item.key} className="space-y-2">
              <legend className="font-medium">
                {index + 1}. {item.prompt || 'Question text'}
              </legend>
              {item.kind === 'SHORT_ANSWER' ? (
                <textarea
                  aria-label="Written answer"
                  className={inputClass}
                  rows={2}
                />
              ) : (
                item.options.map((option) => (
                  <label
                    className="flex items-center gap-2 text-sm"
                    key={option.key}
                  >
                    <input
                      name={`preview-${item.key}`}
                      type={item.kind === 'MULTIPLE' ? 'checkbox' : 'radio'}
                    />
                    {option.text || 'Option'}
                  </label>
                ))
              )}
            </fieldset>
          ))}
        </section>
      )}
      {editable && (
        <ValidatedForm
          schema={quizInput}
          read={(form) => ({
            ...Object.fromEntries(form),
            lessonId: form.get('lessonId') || undefined,
            required: form.has('required'),
            randomizeQuestions: form.has('randomizeQuestions'),
            randomizeOptions: form.has('randomizeOptions'),
            questions: questions.map(
              ({ kind, prompt, explanation, options }) => ({
                kind,
                prompt,
                explanation: explanation.trim() || undefined,
                options: options.map(({ text, correct }) => ({
                  text,
                  correct,
                })),
              }),
            ),
          })}
          save={(data) =>
            change.mutate({ path, method: id ? 'PUT' : 'POST', data })
          }
          action="Save quiz"
          busy={change.isPending}
          error={change.error}
          success={change.isSuccess ? 'Quiz saved.' : undefined}
        >
          <Field label="Quiz title">
            <input
              className={inputClass}
              name="title"
              defaultValue={definition?.title}
              required
              maxLength={180}
            />
          </Field>
          <Field label="Linked lesson">
            <select
              className={inputClass}
              name="lessonId"
              defaultValue={definition?.lessonId ?? ''}
            >
              <option value="">Course-level quiz</option>
              {course.sections.map((section) => (
                <optgroup key={section.id} label={section.title}>
                  {section.lessons.map((lesson) => (
                    <option key={lesson.id} value={lesson.id}>
                      {lesson.title}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Passing score (%)">
              <input
                className={inputClass}
                type="number"
                name="passPercent"
                defaultValue={definition?.passPercent ?? 70}
                min={0}
                max={100}
                required
              />
            </Field>
            <Field label="Time limit (seconds)">
              <input
                className={inputClass}
                type="number"
                name="timeLimitSeconds"
                defaultValue={definition?.timeLimitSeconds ?? 900}
                min={30}
                max={10800}
                required
              />
            </Field>
          </div>
          <Check
            label="Required to earn the course certificate"
            name="required"
            checked={definition?.required}
          />
          <Check
            label="Shuffle questions"
            name="randomizeQuestions"
            checked={definition?.randomizeQuestions}
          />
          <Check
            label="Shuffle answer options"
            name="randomizeOptions"
            checked={definition?.randomizeOptions}
          />
          {questions.map((item, index) => (
            <fieldset
              key={item.key}
              className="space-y-3 rounded-md border p-3"
            >
              <legend className="px-1 font-semibold">
                Question {index + 1}
              </legend>
              <Field label="Question type">
                <select
                  className={inputClass}
                  value={item.kind}
                  onChange={(event) => {
                    const kind = event.target.value as QuestionDraft['kind'];
                    update(item.key, {
                      kind,
                      options:
                        kind === 'SHORT_ANSWER'
                          ? []
                          : kind === 'TRUE_FALSE'
                            ? [option('True', true), option('False')]
                            : [option(), option()],
                    });
                  }}
                >
                  {kinds.map((kind) => (
                    <option key={kind} value={kind}>
                      {questionLabels[kind]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Question text">
                <textarea
                  className={inputClass}
                  required
                  rows={2}
                  maxLength={1000}
                  value={item.prompt}
                  onChange={(event) =>
                    update(item.key, { prompt: event.target.value })
                  }
                />
              </Field>
              {item.options.map((answer, answerIndex) => (
                <div
                  className="flex flex-wrap items-end gap-2"
                  key={answer.key}
                >
                  <div className="min-w-32 flex-1">
                    <Field label={`Option ${answerIndex + 1}`}>
                      <input
                        className={inputClass}
                        value={answer.text}
                        maxLength={300}
                        required
                        readOnly={item.kind === 'TRUE_FALSE'}
                        onChange={(event) =>
                          update(item.key, {
                            options: item.options.map((candidate) =>
                              candidate.key === answer.key
                                ? { ...candidate, text: event.target.value }
                                : candidate,
                            ),
                          })
                        }
                      />
                    </Field>
                  </div>
                  <label className="flex min-h-9 items-center gap-2 text-sm">
                    <input
                      name={`correct-${item.key}`}
                      type={item.kind === 'MULTIPLE' ? 'checkbox' : 'radio'}
                      checked={answer.correct}
                      onChange={(event) =>
                        update(item.key, {
                          options: item.options.map((candidate) =>
                            candidate.key === answer.key
                              ? { ...candidate, correct: event.target.checked }
                              : item.kind === 'MULTIPLE'
                                ? candidate
                                : { ...candidate, correct: false },
                          ),
                        })
                      }
                    />{' '}
                    Correct
                  </label>
                  {item.options.length > 2 && item.kind !== 'TRUE_FALSE' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        update(item.key, {
                          options: item.options.filter(
                            ({ key }) => key !== answer.key,
                          ),
                        })
                      }
                    >
                      Remove option
                    </Button>
                  )}
                </div>
              ))}
              {item.options.length > 0 &&
                item.options.length < 8 &&
                item.kind !== 'TRUE_FALSE' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      update(item.key, { options: [...item.options, option()] })
                    }
                  >
                    Add option
                  </Button>
                )}
              <Field label="Explanation after submission">
                <textarea
                  className={inputClass}
                  rows={2}
                  maxLength={1500}
                  value={item.explanation}
                  onChange={(event) =>
                    update(item.key, { explanation: event.target.value })
                  }
                />
              </Field>
              {questions.length > 1 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setQuestions(
                      questions.filter(({ key }) => key !== item.key),
                    )
                  }
                >
                  Remove question
                </Button>
              )}
            </fieldset>
          ))}
          {questions.length < 30 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setQuestions([...questions, question()])}
            >
              Add question
            </Button>
          )}
        </ValidatedForm>
      )}
    </Block>
  );
}

const assignmentSchema = z
  .object({
    title,
    prompt: z.string().trim().min(1).max(8000),
    dueAt: z.iso.datetime(),
    allowText: z.boolean(),
    allowFile: z.boolean(),
    allowResubmission: z.boolean(),
  })
  .refine((input) => input.allowText || input.allowFile, {
    message: 'Choose at least one submission format.',
  });

function localDate(date?: string) {
  if (!date) return undefined;
  const value = new Date(date);
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function AssignmentEditor({
  viewerId,
  endpoint,
  courseId,
  assignment,
}: {
  viewerId: string;
  endpoint: string;
  courseId: string;
  assignment?: Assignment;
}) {
  const [created, setCreated] = useState<string>();
  const id = assignment?.id ?? created;
  const save = useManagementChange<Assignment>(
    viewerId,
    [endpoint, authorCourse(courseId)],
    (result) => setCreated(result.id),
  );
  return (
    <Block title={assignment ? 'Edit assignment' : 'Assignment builder'}>
      <ValidatedForm
        schema={assignmentSchema}
        read={(form) => {
          const due = new Date(String(form.get('dueAt')));
          return {
            ...Object.fromEntries(form),
            dueAt: Number.isFinite(due.getTime()) ? due.toISOString() : '',
            allowText: form.has('allowText'),
            allowFile: form.has('allowFile'),
            allowResubmission: form.has('allowResubmission'),
          };
        }}
        save={(data) =>
          save.mutate({
            path: id ? `${endpoint}/${id}` : endpoint,
            method: id ? 'PUT' : 'POST',
            data,
          })
        }
        action="Save assignment"
        error={save.error}
        busy={save.isPending}
        success={save.isSuccess ? 'Assignment saved.' : undefined}
      >
        <Field label="Assignment title">
          <input
            name="title"
            className={inputClass}
            defaultValue={assignment?.title}
            required
            maxLength={180}
          />
        </Field>
        <Field label="Instructions">
          <textarea
            name="prompt"
            className={inputClass}
            rows={5}
            defaultValue={assignment?.prompt}
            required
            maxLength={8000}
          />
        </Field>
        <Field label="Deadline in your local time">
          <input
            name="dueAt"
            className={inputClass}
            type="datetime-local"
            defaultValue={localDate(assignment?.dueAt)}
            required
          />
        </Field>
        <Check
          label="Accept written responses"
          name="allowText"
          checked={assignment?.allowText ?? true}
        />
        <Check
          label="Accept PDFs"
          name="allowFile"
          checked={assignment?.allowFile ?? true}
        />
        <Check
          label="Allow resubmissions before grading"
          name="allowResubmission"
          checked={assignment?.allowResubmission ?? true}
        />
      </ValidatedForm>
    </Block>
  );
}

function Grading({
  viewerId,
  endpoint,
}: {
  viewerId: string;
  endpoint: string;
}) {
  const [page, setPage] = useState(1);
  const list = useManagementQuery<Page<SubmissionRow>>(viewerId, endpoint, {
    page,
  });
  return (
    <Block title="Assignment grading">
      <Data query={list}>
        {(data) => (
          <>
            {data.items.length ? (
              <ul className="divide-y">
                {data.items.map((item) => (
                  <li key={item.enrollmentId} className="py-3">
                    <details>
                      <summary className="cursor-pointer font-semibold">
                        {item.enrollment.student.user.displayName} ·{' '}
                        {item.gradedAt
                          ? `${item.gradePercent}%`
                          : 'Needs grading'}
                      </summary>
                      <div className="mt-3 space-y-3">
                        <p className="text-sm text-muted-foreground">
                          Submitted {dateLabel(item.submittedAt)} · Revision{' '}
                          {item.revision}
                        </p>
                        {item.text && (
                          <p className="whitespace-pre-wrap break-words">
                            {item.text}
                          </p>
                        )}
                        {item.asset && (
                          <PrivateFile
                            label={item.asset.originalName}
                            endpoint={`${endpoint}/${item.enrollmentId}/download`}
                          />
                        )}
                        {item.gradedAt ? (
                          <p className="whitespace-pre-wrap">{item.feedback}</p>
                        ) : (
                          <GradeForm
                            viewerId={viewerId}
                            item={item}
                            endpoint={endpoint}
                            refresh={() => void list.refetch()}
                          />
                        )}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No students have submitted this assignment.
              </p>
            )}
            <Pages data={data} onPage={setPage} />
          </>
        )}
      </Data>
    </Block>
  );
}
const gradeInput = z.object({
  gradePercent: z.coerce.number().int().min(0).max(100),
  feedback: z.string().trim().min(1).max(4000),
});
function GradeForm({
  viewerId,
  endpoint,
  item,
  refresh,
}: {
  viewerId: string;
  endpoint: string;
  item: SubmissionRow;
  refresh: () => void;
}) {
  const grade = useManagementChange(viewerId, [endpoint]);
  const [draft, setDraft] = useState<z.infer<typeof gradeInput>>();
  return (
    <>
      <ValidatedForm schema={gradeInput} save={setDraft} action="Review grade">
        <Field label="Grade (%)">
          <input
            className={inputClass}
            type="number"
            name="gradePercent"
            min={0}
            max={100}
            required
          />
        </Field>
        <Field label="Feedback">
          <textarea
            className={inputClass}
            name="feedback"
            rows={3}
            maxLength={4000}
            required
          />
        </Field>
      </ValidatedForm>
      {draft && (
        <Confirm
          label={`Publish ${draft.gradePercent}% grade`}
          description={`Publish this grade and feedback for revision ${item.revision}. Students can see it immediately.`}
          submit={async () => {
            try {
              await grade.mutateAsync({
                path: `${endpoint}/${item.enrollmentId}/grade`,
                method: 'PUT',
                data: { ...draft, expectedRevision: item.revision },
              });
              setDraft(undefined);
            } catch (error) {
              refresh();
              throw error;
            }
          }}
        />
      )}
    </>
  );
}
