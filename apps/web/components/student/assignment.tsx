'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { api, errorMessage, statusOf } from '@/lib/api';
import {
  assignmentInput,
  courseApi,
  dateLabel,
  learningPath,
  type Assignment,
} from '@/lib/student';
import { PrivateFile, QueryContent, useCourseQuery } from './course-data';
import { Panel } from './sections';

function AssignmentForm({
  assignment,
  endpoint,
  onSaved,
  onConflict,
}: {
  assignment: Assignment;
  endpoint: string;
  onSaved: (result: NonNullable<Assignment['submission']>) => void;
  onConflict: () => void;
}) {
  const [mode, setMode] = useState<'text' | 'file'>(
    assignment.allowText ? 'text' : 'file',
  );
  const [text, setText] = useState(assignment.submission?.text ?? '');
  const [file, setFile] = useState<File>();
  const [validation, setValidation] = useState('');
  const [uploaded, setUploaded] = useState<{ file: File; id: string }>();
  const submit = useMutation({
    mutationFn: async (input: ReturnType<typeof assignmentInput.parse>) => {
      let payload: { text: string } | { assetId: string };
      if (input.mode === 'text') payload = { text: input.text };
      else {
        const asset =
          uploaded?.file === input.file
            ? uploaded
            : {
                file: input.file,
                ...(await api<{ id: string }>(`${endpoint}/uploads`, {
                  method: 'POST',
                  data: input.file,
                  headers: { 'Content-Type': 'application/pdf' },
                  params: { fileName: input.file.name },
                  timeout: 125_000,
                })),
              };
        setUploaded(asset);
        payload = { assetId: asset.id };
      }
      return api<NonNullable<Assignment['submission']>>(
        `${endpoint}/submission`,
        {
          method: 'PUT',
          data: {
            ...payload,
            expectedRevision: assignment.submission?.revision ?? 0,
          },
        },
      );
    },
    onSuccess: (result) => {
      setFile(undefined);
      setUploaded(undefined);
      onSaved(result);
    },
    onError: (error) => {
      if (statusOf(error) === 409) onConflict();
    },
  });
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = assignmentInput.safeParse(
      mode === 'text' ? { mode, text } : { mode, file },
    );
    if (!input.success) {
      setValidation(
        mode === 'file'
          ? 'Choose a nonempty PDF file up to 15 MB.'
          : (input.error.issues[0]?.message ?? 'Check your response.'),
      );
      return;
    }
    setValidation('');
    submit.mutate(input.data);
  }

  return (
    <form onSubmit={save} className="mt-5 space-y-4 border-t pt-5">
      {assignment.allowFile && assignment.allowText && (
        <fieldset className="flex flex-wrap gap-4" disabled={submit.isPending}>
          <legend className="mb-2 font-semibold">Submission format</legend>
          <label className="flex gap-2">
            <input
              type="radio"
              name="submission-mode"
              checked={mode === 'text'}
              onChange={() => setMode('text')}
            />{' '}
            Written response
          </label>
          <label className="flex gap-2">
            <input
              type="radio"
              name="submission-mode"
              checked={mode === 'file'}
              onChange={() => setMode('file')}
            />{' '}
            PDF file
          </label>
        </fieldset>
      )}
      {mode === 'text' ? (
        <label className="block font-semibold">
          Your response
          <textarea
            className="mt-2 block min-h-40 w-full rounded-md border bg-background p-3 font-normal"
            maxLength={16000}
            value={text}
            disabled={submit.isPending}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
      ) : (
        <label className="block font-semibold">
          Choose a PDF up to 15 MB
          <input
            type="file"
            accept="application/pdf,.pdf"
            disabled={submit.isPending}
            className="mt-2 block w-full rounded-md border bg-background p-2 text-sm font-normal"
            onChange={(event) => setFile(event.target.files?.[0])}
          />
        </label>
      )}
      {(validation || submit.isError) && (
        <p className="text-sm text-destructive" role="alert">
          {validation || errorMessage(submit.error)}
        </p>
      )}
      {submit.isSuccess && (
        <p role="status" className="text-sm text-muted-foreground">
          Your assignment was submitted.
        </p>
      )}
      <Button type="submit" disabled={submit.isPending}>
        {submit.isPending
          ? 'Submitting…'
          : assignment.submission
            ? 'Replace submission'
            : 'Submit assignment'}
      </Button>
    </form>
  );
}

export function AssignmentWork({
  viewerId,
  courseId,
  assignmentId,
}: {
  viewerId: string;
  courseId: string;
  assignmentId: string;
}) {
  const cache = useQueryClient();
  const endpoint = `${courseApi(courseId)}/assignments/${assignmentId}`;
  const assignment = useCourseQuery<Assignment>(viewerId, endpoint);
  return (
    <QueryContent query={assignment}>
      {(data) => {
        const { submission } = data;
        const closed = Date.parse(data.dueAt) <= Date.now();
        return (
          <Panel title={data.title}>
            <Link
              className="text-sm font-semibold text-primary hover:underline"
              href={learningPath(courseId)}
            >
              Back to course assessments
            </Link>
            <p className="my-3 text-sm text-muted-foreground">
              Due {dateLabel(data.dueAt)}
            </p>
            <p className="whitespace-pre-wrap break-words leading-relaxed">
              {data.prompt}
            </p>
            {submission && (
              <section className="mt-4 space-y-2 rounded-lg border bg-background p-4">
                <h3 className="font-bold">Your submission</h3>
                <p className="text-sm text-muted-foreground">
                  Submitted {dateLabel(submission.submittedAt)} · Revision{' '}
                  {submission.revision}
                </p>
                {submission.text && (
                  <p className="whitespace-pre-wrap break-words text-sm">
                    {submission.text}
                  </p>
                )}
                {submission.asset && (
                  <PrivateFile
                    key={submission.asset.id}
                    endpoint={`${endpoint}/submission/download`}
                    label={submission.asset.originalName}
                  />
                )}
                {submission.gradedAt ? (
                  <>
                    <p className="font-semibold">
                      Grade {submission.gradePercent}%
                    </p>
                    {submission.feedback && (
                      <p className="whitespace-pre-wrap break-words">
                        {submission.feedback}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-sm">Awaiting grading</p>
                )}
              </section>
            )}
            {closed ||
            submission?.gradedAt ||
            (submission && !data.allowResubmission) ? (
              <p className="mt-4 text-sm text-muted-foreground">
                {closed
                  ? 'The submission deadline has passed.'
                  : submission?.gradedAt
                    ? 'This submission has been graded.'
                    : 'This assignment accepts one submission.'}
              </p>
            ) : (
              <AssignmentForm
                assignment={data}
                endpoint={endpoint}
                onConflict={() => void assignment.refetch()}
                onSaved={(result) => {
                  cache.setQueryData(
                    ['student-course', viewerId, endpoint, undefined],
                    { ...data, submission: result },
                  );
                  void cache.invalidateQueries({
                    queryKey: ['student-dashboard', viewerId],
                  });
                }}
              />
            )}
          </Panel>
        );
      }}
    </QueryContent>
  );
}
