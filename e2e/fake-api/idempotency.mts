import type { ServerResponse } from 'node:http';
import { UUID, problem, sendJson, sendNoContent } from './http.mts';
import type { RouteContext } from './router.mts';

function respond(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string>,
): void {
  if (status === 204) {
    sendNoContent(res, headers);
    return;
  }
  sendJson(res, status, body, headers);
}

/**
 * Mirrors the backend's Idempotency-Key handling (contract §A): a success replays for the same key;
 * the same key with a different method, path, or body → 409 IDEMPOTENCY_KEY_REUSED; a failure
 * (`produce` throws) stores nothing, so retrying with the same key is safe. `produce` returns the
 * status it answers with, which a replay repeats (a reversal answers 201, or 200 when it replays).
 */
export function sendIdempotentWith(
  context: RouteContext,
  body: unknown,
  produce: () => { status: number; body: unknown },
): void {
  const header = context.req.headers['idempotency-key'];
  const key = Array.isArray(header) ? header[0] : header;
  if (key === undefined) {
    const response = produce();
    respond(context.res, response.status, response.body, {});
    return;
  }
  if (!UUID.test(key)) {
    throw problem(400, 'INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key must be a UUID.');
  }
  const fingerprint = `${context.req.method ?? ''} ${context.path} ${JSON.stringify(body)}`;
  const stored = context.state.idempotency.get(key);
  if (stored) {
    if (stored.fingerprint !== fingerprint) {
      throw problem(
        409,
        'IDEMPOTENCY_KEY_REUSED',
        'The idempotency key was used for a different request.',
      );
    }
    respond(context.res, stored.status, stored.body, {
      'Idempotency-Key': key,
      'Idempotency-Replayed': 'true',
    });
    return;
  }
  const response = produce();
  context.state.idempotency.set(key, {
    fingerprint,
    status: response.status,
    body: response.body,
  });
  respond(context.res, response.status, response.body, { 'Idempotency-Key': key });
}

/** `sendIdempotentWith` for a route that answers one fixed status (200 unless `status` says). */
export function sendIdempotent(
  context: RouteContext,
  body: unknown,
  produce: () => unknown,
  status = 200,
): void {
  sendIdempotentWith(context, body, () => ({ status, body: produce() }));
}
