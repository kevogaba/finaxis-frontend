import type { ActionResult } from '@/lib/api/action-result';

/** What a form shows when the call itself was lost, so nobody knows whether it landed. */
export function unconfirmed(): Extract<ActionResult, { ok: false }> {
  return {
    ok: false,
    formError:
      "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.",
    fieldErrors: {},
    code: 'network_error',
    requestId: null,
  };
}
