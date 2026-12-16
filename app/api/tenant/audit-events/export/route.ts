import { headers } from 'next/headers';
import { BackendApiError } from '@/auth/backend-api';
import {
  requireAuthenticatedUser,
  UnauthenticatedContextRequestError,
} from '@/auth/require-authenticated-user';
import { apiGetStream } from '@/lib/api/tenant-api';
import { exportQuery } from '@/modules/administration/audit/audit-export';

const NO_STORE = { 'Cache-Control': 'no-store' };

function problem(status: number, code: string | null, requestId: string | null): Response {
  return Response.json({ code, requestId }, { status, headers: NO_STORE });
}

/**
 * Same-origin audit CSV: the platform streams it and this passes it through, so the bearer and
 * context tokens stay server-side. The platform is the authority on `audit.export` + `audit.view`
 * (a named 403, checked before it validates anything), the window and the 10,000-row cap; a
 * refusal is passed on as `{ code, requestId }` with its status, never the backend's `detail`.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    await requireAuthenticatedUser(await headers());
    const query = exportQuery(new URL(request.url).searchParams);
    const upstream = await apiGetStream(`/api/v1/tenant/audit-events/export?${query.toString()}`);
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
