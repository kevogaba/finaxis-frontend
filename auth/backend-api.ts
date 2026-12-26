import 'server-only';
import { auth } from '@/auth/auth';
import { serverEnv } from '@/config/env.server';
import { getE2eAccessToken } from '@/auth/e2e-test-mode';
import {
  parseRowProblems,
  ROW_PROBLEM_REFUSALS,
  type RowProblems,
} from '@/lib/accounting/row-problems';

const CONTEXT_HEADER = 'X-Active-Organisation-Context';
const UNAUTHENTICATED_STATUS = 401;
const UPSTREAM_FAILURE_STATUS = 502;

export interface SafeBackendProblem {
  status: number;
  title: string;
}

export class BackendApiError extends Error {
  readonly problem: SafeBackendProblem;
  readonly code: string | null;
  readonly requestId: string | null;
  /** The rows an opening-balance refusal names, as numbers and known codes; never its text. */
  readonly rowProblems: RowProblems | null;
  /** The part of the request the first violation names, as `identifiers[2]`; never its text. */
  readonly field: string | null;

  constructor(
    readonly status: number,
    details: {
      code?: string | null;
      requestId?: string | null;
      rowProblems?: RowProblems | null;
      field?: string | null;
    } = {},
  ) {
    super(`Platform API request failed with status ${status}.`);
    this.name = 'BackendApiError';
    this.problem = { status, title: 'Platform API request failed.' };
    this.code = details.code ?? null;
    this.requestId = details.requestId ?? null;
    this.rowProblems = details.rowProblems ?? null;
    this.field = details.field ?? null;
  }
}

function toBackendApiError(status: number): BackendApiError {
  return new BackendApiError(status);
}

/** A name or a path in a request, with no space in it: not a sentence, and no person's name. */
const FIELD_NAME = /^[A-Za-z_][\w.|[\]]{0,99}$/;

function refusedField(body: object): string | null {
  if (!('violations' in body) || !Array.isArray(body.violations)) return null;
  const first: unknown = body.violations[0];
  if (typeof first !== 'object' || first === null || !('field' in first)) return null;
  return typeof first.field === 'string' && FIELD_NAME.test(first.field) ? first.field : null;
}

/** Reads only the safe, stable fields of a problem+json body; anything else is ignored. */
async function problemDetails(response: Response): Promise<{
  code: string | null;
  requestId: string | null;
  rowProblems?: RowProblems | null;
  field?: string | null;
}> {
  // Falls back to the response header whenever the body itself doesn't carry a request id —
  // a non-object body, an object body missing `request_id`, or one that fails to parse at all.
  const headerRequestId = response.headers.get('x-request-id');
  try {
    const body = (await response.json()) as unknown;
    if (typeof body !== 'object' || body === null) {
      return { code: null, requestId: headerRequestId };
    }
    // Platform #465 fixed problem codes to lower snake case. Reading them lower-cased keeps a
    // platform still on the old upper-case idempotency codes mapping the same during a rollout.
    const code = 'code' in body && typeof body.code === 'string' ? body.code.toLowerCase() : null;
    const requestId =
      'request_id' in body && typeof body.request_id === 'string'
        ? body.request_id
        : headerRequestId;
    // The one read of a `detail`: strictly parsed rows of two refusals, and nothing otherwise.
    const rowProblems =
      code !== null && ROW_PROBLEM_REFUSALS.includes(code) && 'detail' in body
        ? parseRowProblems(body.detail)
        : null;
    return { code, requestId, rowProblems, field: refusedField(body) };
  } catch {
    return { code: null, requestId: headerRequestId };
  }
}

function backendUrl(path: string): string {
  return `${serverEnv.FINAXIS_API_URL.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
}

export async function getKeycloakAccessToken(headers: Headers): Promise<string> {
  const e2eAccessToken = getE2eAccessToken(headers);
  if (e2eAccessToken) {
    return e2eAccessToken;
  }

  try {
    const authHeaders = new Headers(headers);
    if (!authHeaders.has('origin')) {
      authHeaders.set('origin', serverEnv.BETTER_AUTH_URL);
    }

    // `useAccountCookie` reads the signed account cookie Better Auth already sets on
    // sign-in (`account.storeAccountCookie: true` in auth/auth.ts) — replaces the old
    // `providerId`-keyed lookup, since accounts are no longer looked up by provider id.
    const token = await auth.api.getAccessToken({
      headers: authHeaders,
      body: { useAccountCookie: true },
    });

    if (typeof token.accessToken !== 'string' || token.accessToken.length === 0) {
      throw toBackendApiError(UNAUTHENTICATED_STATUS);
    }

    return token.accessToken;
  } catch (error) {
    if (error instanceof BackendApiError) {
      throw error;
    }

    throw toBackendApiError(UNAUTHENTICATED_STATUS);
  }
}

async function request<T>(
  path: string,
  headers: Headers,
  init: RequestInit,
  contextToken?: string,
): Promise<T> {
  const accessToken = await getKeycloakAccessToken(headers);
  const backendHeaders = new Headers(init.headers);
  backendHeaders.set('Authorization', `Bearer ${accessToken}`);
  if (contextToken) {
    backendHeaders.set(CONTEXT_HEADER, contextToken);
  }

  let response: Response;
  try {
    response = await fetch(backendUrl(path), {
      ...init,
      cache: 'no-store',
      headers: backendHeaders,
    });
  } catch {
    throw toBackendApiError(UPSTREAM_FAILURE_STATUS);
  }
  if (!response.ok) {
    throw new BackendApiError(response.status, await problemDetails(response));
  }

  if (response.status === 204) {
    // No body to parse, and none of our routes rely on a 204's (nonexistent) payload.
    return undefined as T;
  }

  if (response.status === 202) {
    // Accepted: the work comes later, and a route may answer with no body at all (failed jobs).
    const accepted = await response.text().catch(() => {
      throw toBackendApiError(UPSTREAM_FAILURE_STATUS);
    });
    if (accepted === '') return undefined as T;
    try {
      return JSON.parse(accepted) as T;
    } catch {
      throw toBackendApiError(UPSTREAM_FAILURE_STATUS);
    }
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw toBackendApiError(UPSTREAM_FAILURE_STATUS);
  }
}

function jsonBodyInit(
  method: string,
  body: Record<string, unknown> | undefined,
  idempotencyKey: string,
): RequestInit {
  const headers: Record<string, string> = { 'Idempotency-Key': idempotencyKey };
  if (body === undefined) {
    return { method, headers };
  }
  headers['Content-Type'] = 'application/json';
  return { method, headers, body: JSON.stringify(body) };
}

/**
 * A successful response handed back unparsed, for a file the platform streams (the audit CSV). It
 * shares `request`'s token and context headers and its failure mapping: a non-2xx answer is a
 * `BackendApiError` carrying only the safe `code` and request id, never the body.
 */
export async function backendStream(
  path: string,
  headers: Headers,
  contextToken?: string,
): Promise<Response> {
  const accessToken = await getKeycloakAccessToken(headers);
  const backendHeaders = new Headers({ Authorization: `Bearer ${accessToken}` });
  if (contextToken) {
    backendHeaders.set(CONTEXT_HEADER, contextToken);
  }
  let response: Response;
  try {
    response = await fetch(backendUrl(path), {
      method: 'GET',
      cache: 'no-store',
      headers: backendHeaders,
    });
  } catch {
    throw toBackendApiError(UPSTREAM_FAILURE_STATUS);
  }
  if (!response.ok) {
    throw new BackendApiError(response.status, await problemDetails(response));
  }
  return response;
}

export const backendApi = {
  get<T>(path: string, headers: Headers, contextToken?: string): Promise<T> {
    return request<T>(path, headers, { method: 'GET' }, contextToken);
  },

  /**
   * A GET that always reaches the platform. `no-store` stops caching between requests, but Next
   * still answers an identical GET in the same render from memory; passing a signal opts out.
   */
  getFresh<T>(path: string, headers: Headers, contextToken?: string): Promise<T> {
    const { signal } = new AbortController();
    return request<T>(path, headers, { method: 'GET', signal }, contextToken);
  },

  /** A read whose criteria travel in the body (the platform's `@BodyCarriedRead`), so that no name
   * or number is ever in a URL. It changes nothing, so it carries no idempotency key. */
  postRead<T>(
    path: string,
    body: Record<string, unknown>,
    headers: Headers,
    contextToken?: string,
  ): Promise<T> {
    return request<T>(
      path,
      headers,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      contextToken,
    );
  },

  post<T>(
    path: string,
    body: Record<string, unknown>,
    headers: Headers,
    contextToken?: string,
    // Server Actions pass the key the form minted when it opened (spec §6.4) so a retry replays.
    idempotencyKey: string = crypto.randomUUID(),
  ): Promise<T> {
    return request<T>(path, headers, jsonBodyInit('POST', body, idempotencyKey), contextToken);
  },

  /** One file as the whole body (a member's document), never a multipart form. */
  postFile<T>(
    path: string,
    file: File,
    headers: Headers,
    contextToken: string,
    idempotencyKey: string,
  ): Promise<T> {
    return request<T>(
      path,
      headers,
      {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey, 'Content-Type': file.type },
        body: file,
      },
      contextToken,
    );
  },

  put<T>(
    path: string,
    body: Record<string, unknown>,
    headers: Headers,
    contextToken?: string,
    idempotencyKey: string = crypto.randomUUID(),
  ): Promise<T> {
    return request<T>(path, headers, jsonBodyInit('PUT', body, idempotencyKey), contextToken);
  },

  patch<T>(
    path: string,
    body: Record<string, unknown>,
    headers: Headers,
    contextToken?: string,
    idempotencyKey: string = crypto.randomUUID(),
  ): Promise<T> {
    return request<T>(path, headers, jsonBodyInit('PATCH', body, idempotencyKey), contextToken);
  },

  delete<T>(
    path: string,
    headers: Headers,
    contextToken?: string,
    idempotencyKey: string = crypto.randomUUID(),
    body?: Record<string, unknown>,
  ): Promise<T> {
    return request<T>(path, headers, jsonBodyInit('DELETE', body, idempotencyKey), contextToken);
  },
};
