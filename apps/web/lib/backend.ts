import { platformBase } from './backend-policy';
import { viewerSchema, type Viewer } from './contracts';

export async function backendFetch(
  path: string,
  options: {
    method?: string;
    access?: string;
    body?: string | ArrayBuffer;
    query?: string;
    media?: {
      stream: ReadableStream<Uint8Array>;
      type: string;
      length: string;
    };
  } = {},
) {
  const base = platformBase(process.env.API_BASE_URL);
  if (!base) throw new Error('API_BASE_URL is missing or invalid');
  const init: RequestInit & { duplex?: 'half' } = {
    method: options.method,
    headers: {
      Accept: 'application/json',
      ...(options.media && {
        'Content-Type': options.media.type,
        'Content-Length': options.media.length,
      }),
      ...(options.access && { Authorization: `Bearer ${options.access}` }),
      ...(typeof options.body === 'string' && {
        'Content-Type': 'application/json',
      }),
      ...(options.body instanceof ArrayBuffer && {
        'Content-Type': 'application/pdf',
        'Content-Length': String(options.body.byteLength),
      }),
    },
    body: options.media?.stream ?? options.body,
    ...(options.media && { duplex: 'half' as const }),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(
      options.media
        ? 300_000
        : options.body instanceof ArrayBuffer
          ? 120_000
          : 8_000,
    ),
  };
  return fetch(`${base}/${path}${options.query ?? ''}`, init);
}

export async function readViewer(response: Response): Promise<Viewer> {
  return viewerSchema.parse((await response.json()).data);
}
