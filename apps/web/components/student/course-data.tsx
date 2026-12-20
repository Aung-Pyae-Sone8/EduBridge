'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { CardSkeletons, ErrorState } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';

type Grant = { url: string; expiresIn: number };

export function useCourseQuery<T>(
  viewerId: string,
  path: string,
  enabled = true,
  page?: number,
) {
  return useQuery({
    queryKey: ['student-course', viewerId, path, page],
    queryFn: ({ signal }) =>
      api<T>(path, { signal, params: page ? { page } : undefined }),
    enabled,
  });
}

export function QueryContent<T>({
  query,
  children,
}: {
  query: {
    isPending: boolean;
    isError: boolean;
    error: unknown;
    data: T | undefined;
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

export function VideoDownload({ endpoint }: { endpoint: string }) {
  const download = useMutation({
    mutationFn: () =>
      api<Grant>(endpoint, { params: { disposition: 'attachment' } }),
    onSuccess: ({ url }) => {
      const link = document.createElement('a');
      link.href = url;
      link.download = '';
      link.referrerPolicy = 'no-referrer';
      link.click();
    },
  });
  return (
    <div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={download.isPending}
        onClick={() => download.mutate()}
      >
        {download.isPending ? 'Preparing download…' : 'Download video'}
      </Button>
      {download.isError && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(download.error)}
        </p>
      )}
    </div>
  );
}

export function PrivateFile({
  video,
  endpoint,
  label,
}: {
  endpoint: string;
  label: string;
  video?: boolean;
}) {
  const grant = useMutation({ mutationFn: () => api<Grant>(endpoint) });
  const [expiredUrl, setExpiredUrl] = useState('');
  const link = grant.data;
  useEffect(() => {
    if (!link) return;
    const timer = window.setTimeout(
      () => setExpiredUrl(link.url),
      link.expiresIn * 1000,
    );
    return () => window.clearTimeout(timer);
  }, [link]);

  return (
    <div className="flex flex-wrap items-center gap-2 py-1">
      <span className="mr-auto text-sm">{label}</span>
      {video && <VideoDownload endpoint={endpoint} />}
      {link && expiredUrl !== link.url && (
        <Button asChild size="sm">
          <a href={link.url} target="_blank" rel="noopener noreferrer">
            Open file
          </a>
        </Button>
      )}
      <Button
        size="sm"
        variant="outline"
        disabled={grant.isPending}
        onClick={() => grant.mutate()}
      >
        {grant.isPending
          ? 'Preparing…'
          : grant.data
            ? 'Refresh file link'
            : 'Get file link'}
      </Button>
      {grant.isError && (
        <p role="alert" className="w-full text-sm text-destructive">
          {errorMessage(grant.error)}
        </p>
      )}
    </div>
  );
}
