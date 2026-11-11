'use client';

import { ErrorState } from '@/components/ui/states';

export default function ErrorPage({
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <div className="site-width py-12">
      <ErrorState title="This page couldn’t load" retry={reset} />
    </div>
  );
}
