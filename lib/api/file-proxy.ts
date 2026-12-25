import 'server-only';
import { headers } from 'next/headers';
import { BackendApiError } from '@/auth/backend-api';
import {
  requireAuthenticatedUser,
  UnauthenticatedContextRequestError,
} from '@/auth/require-authenticated-user';
import { apiGetStream } from '@/lib/api/tenant-api';

const NO_STORE = { 'Cache-Control': 'no-store' };

function problem(status: number, code: string | null, requestId: string | null): Response {
  return Response.json({ code, requestId }, { status, headers: NO_STORE });
}

/**
 * Answers a same-origin download with a platform file, so the bearer and context tokens stay
 * server-side. The platform decides who may export and how much; a refusal is passed on as
 * `{ code, requestId }` with its status, never the backend's `detail`. `path` is built after the
 * session check; `null` means the request's own parameters are unusable (400).
 */
export async function proxyFile(path: () => string | null): Promise<Response> {
  try {
    await requireAuthenticatedUser(await headers());
    const target = path();
    if (target === null) return problem(400, 'invalid_parameter', null);
    const upstream = await apiGetStream(target);
    const responseHeaders = new Headers(NO_STORE);
    for (const name of ['Content-Type', 'Content-Disposition']) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(upstream.body, { status: 200, headers: responseHeaders });
  } catch (error) {
    if (error instanceof UnauthenticatedContextRequestError) return problem(401, null, null);
    if (error instanceof BackendApiError) {
      return problem(error.status, error.code, error.requestId);
    }
    return problem(502, null, null);
  }
}
