'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Modal,
  ModalContent,
  ModalDescription,
  ModalTitle,
  ModalTrigger,
} from '@/components/ui/dialog';
import { api, errorMessage, statusOf } from '@/lib/api';
import type { Page } from '@/lib/contracts';
import {
  answerDraft,
  courseApi,
  dateLabel,
  learningPath,
  quizResponses,
  secondsLeft,
  type Answers,
  type Attempt,
} from '@/lib/student';
import { QueryContent, useCourseQuery } from './course-data';
import { QuizProgress } from './quiz-progress';
import { Panel } from './sections';

const statusLabel = {
  IN_PROGRESS: 'In progress',
  PENDING_GRADE: 'Awaiting grading',
  GRADED: 'Graded',
  EXPIRED: 'Expired',
};

function QuizHistory({
  viewerId,
  courseId,
  quizId,
}: {
  viewerId: string;
  courseId: string;
  quizId: string;
}) {
  const router = useRouter();
  const endpoint = `${courseApi(courseId)}/quizzes/${quizId}/attempts`;
  const href = learningPath(courseId, `quiz/${quizId}`);
  const client = useQueryClient();
  const startKey = useRef<string | null>(null);
  const [page, setPage] = useState(1);
  const history = useCourseQuery<Page<Attempt>>(viewerId, endpoint, true, page);
  const start = useMutation({
    mutationFn: () =>
      api<Attempt>(endpoint, {
        method: 'POST',
        data: { attemptKey: (startKey.current ??= crypto.randomUUID()) },
      }),
    onSuccess: (attempt) => {
      void client.invalidateQueries({
        queryKey: ['student-course', viewerId, endpoint],
      });
      router.push(`${href}/${attempt.id}`);
    },
    onError: () => {
      if (page === 1) void history.refetch();
      else setPage(1);
    },
  });
  return (
    <Panel title="Quiz attempts">
      <Link
        href={learningPath(courseId)}
        className="text-sm font-semibold text-primary hover:underline"
      >
        Back to course assessments
      </Link>
      <QueryContent query={history}>
        {({ items, pagination }) => (
          <>
            {items.length ? (
              <ul className="my-4 divide-y">
                {items.map((attempt) => (
                  <li
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                    key={attempt.id}
                  >
                    <div>
                      <p className="font-semibold">
                        {statusLabel[attempt.status]}
                        {attempt.percent !== null
                          ? ` · ${attempt.percent}%`
                          : ''}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {dateLabel(attempt.startedAt)}
                      </p>
                    </div>
                    {attempt.status !== 'EXPIRED' && (
                      <Button asChild variant="outline" size="sm">
                        <Link href={`${href}/${attempt.id}`}>
                          {attempt.status === 'IN_PROGRESS'
                            ? 'Resume attempt'
                            : 'View results'}
                        </Link>
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="my-4 text-sm text-muted-foreground">
                You have one attempt. The timer starts immediately and keeps
                running if you leave. You cannot retake the quiz after
                submission or timeout.
              </p>
            )}
            {pagination.totalPages > 1 && (
              <div className="mb-4 flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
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
            {page === 1 && items.length === 0 && (
              <Button
                onClick={() => start.mutate()}
                disabled={start.isPending || start.isSuccess}
              >
                {start.isPending ? 'Starting…' : 'Start quiz'}
              </Button>
            )}
          </>
        )}
      </QueryContent>
      {start.isError && (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {errorMessage(start.error)}
        </p>
      )}
    </Panel>
  );
}

function QuizResults({
  attempt,
  history,
}: {
  attempt: Attempt;
  history: string;
}) {
  return (
    <Panel title={attempt.status === 'EXPIRED' ? 'Time is up' : 'Quiz results'}>
      <div className="space-y-4">
        <p className="text-lg font-semibold">
          {attempt.status === 'EXPIRED'
            ? 'Your attempt expired. No further attempts are available.'
            : attempt.status === 'PENDING_GRADE'
              ? 'Your instructor will grade the written answers.'
              : `${attempt.percent}% · ${attempt.passed ? 'Passed' : 'Did not pass'}`}
        </p>
        {attempt.responses?.length ? (
          <ol className="divide-y">
            {attempt.responses.map((response) => (
              <li key={response.questionId} className="space-y-2 py-3">
                <h3 className="font-semibold">{response.question.prompt}</h3>
                <p className="whitespace-pre-wrap text-sm">
                  Your answer:{' '}
                  {response.text ??
                    (response.selections
                      .map(({ option }) => option.text)
                      .join(', ') ||
                      'Unanswered')}
                </p>
                <p className="text-sm font-medium">
                  {response.isCorrect === null
                    ? 'Awaiting grading'
                    : response.isCorrect
                      ? 'Correct'
                      : 'Incorrect'}
                </p>
                {response.question.explanation && (
                  <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                    {response.question.explanation}
                  </p>
                )}
                {response.feedback && (
                  <p className="whitespace-pre-wrap text-sm">
                    {response.feedback}
                  </p>
                )}
              </li>
            ))}
          </ol>
        ) : null}
        <Button variant="outline" asChild>
          <Link href={history}>Back to quiz attempts</Link>
        </Button>
      </div>
    </Panel>
  );
}

function ActiveQuiz({
  attempt,
  receivedAt,
  viewerId,
  endpoint,
  onSubmit,
  history,
}: {
  attempt: Attempt;
  receivedAt: number;
  viewerId: string;
  endpoint: string;
  onSubmit: (result: Attempt) => void;
  history: string;
}) {
  const questions = attempt.questions ?? [];
  const expiresAt = attempt.expiresAt;
  const storageKey = `edubridge-quiz:${viewerId}:${attempt.id}`;
  const [answers, setAnswers] = useState<Answers>({});
  const [draftReady, setDraftReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [index, setIndex] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const legend = useRef<HTMLLegendElement>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      const parsed = answerDraft.safeParse(raw ? JSON.parse(raw) : {});
      if (parsed.success) setAnswers(parsed.data);
    } catch {
      setStorageError(true);
    }
    setDraftReady(true);
  }, [storageKey]);

  useEffect(() => {
    if (!expiresAt) return;
    const anchor = performance.now();
    const server = attempt.serverNow
      ? Date.parse(attempt.serverNow) + Math.max(0, Date.now() - receivedAt)
      : Date.now();
    const tick = () =>
      setRemaining(secondsLeft(expiresAt, server + performance.now() - anchor));
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [attempt.serverNow, expiresAt, receivedAt]);

  function choose(index: number) {
    setIndex(index);
    requestAnimationFrame(() => legend.current?.focus());
  }

  const submission = useMutation({
    mutationFn: (draft: Answers) =>
      api<Attempt>(`${endpoint}/submission`, {
        method: 'PUT',
        data: { responses: quizResponses(questions, answerDraft.parse(draft)) },
      }),
    onSuccess: (result) => {
      try {
        localStorage.removeItem(storageKey);
      } catch {
        /* Storage can be unavailable. */
      }
      onSubmit(result);
    },
    onError: (error) => {
      if (statusOf(error) === 410) {
        try {
          localStorage.removeItem(storageKey);
        } catch {
          /* Storage can be unavailable. */
        }
        onSubmit({ ...attempt, status: 'EXPIRED', questions: undefined });
      }
    },
  });

  function save(questionId: string, value: string | string[]) {
    const next = { ...answers, [questionId]: value };
    setAnswers(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

  const question = questions[index];
  if (!question)
    return (
      <Panel title="Quiz unavailable">
        <p className="text-sm">The questions could not be loaded.</p>
        <Link href={history} className="text-primary underline">
          Back to quiz attempts
        </Link>
      </Panel>
    );
  const value = answers[question.id];
  const selected = Array.isArray(value) ? value : [];
  const hasAnswer = new Set(
    quizResponses(questions, answers).map(({ questionId }) => questionId),
  );
  const expired = remaining === 0;
  const timerLabel =
    remaining === null
      ? '—'
      : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;
  return (
    <Panel title="Quiz in progress">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 text-sm">
        <p>
          {hasAnswer.size} of {questions.length} answered
        </p>
        <p
          className="rounded-md bg-secondary px-3 py-1.5 font-mono font-bold"
          role="timer"
        >
          Time left {timerLabel}
        </p>
      </div>
      {expired && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          Time is up.{' '}
          <Link className="underline" href={history}>
            Return to quiz attempts
          </Link>
          .
        </p>
      )}
      <QuizProgress
        current={index}
        answered={questions.map(({ id }) => hasAnswer.has(id))}
        onSelect={choose}
      />
      <fieldset
        className="my-5 space-y-3"
        disabled={expired || !draftReady || submission.isPending}
      >
        <legend ref={legend} tabIndex={-1} className="mb-3 font-semibold">
          {index + 1}. {question.prompt}
        </legend>
        {question.kind === 'SHORT_ANSWER' ? (
          <label className="block text-sm font-medium">
            Your answer
            <textarea
              className="mt-2 block min-h-32 w-full rounded-md border bg-background p-3"
              maxLength={2000}
              value={typeof value === 'string' ? value : ''}
              onChange={(event) => save(question.id, event.target.value)}
            />
          </label>
        ) : (
          question.options.map((option) => (
            <label
              className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-checked:bg-secondary"
              key={option.id}
            >
              <input
                className="mt-1 accent-primary"
                name={question.id}
                type={question.kind === 'MULTIPLE' ? 'checkbox' : 'radio'}
                checked={selected.includes(option.id)}
                onChange={() =>
                  save(
                    question.id,
                    question.kind === 'MULTIPLE'
                      ? selected.includes(option.id)
                        ? selected.filter((id) => id !== option.id)
                        : [...selected, option.id]
                      : [option.id],
                  )
                }
              />
              <span>{option.text}</span>
            </label>
          ))
        )}
        {selected.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => save(question.id, [])}
          >
            Clear answer
          </Button>
        )}
      </fieldset>
      <p
        className="mb-4 text-sm text-muted-foreground"
        role={storageError ? 'alert' : undefined}
      >
        {storageError
          ? 'This browser could not save your draft. Keep this page open until you submit.'
          : 'Draft answers are saved in this browser.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={index <= 0}
          onClick={() => choose(index - 1)}
        >
          Previous question
        </Button>
        <Button
          variant="outline"
          disabled={index >= questions.length - 1}
          onClick={() => choose(index + 1)}
        >
          Next question
        </Button>
        <Modal open={confirm} onOpenChange={setConfirm}>
          <ModalTrigger asChild>
            <Button
              className="sm:ml-auto"
              disabled={expired || !draftReady || submission.isPending}
            >
              Submit quiz
            </Button>
          </ModalTrigger>
          <ModalContent>
            <ModalTitle>Submit your answers?</ModalTitle>
            <ModalDescription>
              {questions.length - hasAnswer.size} unanswered. This is your only
              attempt. You cannot change your answers after submitting.
            </ModalDescription>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setConfirm(false)}>
                Keep working
              </Button>
              <Button
                disabled={expired || submission.isPending}
                onClick={() => submission.mutate(answers)}
              >
                {submission.isPending ? 'Submitting…' : 'Confirm submission'}
              </Button>
            </div>
            {submission.isError && (
              <p role="alert" className="text-sm text-destructive">
                {errorMessage(submission.error)}
              </p>
            )}
          </ModalContent>
        </Modal>
      </div>
    </Panel>
  );
}

export function QuizWork({
  viewerId,
  courseId,
  quizId,
  attemptId,
}: {
  viewerId: string;
  courseId: string;
  quizId: string;
  attemptId?: string;
}) {
  const client = useQueryClient();
  const list = `${courseApi(courseId)}/quizzes/${quizId}/attempts`;
  const endpoint = `${list}/${attemptId}`;
  const history = learningPath(courseId, `quiz/${quizId}`);
  const query = useCourseQuery<Attempt>(viewerId, endpoint, Boolean(attemptId));
  if (!attemptId)
    return (
      <QuizHistory viewerId={viewerId} courseId={courseId} quizId={quizId} />
    );
  return (
    <QueryContent query={query}>
      {(attempt) =>
        attempt.status === 'IN_PROGRESS' ? (
          <ActiveQuiz
            attempt={attempt}
            receivedAt={query.dataUpdatedAt}
            viewerId={viewerId}
            endpoint={endpoint}
            history={history}
            onSubmit={(result) => {
              client.setQueryData(
                ['student-course', viewerId, endpoint, undefined],
                result,
              );
              void client.invalidateQueries({
                queryKey: ['student-course', viewerId, list],
              });
              void client.invalidateQueries({
                queryKey: ['student-dashboard', viewerId],
              });
              void client.invalidateQueries({
                queryKey: ['notifications', viewerId],
              });
            }}
          />
        ) : (
          <QuizResults attempt={attempt} history={history} />
        )
      }
    </QueryContent>
  );
}
