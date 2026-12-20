'use client';

import axios, {
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios';
import type { ApiEnvelope, ApiFailure, Viewer } from './contracts';

const config = { baseURL: '/api/platform', timeout: 20_000 };
const client = axios.create(config);
const sessionClient = axios.create(config);
let pendingRefresh: Promise<unknown> | undefined;

function sessionLock<T>(operation: () => Promise<T>) {
  return typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request('edubridge-session', operation)
    : operation();
}

client.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (!axios.isAxiosError<ApiFailure>(error)) throw error;
    const request = error.config as
      (InternalAxiosRequestConfig & { retried?: boolean }) | undefined;
    if (
      !request ||
      request.retried ||
      request.url?.startsWith('/auth/') ||
      error.response?.status !== 401 ||
      error.response.data?.error?.code === 'NO_SESSION'
    )
      throw error;
    request.retried = true;
    pendingRefresh ??= sessionLock(() =>
      sessionClient.post('/auth/refresh'),
    ).finally(() => {
      pendingRefresh = undefined;
    });
    await pendingRefresh;
    return client(request);
  },
);

export async function api<T>(path: string, options: AxiosRequestConfig = {}) {
  const response = await client.request<ApiEnvelope<T>>({
    ...options,
    url: path,
  });
  if (response.status === 204) return undefined as T;
  return response.data.data;
}
export async function getViewer(signal?: AbortSignal): Promise<Viewer | null> {
  try {
    return await api<Viewer>('/me', { signal });
  } catch (error) {
    if (statusOf(error) === 401) return null;
    throw error;
  }
}
export function signOut() {
  return sessionLock(() => api('/auth/logout', { method: 'POST' }));
}
export function statusOf(error: unknown) {
  return axios.isAxiosError(error) ? error.response?.status : undefined;
}
export function errorMessage(error: unknown) {
  if (!axios.isAxiosError<ApiFailure>(error))
    return 'Something went wrong. Please try again.';
  if (error.response?.status === 429)
    return 'Too many requests. Please wait a moment and try again.';
  return (
    error.response?.data?.error?.message ??
    'Could not reach EduBridge. Please try again.'
  );
}
