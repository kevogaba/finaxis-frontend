'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '@/modules/payments/posting-failures';
import { accountPath } from '../accounts/deposit-account-rules';
import { FAMILIES, familyInfo } from '../families';
import { PRODUCT_RULES } from '../withdrawals/withdrawal-rules';
import { REQUEST_KINDS } from './deposit-request-contract';
import { legalHoldSchema, requestReason } from './deposit-request-schemas';

const RELOAD = 'Reload the page.';
const EXPLAINED: readonly Explained[] = [
  [
    'deposits.request_not_possible',
    `The account changed, so this can't be done to it any more. ${RELOAD}`,
  ],
  [
    'deposits.request_pending_exists',
    `Another request about this account waits for a decision. ${RELOAD} Only one can wait at a time.`,
  ],
  ['deposits.request_not_pending', `Somebody already decided this request. ${RELOAD}`],
  ['deposits.request_self_decision', 'You asked for this, so someone else must decide it.'],
  ['deposits.request_not_requester', 'Only the person who asked can take this request back.'],
  [
    'deposits.request_details_invalid',
    'Check the number of the court order, then try again.',
    { reference: 'Enter the number, in at most 200 characters.' },
  ],
  [
    'deposits.amount_invalid',
    'Check the amount, then try again.',
    { amount: 'Enter an amount above zero, with no more decimals than the currency allows.' },
  ],
  ['deposits.hold_not_active', `This legal hold was already lifted. ${RELOAD}`],
  [
    'deposits.hold_reference_in_use',
    'The account is already held under this court order. Reject this request, or lift the first hold.',
  ],
  ['deposits.account_closed', 'The account is closed, so nothing can change on it.'],
  [
    'deposits.member_not_eligible',
    'The member must be active, with identity documents that are in date. Put that right on their record first.',
  ],
  [
    'deposits.unclaimed_at_authority',
    'The money already went to the authority for unclaimed money, so the member has to ask there.',
  ],
];

const explain = (result: ActionResult) =>
  explainPosting(explainAll(result, EXPLAINED), 'this', PRODUCT_RULES);

const family = z.enum(FAMILIES);

const askInput = z.object({
  idempotencyKey: z.uuid(),
  family,
  accountId: uuidSchema,
  /** A legal hold states more: `placeLegalHold`. */
  kind: z.enum(REQUEST_KINDS).exclude(['PLACE_HOLD']),
  reason: requestReason,
  /** Only to lift a legal hold. */
  holdId: uuidSchema.optional(),
});

/** Asks for an act on an account. Nothing happens to the account until a second person approves. */
export async function askDepositRequest(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explain(
    await runServerAction(askInput, formData, (input) =>
      apiPost(
        `${familyInfo(input.family).accountsApi}/${input.accountId}/requests`,
        {
          kind: input.kind,
          reason: input.reason,
          ...(input.kind === 'RELEASE_HOLD' && { deposit_hold_id: input.holdId }),
        },
        input.idempotencyKey,
      ),
    ),
  );
}

const holdInput = z
  .object({
    idempotencyKey: z.uuid(),
    family,
    accountId: uuidSchema,
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(legalHoldSchema(input.currencyCode))(input, context),
  }));

/** Asks to keep the amount of a court order in the account. */
export async function placeLegalHold(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explain(
    await runServerAction(holdInput, formData, async ({ values, ...input }) => {
      await apiPost(
        `${familyInfo(input.family).accountsApi}/${input.accountId}/requests`,
        {
          kind: 'PLACE_HOLD',
          reason: values.reason,
          legal_order: { amount: values.amount, reference: values.reference },
        },
        input.idempotencyKey,
      );
      refresh();
      redirect(accountPath(input.family, input.accountId));
    }),
  );
}

const decisionInput = z.object({ idempotencyKey: z.uuid(), family, requestId: uuidSchema });
const rejectionInput = decisionInput.extend({ reason: requestReason });

const decide = async (formData: FormData, act: 'approve' | 'withdraw'): Promise<ActionResult> =>
  explain(
    await runServerAction(decisionInput, formData, (input) =>
      apiPost(
        `${familyInfo(input.family).requestsApi}/${input.requestId}/${act}`,
        {},
        input.idempotencyKey,
      ),
    ),
  );

export async function approveDepositRequest(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return decide(formData, 'approve');
}

export async function rejectDepositRequest(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explain(
    await runServerAction(rejectionInput, formData, (input) =>
      apiPost(
        `${familyInfo(input.family).requestsApi}/${input.requestId}/reject`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
    ),
  );
}

export async function withdrawDepositRequest(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return decide(formData, 'withdraw');
}
