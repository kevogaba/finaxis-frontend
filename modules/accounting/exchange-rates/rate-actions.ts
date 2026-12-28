'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { toWireDate } from '@/lib/accounting/wire-date';
import {
  COMMON_FAILURES,
  namedFailure,
  REASON_REQUIRED_FAILURE,
  REASON_TOO_LONG_FAILURE,
  requiredReason,
  type NamedFailures,
} from './named-failure';
import { proposeRatesSchemaFor, ratesFromForm } from './rate-form-schema';
import { EXCHANGE_RATES } from './rate-query';
import { RATES_PATH } from './rate-rules';

const idempotencyKey = z.uuid();

/** The refusals of a proposal. The platform refuses the whole batch and names the rate at fault. */
const PROPOSAL_FAILURES: NamedFailures = {
  ...COMMON_FAILURES,
  exchange_rate_pending: {
    formError:
      'This rate already has a proposal waiting for approval for the same currency, type and date. Have it approved, rejected or withdrawn first.',
  },
  currency_invalid: {
    formError:
      "This currency can't be used. Check the code is a currency people pay with, not a metal such as XAU.",
  },
  exchange_rate_currency_functional: {
    formError: 'This is your functional currency, so it needs no rate. Choose a foreign currency.',
  },
  exchange_rate_batch_invalid: {
    formError: 'Another rate here has the same currency, type and date. Remove one of them.',
  },
  idempotency_key_reused: {
    formError:
      'This form was already sent with different rates. Check the rates waiting for approval, then reload the page to propose more.',
  },
  forbidden: { formError: "You don't have permission to propose exchange rates." },
};

/** Moves a refusal about one rate (`rates[2]`) to that rate's own row. */
function onItsRow(result: ActionResult): ActionResult {
  if (result.ok) return result;
  const row = /^rates\[(\d+)\]$/.exec(result.field ?? '')?.[1];
  if (row === undefined) return result;
  return {
    ...result,
    formError: `None were proposed. Check rate ${Number(row) + 1}.`,
    fieldErrors: { ...result.fieldErrors, [`rates.${row}.currencyCode`]: result.formError },
  };
}

const proposeInput = z.preprocess(
  ratesFromForm,
  z.object({ idempotencyKey }).and(proposeRatesSchemaFor(null)),
);

/** Proposes 1 to 100 rates, all or none, then opens the rates waiting for approval. */
export async function proposeRatesAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(proposeInput, formData, async (input) => {
    await apiPost(
      EXCHANGE_RATES,
      {
        rates: input.rates.map((rate) => ({
          currency_code: rate.currencyCode,
          rate_type: rate.rateType,
          rate_date: toWireDate(rate.rateDate),
          rate: rate.rate,
        })),
      },
      input.idempotencyKey,
    );
    // Rethrown by runServerAction. A batch has no record of its own, so its rows are shown together.
    redirect(`${RATES_PATH}?status=PENDING`);
  });
  return onItsRow(namedFailure(result, PROPOSAL_FAILURES));
}

const DECISION_FAILURES: NamedFailures = {
  ...COMMON_FAILURES,
  exchange_rate_not_found: {
    formError: 'This rate no longer exists. Go back to the exchange rates.',
  },
  exchange_rate_not_pending: {
    formError: 'This rate has already been decided. Refresh the page to see it.',
  },
  exchange_rate_not_approved: {
    formError: 'This rate is no longer in force. Refresh the page to see it.',
  },
  exchange_rate_revoker_is_approver: {
    formError: 'You approved this rate, so someone else must revoke it.',
  },
  exchange_rate_self_approval: {
    formError: 'You proposed this rate, so someone else must approve or reject it.',
  },
  exchange_rate_not_the_proposer: {
    formError: 'Only the person who proposed this rate can withdraw it.',
  },
  exchange_rate_reason_required: REASON_REQUIRED_FAILURE,
  exchange_rate_reason_too_long: REASON_TOO_LONG_FAILURE,
};

const decisionInput = z.object({ idempotencyKey, rateId: uuidSchema });

/** Approves a pending rate; the platform supersedes the approved one it corrects. */
export async function approveRateAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(decisionInput, formData, (input) =>
    apiPost(`${EXCHANGE_RATES}/${input.rateId}/approve`, {}, input.idempotencyKey),
  );
  return namedFailure(result, DECISION_FAILURES);
}

export async function rejectRateAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(
    decisionInput.extend({ reason: requiredReason }),
    formData,
    (input) =>
      apiPost(
        `${EXCHANGE_RATES}/${input.rateId}/reject`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
  );
  return namedFailure(result, DECISION_FAILURES);
}

/** Takes the rate in force out of use, with nothing in its place. */
export async function revokeRateAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(
    decisionInput.extend({ reason: requiredReason }),
    formData,
    (input) =>
      apiPost(
        `${EXCHANGE_RATES}/${input.rateId}/revoke`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
  );
  return namedFailure(result, DECISION_FAILURES);
}

const manyInput = z.object({
  idempotencyKey,
  rateIds: z
    .string()
    .transform((text, context): unknown => {
      try {
        return JSON.parse(text);
      } catch {
        context.addIssue({ code: 'custom', message: 'Choose the rates again.' });
        return z.NEVER;
      }
    })
    .pipe(z.array(uuidSchema).min(1).max(100)),
});

/** Approves 1 to 100 pending rates, all or none. A refusal about one keeps its `rate_ids[n]`. */
export async function approveRatesAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(manyInput, formData, (input) =>
    apiPost(`${EXCHANGE_RATES}/approve`, { rate_ids: input.rateIds }, input.idempotencyKey),
  );
  return namedFailure(result, DECISION_FAILURES);
}

/** Rejects 1 to 100 pending rates for one reason, as `approveRatesAction` approves them. */
export async function rejectRatesAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(
    manyInput.extend({ reason: requiredReason }),
    formData,
    (input) =>
      apiPost(
        `${EXCHANGE_RATES}/reject`,
        { rate_ids: input.rateIds, reason: input.reason },
        input.idempotencyKey,
      ),
  );
  return namedFailure(result, DECISION_FAILURES);
}

export async function withdrawRateAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(decisionInput, formData, (input) =>
    apiPost(`${EXCHANGE_RATES}/${input.rateId}/withdraw`, {}, input.idempotencyKey),
  );
  return namedFailure(result, DECISION_FAILURES);
}
