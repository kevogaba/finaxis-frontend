import 'server-only';
import { headers } from 'next/headers';
import type { z } from 'zod';
import { BackendApiError, backendApi, backendStream } from '@/auth/backend-api';
import { readContextToken } from '@/auth/context-cookie';
import { collectPeople, knownPeople } from './people';

async function contextRequest(): Promise<{ requestHeaders: Headers; contextToken: string }> {
  const requestHeaders = await headers();
  const contextToken = await readContextToken(requestHeaders);
  if (!contextToken) {
    throw new BackendApiError(403, { code: 'invalid_active_tenant_context' });
  }
  return { requestHeaders, contextToken };
}

/** Validates a read, and keeps the names it gives for `resolveUserNames`. */
function parsed<S extends z.ZodType>(schema: S, body: unknown): z.output<S> {
  collectPeople(body, knownPeople());
  return schema.parse(body);
}

/**
 * GET a context-scoped backend resource and validate it. A missing context token is treated like a
 * stale context so pages send the user back through context selection (lib/api/load.ts).
 *
 * No separate session check is needed here: `backendApi.get` resolves the Keycloak access token via
 * `getKeycloakAccessToken`, which throws `BackendApiError(401)` when there is no Better Auth session,
 * and `load()` (lib/api/load.ts) redirects that to `/login`.
 */
export async function apiGet<S extends z.ZodType>(path: string, schema: S): Promise<z.output<S>> {
  const { requestHeaders, contextToken } = await contextRequest();
  return parsed(schema, await backendApi.get<unknown>(path, requestHeaders, contextToken));
}

/** `apiGet` for a read that must see changes made since an identical read in the same render. */
export async function apiGetFresh<S extends z.ZodType>(
  path: string,
  schema: S,
): Promise<z.output<S>> {
  const { requestHeaders, contextToken } = await contextRequest();
  return parsed(schema, await backendApi.getFresh<unknown>(path, requestHeaders, contextToken));
}

/**
 * A context-scoped search whose criteria travel in the body, so personal data is never in a URL.
 * It is a read: validated like `apiGet`, and sent without an idempotency key.
 */
export async function apiSearch<S extends z.ZodType>(
  path: string,
  body: Record<string, unknown>,
  schema: S,
): Promise<z.output<S>> {
  const { requestHeaders, contextToken } = await contextRequest();
  return parsed(
    schema,
    await backendApi.postRead<unknown>(path, body, requestHeaders, contextToken),
  );
}

/** GET a context-scoped file the platform streams, unparsed. Failures are `BackendApiError`s. */
export async function apiGetStream(path: string): Promise<Response> {
  const { requestHeaders, contextToken } = await contextRequest();
  return backendStream(path, requestHeaders, contextToken);
}

/** POST a context-scoped mutation with the caller's idempotency key. Callers parse what they use. */
export async function apiPost(
  path: string,
  body: Record<string, unknown>,
  idempotencyKey: string,
): Promise<unknown> {
  const { requestHeaders, contextToken } = await contextRequest();
  return backendApi.post<unknown>(path, body, requestHeaders, contextToken, idempotencyKey);
}

/** POST one file, as the whole body, with the caller's idempotency key. */
export async function apiPostFile(
  path: string,
  file: File,
  idempotencyKey: string,
): Promise<unknown> {
  const { requestHeaders, contextToken } = await contextRequest();
  return backendApi.postFile<unknown>(path, file, requestHeaders, contextToken, idempotencyKey);
}

/** PUT a context-scoped mutation with the caller's idempotency key. */
export async function apiPut(
  path: string,
  body: Record<string, unknown>,
  idempotencyKey: string,
): Promise<unknown> {
  const { requestHeaders, contextToken } = await contextRequest();
  return backendApi.put<unknown>(path, body, requestHeaders, contextToken, idempotencyKey);
}

/** PATCH a context-scoped mutation with the caller's idempotency key. */
export async function apiPatch(
  path: string,
  body: Record<string, unknown>,
  idempotencyKey: string,
): Promise<unknown> {
  const { requestHeaders, contextToken } = await contextRequest();
  return backendApi.patch<unknown>(path, body, requestHeaders, contextToken, idempotencyKey);
}

/** DELETE a context-scoped mutation with the caller's idempotency key and an optional body. */
export async function apiDelete(
  path: string,
  idempotencyKey: string,
  body?: Record<string, unknown>,
): Promise<unknown> {
  const { requestHeaders, contextToken } = await contextRequest();
  return backendApi.delete<unknown>(path, requestHeaders, contextToken, idempotencyKey, body);
}
