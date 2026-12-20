import { isLessonMediaType, lessonMedia } from '@edubridge/shared-types';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { backendFetch, readViewer } from '@/lib/backend';
import {
  accessCookie,
  backendRoute,
  refreshCookie,
} from '@/lib/backend-policy';

const tokenPair = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  expiresIn: z.number().int().positive(),
  refreshExpiresAt: z.string().datetime({ offset: true }),
});
type Tokens = z.infer<typeof tokenPair>;

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
function failure(status: number, code: string, message: string) {
  return reply({ error: { statusCode: status, code, message } }, status);
}
function siteOrigin(request: NextRequest) {
  return process.env.WEB_ORIGIN
    ? new URL(process.env.WEB_ORIGIN).origin
    : request.nextUrl.origin;
}
function cookiesFor(response: NextResponse, origin: string, tokens?: Tokens) {
  const options = {
    httpOnly: true,
    secure: origin.startsWith('https:'),
    sameSite: 'lax' as const,
    path: '/',
  };
  response.cookies.set(accessCookie, tokens?.accessToken ?? '', {
    ...options,
    maxAge: tokens?.expiresIn ?? 0,
  });
  response.cookies.set(
    refreshCookie,
    tokens?.refreshToken ?? '',
    tokens
      ? { ...options, expires: new Date(tokens.refreshExpiresAt) }
      : { ...options, maxAge: 0 },
  );
  return response;
}
async function fromBackend(response: Response) {
  if (response.status === 204)
    return new NextResponse(null, {
      status: 204,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  const payload: unknown = await response.json();
  const outgoing = reply(payload, response.status);
  const retryAfter = response.headers.get('Retry-After');
  if (retryAfter) outgoing.headers.set('Retry-After', retryAfter);
  return outgoing;
}

class BodyError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
async function jsonBody(request: NextRequest, limit: number) {
  if (!request.body || request.headers.get('content-length') === '0')
    return undefined;
  const isJson =
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ===
    'application/json';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let content = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      // Next.js may provide an empty stream for a bodyless DELETE.
      if (!value.byteLength) continue;
      if (!isJson) {
        await reader.cancel();
        throw new BodyError(415, 'Send an application/json request.');
      }
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new BodyError(413, 'Request body is too large.');
      }
      content += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  return size ? content + decoder.decode() : undefined;
}

async function pdfBody(request: NextRequest) {
  if (request.headers.get('content-type') !== 'application/pdf')
    throw new BodyError(415, 'Choose a PDF file.');
  const length = Number(request.headers.get('content-length'));
  if (!request.body || !Number.isSafeInteger(length) || length < 1)
    throw new BodyError(400, 'A nonempty PDF is required.');
  if (length > 15 * 1024 * 1024)
    throw new BodyError(413, 'Choose a PDF up to 15 MB.');
  const result = new Uint8Array(length);
  const reader = request.body.getReader();
  let offset = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > length) {
        await reader.cancel();
        throw new BodyError(400, 'The PDF length does not match the request.');
      }
      result.set(value, offset);
      offset += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  if (offset !== length)
    throw new BodyError(400, 'The PDF upload is incomplete.');
  return result.buffer;
}

function mediaBody(request: NextRequest) {
  const type = request.headers.get('content-type');
  const length = request.headers.get('content-length');
  if (!type || !isLessonMediaType(type))
    throw new BodyError(415, 'Choose an MP4, WebM, MOV, PDF, or WebVTT file.');
  if (!length || !/^[1-9][0-9]*$/.test(length) || !request.body)
    throw new BodyError(400, 'Upload a nonempty file with a known length.');
  if (Number(length) > lessonMedia[type].max)
    throw new BodyError(413, 'The media exceeds its size limit.');
  return { type, length, stream: request.body };
}

async function refreshSession(request: NextRequest, origin: string) {
  const access = request.cookies.get(accessCookie)?.value;
  if (access) {
    const current = await backendFetch('me', { access });
    if (current.ok) return reply({ data: { refreshed: true } });
    if (current.status !== 401) return fromBackend(current);
  }
  const refreshToken = request.cookies.get(refreshCookie)?.value;
  if (!refreshToken)
    return cookiesFor(
      failure(401, 'NO_SESSION', 'Sign in to continue.'),
      origin,
    );
  const response = await backendFetch('auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  });
  if (response.ok) {
    const tokens = tokenPair.parse((await response.json()).data);
    return cookiesFor(reply({ data: { refreshed: true } }), origin, tokens);
  }
  const error = await fromBackend(response);
  return response.status === 401 ? cookiesFor(error, origin) : error;
}

async function logout(request: NextRequest, origin: string) {
  const access = request.cookies.get(accessCookie)?.value;
  const refreshToken = request.cookies.get(refreshCookie)?.value;
  try {
    const revoke = (token: string) =>
      backendFetch('auth/logout', { method: 'POST', access: token });
    let result = access ? await revoke(access) : undefined;
    if ((!result || result.status === 401) && refreshToken) {
      const rotated = await backendFetch('auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
      });
      result = rotated.ok
        ? await revoke(tokenPair.parse((await rotated.json()).data).accessToken)
        : rotated;
    }
    if (result && !result.ok && result.status !== 401) {
      return cookiesFor(
        failure(
          503,
          'SIGN_OUT_UNCONFIRMED',
          'Signed out here. The server could not confirm session revocation.',
        ),
        origin,
      );
    }
    return cookiesFor(reply({ data: { revoked: true } }), origin);
  } catch {
    return cookiesFor(
      failure(
        503,
        'SIGN_OUT_UNCONFIRMED',
        'Signed out here. The server could not confirm session revocation.',
      ),
      origin,
    );
  }
}

async function handler(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path: parts } = await context.params;
  if (parts.some((part) => !/^[a-z0-9-]+$/i.test(part)))
    return failure(404, 'NOT_FOUND', 'Route not found.');
  const path = parts.join('/');
  const kind = backendRoute(request.method, path);
  if (!kind) return failure(404, 'NOT_FOUND', 'Route not found.');
  try {
    const origin = siteOrigin(request);
    if (request.method !== 'GET' && request.headers.get('origin') !== origin) {
      return failure(403, 'INVALID_ORIGIN', 'Request origin is not allowed.');
    }
    if (kind === 'thumbnail') {
      const image = await backendFetch(path);
      if (!image.ok) return await fromBackend(image);
      return new NextResponse(image.body, {
        headers: {
          'Content-Type': 'image/webp',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'public, max-age=3600',
        },
      });
    }
    if (kind === 'refresh') return await refreshSession(request, origin);
    if (kind === 'logout') return await logout(request, origin);
    const access = request.cookies.get(accessCookie)?.value;
    const authenticated =
      kind === 'private' || kind === 'upload' || kind === 'media-upload';
    if (authenticated && !access) {
      return request.cookies.has(refreshCookie)
        ? failure(401, 'ACCESS_EXPIRED', 'Refresh the session to continue.')
        : failure(401, 'NO_SESSION', 'Sign in to continue.');
    }
    if (kind === 'media-upload')
      return await fromBackend(
        await backendFetch(path, {
          method: 'POST',
          access,
          media: mediaBody(request),
          query: request.nextUrl.search,
        }),
      );
    if (kind === 'upload')
      return await fromBackend(
        await backendFetch(path, {
          method: 'POST',
          access,
          body: await pdfBody(request),
          query: request.nextUrl.search,
        }),
      );
    // All allowed DELETE routes identify their target entirely in the path.
    if (request.method === 'DELETE') {
      if (
        request.headers.has('transfer-encoding') ||
        Number(request.headers.get('content-length')) > 0 ||
        (request.body &&
          request.headers.has('content-type') &&
          !request.headers.has('content-length'))
      ) {
        return failure(
          415,
          'INVALID_BODY',
          'Send this request without a body.',
        );
      }
      return await fromBackend(
        await backendFetch(path, { method: 'DELETE', access }),
      );
    }
    const limit =
      kind === 'private' &&
      (path.endsWith('/submission') || path.startsWith('instructor/courses'))
        ? 400_000
        : 16_384;
    let body =
      request.method === 'GET' ? undefined : await jsonBody(request, limit);
    if (kind === 'login') {
      let parsed: unknown;
      try {
        parsed = JSON.parse(body ?? 'null');
      } catch {
        return failure(400, 'INVALID_JSON', 'Request body is not valid JSON.');
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        return failure(400, 'INVALID_BODY', 'Provide login details.');
      body = JSON.stringify({ ...parsed, transport: 'token' });
    }
    const response = await backendFetch(path, {
      method: request.method,
      access: kind === 'private' ? access : undefined,
      body,
      query: request.nextUrl.search,
    });
    if (kind !== 'login' || !response.ok) return await fromBackend(response);
    const tokens = tokenPair.parse((await response.json()).data);
    const identity = await backendFetch('me', { access: tokens.accessToken });
    if (!identity.ok) return await fromBackend(identity);
    return cookiesFor(
      reply({ data: await readViewer(identity) }),
      origin,
      tokens,
    );
  } catch (error) {
    if (error instanceof BodyError)
      return failure(error.status, 'INVALID_BODY', error.message);
    return failure(
      503,
      'PLATFORM_UNAVAILABLE',
      'EduBridge is temporarily unavailable. Try again shortly.',
    );
  }
}
export const GET = handler;
export const POST = handler;
export const PATCH = handler;
export const PUT = handler;

export const DELETE = handler;
