import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AuthForm } from '@/components/auth/auth-form';
import { authFlow, authFlowTitle } from '@/lib/auth-flow';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ flow: string }>;
}): Promise<Metadata> {
  const { flow } = await params;
  return { title: authFlow(flow) ? authFlowTitle[flow] : 'Page not found' };
}

export default async function AuthPage({
  params,
  searchParams,
}: {
  params: Promise<{ flow: string }>;
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const [{ flow }, query] = await Promise.all([params, searchParams]);
  if (!authFlow(flow)) notFound();
  const next =
    typeof query.next === 'string' && query.next.length < 500
      ? query.next
      : undefined;
  return <AuthForm key={flow} flow={flow} next={next} />;
}
