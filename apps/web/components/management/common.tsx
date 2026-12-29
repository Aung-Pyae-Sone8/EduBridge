'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  Modal,
  ModalContent,
  ModalDescription,
  ModalTitle,
  ModalTrigger,
} from '@/components/ui/dialog';
import { Pagination } from '@/components/ui/navigation';
import { CardSkeletons, ErrorState } from '@/components/ui/states';
import { errorMessage } from '@/lib/api';
import type { Page } from '@/lib/contracts';

export const inputClass =
  'mt-1 block w-full rounded-md border bg-background px-3 py-2 text-sm font-normal';
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block text-sm font-semibold">
      {label}
      {children}
    </label>
  );
}
export function Check({
  label,
  name,
  checked,
}: {
  label: string;
  name: string;
  checked?: boolean;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        className="accent-primary"
        type="checkbox"
        name={name}
        defaultChecked={checked}
      />
      {label}
    </label>
  );
}
export function Block({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="font-display text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}
export function Data<T>({
  query,
  children,
}: {
  query: {
    isPending: boolean;
    isError: boolean;
    data?: T;
    error: unknown;
    refetch: () => unknown;
  };
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) return <CardSkeletons count={1} />;
  if (query.isError)
    return (
      <ErrorState
        description={errorMessage(query.error)}
        retry={() => void query.refetch()}
      />
    );
  return query.data === undefined ? null : children(query.data);
}
export function Pages<T>({
  data,
  onPage,
}: {
  data: Page<T>;
  onPage: (page: number) => void;
}) {
  const { page, totalPages } = data.pagination;
  return totalPages > 1 || page > 1 ? (
    <Pagination
      label={
        page <= totalPages ? `Page ${page} of ${totalPages}` : `Page ${page}`
      }
      previous={page > 1 ? () => onPage(page - 1) : undefined}
      next={page < totalPages ? () => onPage(page + 1) : undefined}
    />
  ) : null;
}

export function ValidatedForm<T extends z.ZodType>({
  schema,
  read,
  save,
  children,
  action = 'Save',
  error,
  busy,
  success,
}: {
  schema: T;
  read?: (data: FormData) => unknown;
  save: (input: z.output<T>) => void;
  children: ReactNode;
  action?: string;
  error?: unknown;
  busy?: boolean;
  success?: string;
}) {
  const [validation, setValidation] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed = schema.safeParse(
      read ? read(form) : Object.fromEntries(form),
    );
    if (!parsed.success) {
      setValidation(
        parsed.error.issues
          .map((issue) =>
            [issue.path.join('.'), issue.message].filter(Boolean).join(' · '),
          )
          .join(' '),
      );
      return;
    }
    setValidation('');
    save(parsed.data);
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={busy} className="space-y-3">
        {children}
      </fieldset>
      {(validation || error != null) && (
        <p role="alert" className="text-sm text-destructive">
          {validation || errorMessage(error)}
        </p>
      )}
      {success && (
        <p role="status" className="text-sm text-muted-foreground">
          {success}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? 'Saving…' : action}
      </Button>
    </form>
  );
}

export function Confirm({
  label,
  description,
  submit,
  reason,
  reasonLabel = 'Reason',
  confirmLabel = 'Confirm',
  destructive = false,
}: {
  label: string;
  description: string;
  submit: (reason: string) => Promise<unknown>;
  reason?: boolean;
  reasonLabel?: string;
  confirmLabel?: string;
  destructive?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reason && !value.trim()) return;
    setBusy(true);
    try {
      await submit(value.trim());
      setOpen(false);
      setValue('');
      setError('');
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!busy) {
          setOpen(next);
          setError('');
        }
      }}
    >
      <ModalTrigger asChild>
        <Button size="sm" variant={destructive ? 'destructive' : 'outline'}>
          {label}
        </Button>
      </ModalTrigger>
      <ModalContent>
        <ModalTitle>{label}</ModalTitle>
        <ModalDescription>{description}</ModalDescription>
        <form className="space-y-4" onSubmit={confirm}>
          {reason && (
            <Field label={reasonLabel}>
              <textarea
                className={inputClass}
                value={value}
                onChange={(event) => setValue(event.target.value)}
                maxLength={500}
                required
              />
            </Field>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant={destructive ? 'destructive' : 'default'}
              disabled={busy || (reason && !value.trim())}
            >
              {busy ? 'Saving…' : confirmLabel}
            </Button>
          </div>
        </form>
      </ModalContent>
    </Modal>
  );
}
