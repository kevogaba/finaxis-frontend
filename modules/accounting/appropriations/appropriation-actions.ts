'use server';

import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { toWireDate } from '@/lib/accounting/wire-date';
import { namedFailure } from '../opening-balances/opening-failures';
import { APPROPRIATION_TEXT_MAX } from './appropriation-contract';
import { REASON_MIN, REASON_TOO_LONG, TRANSITION_FAILURES } from './appropriation-failures';
import type { AppropriationTransition } from './appropriation-rules';
import { APPROPRIATIONS, readAppropriation } from './appropriation-service';

const failed = (): ActionResult => ({
  ok: false,
  formError: 'Something went wrong. Try again in a moment.',
  fieldErrors: {},
  code: null,
  requestId: null,
});

/** A redirect or notFound keeps propagating; anything else becomes a safe failure. */
async function settle(run: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await run();
  } catch (error) {
    unstable_rethrow(error);
    return failed();
  }
}

/** The verb that reaches the URL is re-derived from fixed literals, never passed through. */
function appropriationVerb(action: string): AppropriationTransition | null {
  switch (action) {
    case 'submit':
      return 'submit';
    case 'cancel':
      return 'cancel';
    case 'approve':
      return 'approve';
    case 'reject':
      return 'reject';
    case 'reverse':
      return 'reverse';
    default:
      return null;
  }
}

/** The status a content-judging act expects; the platform takes no row version on either. */
const JUDGED_FROM: Partial<Record<AppropriationTransition, string>> = {
  submit: 'DRAFT',
  approve: 'PENDING_APPROVAL',
};

const reasonText = z.string({ error: REASON_MIN }).trim();
const reasonRequired = reasonText.min(3, REASON_MIN).max(APPROPRIATION_TEXT_MAX, REASON_TOO_LONG);
const reasonOptional = reasonText.max(APPROPRIATION_TEXT_MAX, REASON_TOO_LONG).optional();

const transitionInput = (verb: AppropriationTransition) =>
  z.object({
    idempotencyKey: z.uuid(),
    appropriationId: uuidSchema,
    rowVersion: z.coerce.number().int().min(0),
    reason: verb === 'reject' || verb === 'reverse' ? reasonRequired : reasonOptional,
    postingDate: z.union([z.literal(''), z.iso.date('Enter a valid date.')]).optional(),
  });

/** What each act sends: submit has no body, and only a reversal takes a date. */
function bodyOf(
  verb: AppropriationTransition,
  input: { reason?: string; postingDate?: string },
): Record<string, string> {
  if (verb === 'submit') return {};
  return {
    ...(input.reason ? { reason: input.reason } : {}),
    ...(verb === 'reverse' && input.postingDate
      ? { posting_date: toWireDate(input.postingDate) }
      : {}),
  };
}

/**
 * Submit, cancel, approve, reject or reverse. Submit and approve judge the content, and the platform
 * can't tell whether it is the content the page showed, so it is read again first and a newer
 * version is refused as stale. That is only judged while it still waits for the act: once it has
 * moved on, the platform answers, so a retry replays its first success.
 */
export async function appropriationTransitionAction(
  id: string,
  action: AppropriationTransition,
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const verb = appropriationVerb(action);
  if (verb === null) return failed();
  formData.set('appropriationId', id);
  return settle(async () => {
    const result = await runServerAction(transitionInput(verb), formData, async (input) => {
      const expected = JUDGED_FROM[verb];
      if (expected !== undefined) {
        const now = await readAppropriation(input.appropriationId);
        if (now.status === expected && now.rowVersion !== input.rowVersion) {
          throw new BackendApiError(409, { code: 'accounting.appropriation_stale' });
        }
      }
      await apiPost(
        `${APPROPRIATIONS}/${input.appropriationId}/${verb}`,
        bodyOf(verb, input),
        input.idempotencyKey,
      );
    });
    return namedFailure(result, TRANSITION_FAILURES[verb]);
  });
}
