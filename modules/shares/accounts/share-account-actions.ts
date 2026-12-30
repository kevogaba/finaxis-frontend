'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiPut, apiSearch } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { PAYOUT_ROUTES } from '@/modules/administration/bylaws/bylaw-contract';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { memberPageSchema } from '@/modules/members/register/member-contract';
import { sharePaymentPath } from './payment-rules';
import { payerSchema, sharePaymentSchema } from './payment-schemas';
import { shareMovementSchema } from './share-account-contract';
import { shareAccountPath } from './share-account-rules';

const RELOAD = 'Reload the page.';

const EXPLAINED: readonly Explained[] = [
  [
    'shares.pay_through_receipt',
    'The institution takes payments through receipts only, so nothing was recorded here. Take the cash at a till, or record the money under Payments, Receipts.',
  ],
  [
    'shares.member_not_eligible',
    'This member is leaving or has left, so they can no longer pay for shares.',
  ],
  [
    'shares.product_not_in_force',
    'These shares have no approved terms in force today, so nobody can pay for them yet.',
  ],
  ['shares.account_closed', `This share account is closed, so nothing can change on it. ${RELOAD}`],
  [
    'shares.amount_invalid',
    'Check the amount and try again.',
    { amount: 'Use no more decimals than the currency allows.' },
  ],
  [
    'shares.ownership_cap_exceeded',
    'The member would hold more of the share capital than the law allows.',
    { amount: 'Enter a smaller amount.' },
  ],
  [
    'shares.contribution_reversed',
    'A payment with this receipt number was reversed, so the number can’t be used again.',
    { receiptNumber: 'Enter another receipt number.' },
  ],
  [
    'accounting.posting_request_conflict',
    'This receipt number was already used for another amount.',
    { receiptNumber: 'Check the receipt number and the amount.' },
  ],
  [
    'accounting.context_mismatch',
    'This account belongs to another branch than the one you have selected. Select its branch and try again.',
  ],
  [
    'accounting.reversal_branch_mismatch',
    "This payment was posted in another branch. Select the account's branch and try again.",
  ],
  ['accounting.posting_retries_exhausted', "The ledger was busy. Try again; it's safe to retry."],
  [
    'accounting.journal_self_reversal',
    'You recorded this payment, so somebody else has to reverse it.',
  ],
  ['shares.movement_already_reversed', `This payment was already reversed. ${RELOAD}`],
  ['shares.movement_not_reversible', 'Only a payment can be reversed.'],
  [
    'shares.reversal_pending_exists',
    'Somebody already asked to reverse this payment. It waits for a second person.',
  ],
  [
    'shares.reversal_exceeds_balance',
    'The account no longer holds the shares this payment bought, so it can’t be reversed.',
  ],
  ['idempotency_key_reused', `Your first try was saved, without what you changed since. ${RELOAD}`],
];

const payerInput = z
  .object({ idempotencyKey: z.uuid(), values: z.string() })
  .transform((input, context) => ({
    idempotencyKey: input.idempotencyKey,
    values: formValues(payerSchema)(input, context),
  }));

/** Finds who is paying. The number goes in the search's body and only the member's id in the address
 * (ADR 0062 P11). */
export async function findSharePayer(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const search = { unknown: false };
  const result = await runServerAction(payerInput, formData, async (input) => {
    const found = await apiSearch(
      '/api/v1/members/search',
      { member_number: input.values.memberNumber, page: 0, size: 2 },
      memberPageSchema,
    );
    const [member] = found.items;
    if (member) redirect(sharePaymentPath(member.id));
    search.unknown = true;
  });
  if (!search.unknown) return result;
  return {
    ok: false,
    formError: 'Check the highlighted field and try again.',
    fieldErrors: { memberNumber: 'No member you can view has this number.' },
    code: 'validation_failed',
    requestId: null,
  };
}

const paymentInput = z
  .object({ idempotencyKey: z.uuid(), memberId: uuidSchema, values: z.string() })
  .transform((input, context) => ({
    idempotencyKey: input.idempotencyKey,
    memberId: input.memberId,
    values: formValues(sharePaymentSchema)(input, context),
  }));

/** Posts at once, and opens the account the payment went to. */
export async function recordSharePayment(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(paymentInput, formData, async ({ idempotencyKey, memberId, values }) => {
      const movement = shareMovementSchema.parse(
        await apiPost(
          '/api/v1/share-contributions',
          {
            member_id: memberId,
            share_product_id: values.productId,
            amount: values.amount,
            receipt_number: values.receiptNumber,
          },
          idempotencyKey,
        ),
      );
      refresh();
      redirect(shareAccountPath(movement.accountId));
    }),
    EXPLAINED,
  );
}

const routeInput = z.object({
  idempotencyKey: z.uuid(),
  accountId: uuidSchema,
  /** Blank follows the by-laws. */
  route: z.union([z.literal('').transform(() => null), z.enum(PAYOUT_ROUTES)]),
});

export async function chooseDividendRoute(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(routeInput, formData, (input) =>
      apiPut(
        `/api/v1/share-accounts/${input.accountId}/dividend-payout-route`,
        { route: input.route },
        input.idempotencyKey,
      ),
    ),
    EXPLAINED,
  );
}

const reversalInput = z.object({
  idempotencyKey: z.uuid(),
  movementId: uuidSchema,
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});
const reversalSchema = z.object({ status: z.string() });

export type ReversalResult = ActionResult & { waits?: boolean };

/** Reverses a payment, or asks a second person to where the institution wants one: `waits` says so. */
export async function reverseSharePayment(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ReversalResult> {
  let waits = false;
  const result = await runServerAction(reversalInput, formData, async (input) => {
    const reversal = reversalSchema.parse(
      await apiPost(
        `/api/v1/share-movements/${input.movementId}/reversals`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
    );
    waits = reversal.status === 'PENDING';
  });
  return result.ok ? { ...result, waits } : explainAll(result, EXPLAINED);
}
