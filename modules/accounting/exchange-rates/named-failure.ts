import { z } from 'zod';
import type { ActionResult } from '@/lib/api/action-result';

/** A named refusal: a sentence for the form, and the reason's own message when it is about that. */
export interface NamedFailure {
  formError: string;
  fieldErrors?: Partial<Record<string, string>>;
}
/** Keyed by the problem code without its `accounting.` prefix. */
export type NamedFailures = Partial<Record<string, NamedFailure>>;

const PREFIX = 'accounting.';

/** Replaces a known code's generic message with its named one; any other result passes through. */
export function namedFailure(result: ActionResult, failures: NamedFailures): ActionResult {
  if (result.ok || result.code === null) return result;
  const code = result.code.startsWith(PREFIX) ? result.code.slice(PREFIX.length) : result.code;
  const named = Object.hasOwn(failures, code) ? failures[code] : undefined;
  if (named === undefined) return result;
  return {
    ...result,
    formError: named.formError,
    fieldErrors: { ...result.fieldErrors, ...named.fieldErrors },
  };
}

const REASON_REQUIRED = 'Give a reason.';
const REASON_TOO_LONG = 'Keep the reason under 500 characters.';

export const rejectionReason = z
  .string({ error: REASON_REQUIRED })
  .trim()
  .min(1, REASON_REQUIRED)
  .refine((value) => Array.from(value).length <= 500, REASON_TOO_LONG);

const onReason = (message: string): NamedFailure => ({
  formError: 'Check the reason and try again.',
  fieldErrors: { reason: message },
});
export const REASON_REQUIRED_FAILURE = onReason(REASON_REQUIRED);
export const REASON_TOO_LONG_FAILURE = onReason(REASON_TOO_LONG);

/** What any rate or tolerance change can meet. */
export const COMMON_FAILURES: NamedFailures = {
  posting_retries_exhausted: {
    formError: "Someone else was changing the same thing. Try again; it's safe to retry.",
  },
  functional_currency_unavailable: {
    formError:
      'Your organisation has no functional currency yet. Ask an administrator to set the base currency.',
  },
  system_actor_refused: { formError: "A system account can't make this change." },
};
