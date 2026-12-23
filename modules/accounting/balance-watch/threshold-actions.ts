'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  COMMON_FAILURES,
  namedFailure,
  REASON_REQUIRED_FAILURE,
  REASON_TOO_LONG_FAILURE,
  rejectionReason,
  type NamedFailures,
} from '../exchange-rates/named-failure';
import { thresholdSchema } from './threshold-contract';
import { proposeThresholdSchema } from './threshold-form-schema';
import { BALANCE_WATCH_THRESHOLDS } from './threshold-query';
import { THRESHOLDS_PATH } from './threshold-rules';

const idempotencyKey = z.uuid();

const PROPOSAL_FAILURES: NamedFailures = {
  ...COMMON_FAILURES,
  balance_watch_threshold_pending: {
    formError:
      'A threshold of this kind is already waiting for approval. Have it approved, rejected or withdrawn first.',
  },
  balance_watch_threshold_invalid: {
    formError: 'Check the amount and try again.',
    fieldErrors: { amount: "This amount can't be used." },
  },
  idempotency_key_reused: {
    formError:
      'This form was already sent with different values. Check the thresholds waiting for approval, then reload the page.',
  },
  forbidden: { formError: "You don't have permission to propose thresholds." },
};

/** Proposes a threshold for one kind of watched account, then opens its record. */
export async function proposeThresholdAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(
    proposeThresholdSchema.extend({ idempotencyKey }),
    formData,
    async (input) => {
      const created = thresholdSchema.parse(
        await apiPost(
          BALANCE_WATCH_THRESHOLDS,
          { watch_kind: input.watchKind, threshold_amount: input.amount },
          input.idempotencyKey,
        ),
      );
      // Rethrown by runServerAction (unstable_rethrow).
      redirect(`${THRESHOLDS_PATH}/${created.id}`);
    },
  );
  return namedFailure(result, PROPOSAL_FAILURES);
}

const DECISION_FAILURES: NamedFailures = {
  ...COMMON_FAILURES,
  balance_watch_threshold_not_found: {
    formError: 'This threshold no longer exists. Go back to the thresholds.',
  },
  balance_watch_threshold_not_pending: {
    formError: 'This threshold has already been decided. Refresh the page to see it.',
  },
  balance_watch_threshold_self_approval: {
    formError: 'You proposed this threshold, so someone else must approve or reject it.',
  },
  balance_watch_threshold_not_the_proposer: {
    formError: 'Only the person who proposed this threshold can withdraw it.',
  },
  balance_watch_threshold_reason_required: REASON_REQUIRED_FAILURE,
  balance_watch_threshold_reason_too_long: REASON_TOO_LONG_FAILURE,
};

const decisionInput = z.object({ idempotencyKey, thresholdId: uuidSchema });

async function decide(verb: 'approve' | 'withdraw', formData: FormData): Promise<ActionResult> {
  const result = await runServerAction(decisionInput, formData, (input) =>
    apiPost(`${BALANCE_WATCH_THRESHOLDS}/${input.thresholdId}/${verb}`, {}, input.idempotencyKey),
  );
  return namedFailure(result, DECISION_FAILURES);
}

/** Approves a pending threshold; the platform supersedes the one it replaces. */
export async function approveThresholdAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return decide('approve', formData);
}

export async function withdrawThresholdAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return decide('withdraw', formData);
}

export async function rejectThresholdAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(
    decisionInput.extend({ reason: rejectionReason }),
    formData,
    (input) =>
      apiPost(
        `${BALANCE_WATCH_THRESHOLDS}/${input.thresholdId}/reject`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
  );
  return namedFailure(result, DECISION_FAILURES);
}
