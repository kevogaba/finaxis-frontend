import { headers } from 'next/headers';
import { BackendApiError } from '@/auth/backend-api';
import {
  requireAuthenticatedUser,
  UnauthenticatedContextRequestError,
} from '@/auth/require-authenticated-user';
import { searchText } from '@/modules/administration/search/search-rules';
import { searchTenant } from '@/modules/administration/search/search-service';

/** Every answer depends on this caller's cookies and permissions: no shared cache may keep one. */
const NO_STORE = { 'Cache-Control': 'private, no-store' };

function problem(status: number, code: string | null, requestId: string | null): Response {
  return Response.json({ code, requestId }, { status, headers: NO_STORE });
}

/**
 * Same-origin institution search for the header box: the context token stays server-side. The
 * platform decides which of the four groups the caller may see (a group they can't view has no
 * key); a failure is passed on as `{ code, requestId }` with its status, never the backend's
 * `detail`.
 */
export async function GET(request: Request): Promise<Response> {
  const q = searchText(new URL(request.url).searchParams.get('q') ?? '');
  if (q === null) return problem(400, 'invalid_parameter', null);
  try {
    await requireAuthenticatedUser(await headers());
    return Response.json(await searchTenant(q), { headers: NO_STORE });
  } catch (error) {
    if (error instanceof UnauthenticatedContextRequestError) return problem(401, null, null);
    if (error instanceof BackendApiError) {
      return problem(error.status, error.code, error.requestId);
    }
    return problem(502, null, null);
  }
}
