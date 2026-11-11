'use client';

import { useQuery } from '@tanstack/react-query';
import { getViewer } from './api';
import type { Viewer } from './contracts';

export const viewerKey = ['viewer'] as const;
export function useViewer(initialData?: Viewer) {
  return useQuery({
    queryKey: viewerKey,
    queryFn: ({ signal }) => getViewer(signal),
    staleTime: 30_000,
    refetchOnWindowFocus: 'always',
    initialData,
    retry: false,
  });
}
