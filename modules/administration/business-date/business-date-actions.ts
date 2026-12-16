'use server';

import { z } from 'zod';
import { refresh } from 'next/cache';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { derivedKey } from '@/lib/api/derived-key';
import { apiPost } from '@/lib/api/tenant-api';
import { isoToBusinessDate } from '@/lib/business-date';

const BASE = '/api/v1/tenant/business-date';

const reason = z
  .string()
  .trim()
  .max(500, 'Keep the reason under 500 characters.')
  .optional()
  .transform((value) => {
    if (!value) return null;
    return value;
  });

const transitionInput = z.object({ idempotencyKey: z.uuid(), reason });

const advanceInput = transitionInput.extend({
  newBusinessDate: z.string().transform((value, context) => {
    const date = isoToBusinessDate(value);
    if (!date) {
      context.addIssue({ code: 'custom', message: 'Choose a valid date.' });
      return z.NEVER;
    }
    return date;
  }),
});

// The backend requires a body on every transition; `reason` only when there is one (contract §D).
const reasonBody = (value: string | null) => (value ? { reason: value } : {});

function transition(path: string, formData: FormData): Promise<ActionResult> {
  return runServerAction(transitionInput, formData, (input) =>
    apiPost(`${BASE}${path}`, reasonBody(input.reason), input.idempotencyKey),
  );
}

export async function startCloseOfBusiness(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return transition('/cob/start', formData);
}

export async function completeCloseOfBusiness(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return transition('/cob/complete', formData);
}

export async function reopenBusinessDate(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return transition('/reopen', formData);
}

export async function advanceBusinessDate(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(advanceInput, formData, (input) =>
    apiPost(
      `${BASE}/advance`,
      { new_business_date: input.newBusinessDate, ...reasonBody(input.reason) },
      input.idempotencyKey,
    ),
  );
}

/**
 * "Open next business date" on a CLOSED date: the platform has no such act, so it is the two it
 * has, in order: reopen (the same date returns to OPEN), then advance to the date chosen. The
 * writes' keys derive from the dialog's one key, so a retry replays the reopen that landed and
 * only advances. If the advance fails, the date stays OPEN on the old day, which the Advance
 * button can finish: nothing is left stuck. Needs both permissions (business-date-rules.ts).
 */
export async function openNextBusinessDate(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const progress = { reopened: false };
  const result = await runServerAction(advanceInput, formData, async (input) => {
    await apiPost(
      `${BASE}/reopen`,
      reasonBody(input.reason),
      derivedKey(input.idempotencyKey, 'reopen'),
    );
    progress.reopened = true;
    await apiPost(
      `${BASE}/advance`,
      { new_business_date: input.newBusinessDate, ...reasonBody(input.reason) },
      derivedKey(input.idempotencyKey, 'advance'),
    );
  });
  if (result.ok || !progress.reopened) return result;
  // The reopen is real, so show it now. A retry replays it and resumes with the advance.
  refresh();
  return {
    ...result,
    formError: `The business date was reopened but not advanced. ${result.formError} Retrying is safe.`,
  };
}
