'use client';

import { passwordPolicy } from '@edubridge/shared-types';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CircleCheck, LoaderCircle, MailCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form';
import { api, errorMessage } from '@/lib/api';
import { safeReturnTo } from '@/lib/backend-policy';
import type { AuthFlow } from '@/lib/auth-flow';
import type { Viewer } from '@/lib/contracts';
import { viewerKey } from '@/lib/viewer';

const copy = {
  login: {
    title: 'Welcome back',
    description: 'Sign in to your EduBridge account.',
    action: 'Sign in',
  },
  register: {
    title: 'Create your account',
    description: 'Register as a student to enroll and track your learning.',
    action: 'Create account',
  },
  'verify-email': {
    title: 'Verify your email',
    description:
      'Enter the code from your email and the password you registered with.',
    action: 'Verify email',
  },
  'resend-verification': {
    title: 'Request another code',
    description:
      'Enter the email associated with your account or instructor invitation.',
    action: 'Send code',
  },
  'forgot-password': {
    title: 'Reset your password',
    description:
      'We’ll send a reset code if your email is linked to an account.',
    action: 'Send reset code',
  },
  'reset-password': {
    title: 'Choose a new password',
    description: 'Enter the reset code from your email and a new password.',
    action: 'Update password',
  },
  'accept-invitation': {
    title: 'Accept your invitation',
    description: 'Enter your instructor invitation code and choose a password.',
    action: 'Activate account',
  },
} as const;

const emailSchema = z.string().email().max(254);
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

function installationId() {
  const key = 'edubridge-installation';
  const valid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  try {
    const known = localStorage.getItem(key);
    if (known && valid.test(known)) return known;
    const id = crypto.randomUUID();
    localStorage.setItem(key, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

export function AuthForm({ flow, next }: { flow: AuthFlow; next?: string }) {
  const router = useRouter();
  const cache = useQueryClient();
  const [result, setResult] = useState(false);
  const [failure, setFailure] = useState('');
  const info = copy[flow];
  const emailNeeded = [
    'login',
    'register',
    'forgot-password',
    'resend-verification',
  ].includes(flow);
  const passwordNeeded = !['forgot-password', 'resend-verification'].includes(
    flow,
  );
  const settingPassword =
    flow === 'register' ||
    flow === 'reset-password' ||
    flow === 'accept-invitation';
  const tokenNeeded = [
    'verify-email',
    'reset-password',
    'accept-invitation',
  ].includes(flow);
  const schema = z
    .object({
      email: z.string(),
      password: z.string(),
      displayName: z.string(),
      token: z.string(),
    })
    .superRefine((values, context) => {
      if (emailNeeded && !emailSchema.safeParse(values.email.trim()).success) {
        context.addIssue({
          code: 'custom',
          path: ['email'],
          message: 'Enter a valid email address.',
        });
      }
      if (
        flow === 'register' &&
        (values.displayName.trim().length < 1 ||
          values.displayName.trim().length > 120 ||
          /\p{Cc}/u.test(values.displayName))
      ) {
        context.addIssue({
          code: 'custom',
          path: ['displayName'],
          message: 'Enter a display name of up to 120 characters.',
        });
      }
      const length = Array.from(values.password).length;
      if (
        passwordNeeded &&
        (length > passwordPolicy.maxLength ||
          (settingPassword
            ? length < passwordPolicy.minLength ||
              !passwordPolicy.requiredCharacters.test(values.password)
            : length === 0))
      ) {
        context.addIssue({
          code: 'custom',
          path: ['password'],
          message: settingPassword
            ? passwordPolicy.message
            : 'Enter your password.',
        });
      }
      if (tokenNeeded && !tokenPattern.test(values.token.trim())) {
        context.addIssue({
          code: 'custom',
          path: ['token'],
          message: 'Paste the 43-character code from your email.',
        });
      }
    });
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '', displayName: '', token: '' },
  });

  function withNext(path: string) {
    return next ? `${path}?next=${encodeURIComponent(next)}` : path;
  }

  const submit = handleSubmit(async (values) => {
    setFailure('');
    const email = values.email.trim();
    try {
      if (flow === 'login') {
        const viewer = await api<Viewer>('/auth/login', {
          method: 'POST',
          data: {
            email,
            password: values.password,
            installationId: installationId(),
            deviceLabel: 'Web browser',
          },
        });
        cache.clear();
        cache.setQueryData(viewerKey, viewer);
        router.replace(safeReturnTo(next, viewer.role.code));
        router.refresh();
        return;
      }
      const data =
        flow === 'register'
          ? {
              email,
              displayName: values.displayName.trim(),
              password: values.password,
            }
          : emailNeeded
            ? { email }
            : { token: values.token.trim(), password: values.password };
      await api(`/auth/${flow}`, { method: 'POST', data });
      setResult(true);
    } catch (error) {
      setFailure(errorMessage(error));
    }
  });

  if (result) {
    const emailSent = [
      'register',
      'resend-verification',
      'forgot-password',
    ].includes(flow);
    const followUp =
      flow === 'forgot-password'
        ? '/reset-password'
        : emailSent
          ? '/verify-email'
          : '/login';
    const detail =
      flow === 'register'
        ? 'If your registration was accepted, your verification code is on its way.'
        : flow === 'forgot-password'
          ? 'If an account matches that email, you’ll receive a reset code.'
          : flow === 'resend-verification'
            ? 'If your account is eligible, a new code is on its way.'
            : flow === 'reset-password'
              ? 'Your password was updated. Sign in with your new password.'
              : 'Your account is ready. You can now sign in.';
    return (
      <div className="grid justify-items-start gap-4" role="status">
        <span className="grid size-12 place-items-center rounded-xl bg-secondary text-primary">
          {emailSent ? (
            <MailCheck className="size-6" aria-hidden="true" />
          ) : (
            <CircleCheck className="size-6" aria-hidden="true" />
          )}
        </span>
        <h1 className="text-4xl font-bold tracking-[-0.05em]">
          {emailSent ? 'Check your email' : 'You’re all set'}
        </h1>
        <p className="text-sm leading-7 text-muted-foreground">{detail}</p>
        <Button asChild size="lg">
          <Link href={withNext(followUp)}>
            {followUp === '/verify-email'
              ? 'Enter verification code'
              : followUp === '/reset-password'
                ? 'Enter reset code'
                : 'Continue to sign in'}{' '}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
        {flow === 'resend-verification' && (
          <Link
            className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
            href={withNext('/accept-invitation')}
          >
            Enter instructor invitation code
          </Link>
        )}
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-[2.4rem] leading-tight font-bold tracking-[-0.055em] sm:text-[2.65rem]">
        {info.title}
      </h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        {info.description}
      </p>
      <form noValidate onSubmit={submit} className="mt-7 grid gap-4">
        {flow === 'register' && (
          <FormField
            id="displayName"
            label="Display name"
            autoComplete="name"
            placeholder="Your name"
            maxLength={120}
            error={errors.displayName?.message}
            {...register('displayName')}
          />
        )}
        {emailNeeded && (
          <FormField
            id="email"
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            maxLength={254}
            error={errors.email?.message}
            {...register('email')}
          />
        )}
        {tokenNeeded && (
          <FormField
            id="token"
            label="Email code"
            autoComplete="one-time-code"
            spellCheck={false}
            placeholder="Paste your code"
            error={errors.token?.message}
            {...register('token')}
          />
        )}
        {passwordNeeded && (
          <FormField
            id="password"
            label={
              flow === 'reset-password' || flow === 'accept-invitation'
                ? 'New password'
                : 'Password'
            }
            password
            autoComplete={settingPassword ? 'new-password' : 'current-password'}
            hint={
              settingPassword && !errors.password
                ? passwordPolicy.message
                : undefined
            }
            error={errors.password?.message}
            {...register('password')}
          />
        )}
        {flow === 'login' && (
          <div className="-mt-1 text-right">
            <Link
              href={withNext('/forgot-password')}
              className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
            >
              Forgot password?
            </Link>
          </div>
        )}
        {failure && (
          <div
            role="alert"
            className="rounded-md bg-destructive-background px-3 py-2.5 text-sm text-destructive"
          >
            {failure}
          </div>
        )}
        <Button
          type="submit"
          size="lg"
          disabled={isSubmitting}
          className="mt-1 w-full"
        >
          {isSubmitting && (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          )}
          {info.action}
          {!isSubmitting && <ArrowRight aria-hidden="true" />}
        </Button>
      </form>
      <div className="mt-6 grid gap-3 text-sm leading-relaxed text-muted-foreground">
        {flow === 'login' ? (
          <>
            <p>
              New to EduBridge?{' '}
              <Link
                className="font-semibold text-primary hover:underline"
                href={withNext('/register')}
              >
                Create an account
              </Link>
            </p>
            <p>
              <Link
                className="font-semibold text-primary hover:underline"
                href={withNext('/accept-invitation')}
              >
                Accept an instructor invitation
              </Link>
            </p>
          </>
        ) : (
          <>
            <p>
              <Link
                className="font-semibold text-primary hover:underline"
                href={withNext('/login')}
              >
                {flow === 'register'
                  ? 'Already registered? Sign in'
                  : 'Back to sign in'}
              </Link>
            </p>
            {tokenNeeded && flow !== 'reset-password' && (
              <p>
                <Link
                  className="font-semibold text-primary hover:underline"
                  href={withNext('/resend-verification')}
                >
                  Request another code
                </Link>
              </p>
            )}
            {flow === 'forgot-password' && (
              <p>
                <Link
                  className="font-semibold text-primary hover:underline"
                  href={withNext('/reset-password')}
                >
                  I already have a reset code
                </Link>
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
