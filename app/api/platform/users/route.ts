import { headers } from 'next/headers';
import { BackendApiError } from '@/auth/backend-api';
import {
  requireAuthenticatedUser,
  UnauthenticatedContextRequestError,
} from '@/auth/require-authenticated-user';
import { searchGlobalUsers } from '@/modules/platform-administration/users/global-user-search-service';

/** Every answer depends on this caller's cookies and permissions: no shared cache may keep one. */
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

const SESSION_EXPIRED = 'Your session has expired. Please sign in again.';

/** Same-origin user search for `UserPicker`: the context token stays server-side. */
export async function GET(request: Request): Promise<Response> {
  try {
    await requireAuthenticatedUser(await headers());
    const q = (new URL(request.url).searchParams.get('q') ?? '').trim().slice(0, 100);
    return reply({ items: await searchGlobalUsers(q) });
  } catch (error) {
    if (
      error instanceof UnauthenticatedContextRequestError ||
      (error instanceof BackendApiError && error.status === 401)
    ) {
      return reply({ message: SESSION_EXPIRED }, 401);
    }
    if (error instanceof BackendApiError && error.status === 403) {
      return reply({ message: "You can't search users in this context." }, 403);
    }
    return reply({ message: 'User search is temporarily unavailable.' }, 502);
  }
}
