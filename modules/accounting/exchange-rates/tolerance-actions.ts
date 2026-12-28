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
  requiredReason,
  type NamedFailures,
} from './named-failure';
import { toleranceSchema } from './tolerance-contract';
import { proposeToleranceSchemaFor } from './tolerance-form-schema';
import { EXCHANGE_RATE_TOLERANCES } from './tolerance-query';
import { TOLERANCES_PATH } from './tolerance-rules';

const idempotencyKey = z.uuid();

const CHECK_CURRENCY = 'Check the currency and try again.';
const PROPOSAL_FAILURES: NamedFailures = {
  ...COMMON_FAILURES,
  exchange_rate_tolerance_pending: {
    formError:
      'A tolerance for the same currency, or the default, is already waiting for approval. Have it approved, rejected or withdrawn first.',
  },
  exchange_rate_tolerance_invalid: {
    formError: 'Give a band from 0 to 10000 basis points and an age from 0 to 31 days.',
  },
  currency_invalid: {
    formError: CHECK_CURRENCY,
    fieldErrors: { currencyCode: "This currency can't be used. Check the code." },
  },
  exchange_rate_currency_functional: {
    formError: CHECK_CURRENCY,
    fieldErrors: {
      currencyCode: 'This is your functional currency, so it needs no tolerance.',
    },
  },
  idempotency_key_reused: {
    formError:
      'This form was already sent with different values. Check the tolerances waiting for approval, then reload the page.',
  },
  forbidden: { formError: "You don't have permission to propose tolerances." },
};

const proposeInput = z.object({ idempotencyKey }).and(proposeToleranceSchemaFor(null));

/** Proposes a tolerance for one currency or the default, then opens its record. */
export async function proposeToleranceAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(proposeInput, formData, async (input) => {
    const created = toleranceSchema.parse(
      await apiPost(
        EXCHANGE_RATE_TOLERANCES,
        {
          currency_code: input.scope === 'default' ? null : input.currencyCode,
          // Whole numbers on the wire; the form has already bounded them.
          band_bps: Number.parseInt(input.bandBps, 10),
          max_rate_age_days: Number.parseInt(input.maxRateAgeDays, 10),
        },
        input.idempotencyKey,
      ),
    );
    // Rethrown by runServerAction.
    redirect(`${TOLERANCES_PATH}/${created.id}`);
  });
  return namedFailure(result, PROPOSAL_FAILURES);
}

const DECISION_FAILURES: NamedFailures = {
  ...COMMON_FAILURES,
  exchange_rate_tolerance_not_found: {
    formError: 'This tolerance no longer exists. Go back to the tolerances.',
  },
  exchange_rate_tolerance_not_pending: {
    formError: 'This tolerance has already been decided. Refresh the page to see it.',
  },
  exchange_rate_tolerance_not_approved: {
    formError: 'This tolerance is no longer in force. Refresh the page to see it.',
  },
  exchange_rate_tolerance_self_approval: {
    formError: 'You proposed this tolerance, so someone else must approve or reject it.',
  },
  exchange_rate_tolerance_not_the_proposer: {
    formError: 'Only the person who proposed this tolerance can withdraw it.',
  },
  exchange_rate_tolerance_retirer_is_approver: {
    formError:
      'You approved the tolerance in force, so someone else must retire it or approve what replaces it.',
  },
  exchange_rate_tolerance_reason_required: REASON_REQUIRED_FAILURE,
  exchange_rate_tolerance_reason_too_long: REASON_TOO_LONG_FAILURE,
};

const decisionInput = z.object({ idempotencyKey, toleranceId: uuidSchema });

async function decide(verb: 'approve' | 'withdraw', formData: FormData): Promise<ActionResult> {
  const result = await runServerAction(decisionInput, formData, (input) =>
    apiPost(`${EXCHANGE_RATE_TOLERANCES}/${input.toleranceId}/${verb}`, {}, input.idempotencyKey),
  );
  return namedFailure(result, DECISION_FAILURES);
}

/** Approves a pending tolerance; the platform retires the one it replaces. */
export async function approveToleranceAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return decide('approve', formData);
}

export async function withdrawToleranceAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return decide('withdraw', formData);
}

async function decideWithReason(
  verb: 'reject' | 'retire',
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(
    decisionInput.extend({ reason: requiredReason }),
    formData,
    (input) =>
      apiPost(
        `${EXCHANGE_RATE_TOLERANCES}/${input.toleranceId}/${verb}`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
  );
  return namedFailure(result, DECISION_FAILURES);
}

export async function retireToleranceAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return decideWithReason('retire', formData);
}

export async function rejectToleranceAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return decideWithReason('reject', formData);
}
