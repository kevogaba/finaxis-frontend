'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '../posting-failures';
import { ANY_MONEY } from '../receipts/receipt-payer';
import { receiptPath } from '../receipts/receipt-rules';
import { cashAmount } from '../transfers/transfer-form';
import { heldPaymentBody, heldPaymentSchema } from './held-form';
import { heldMoneyApi } from './held-rules';

const CHANGED_SINCE =
  'What the member owes changed since this page opened, so nothing was paid. Reload the page and look at the split again.';

const EXPLAINED: readonly Explained[] = [
  ['payments.held_money_not_applied', CHANGED_SINCE],
  ['payments.split_obligation_unknown', CHANGED_SINCE],
  ['payments.split_obligation_exceeded', CHANGED_SINCE],
  ['payments.receipt_part_declined', CHANGED_SINCE],
  [
    'payments.held_money_insufficient',
    'Less is held for the member now than when this page opened, so nothing was paid. Reload the page.',
  ],
  [
    'idempotency_key_reused',
    'Your first try was recorded, without what you changed since. Look at the member’s receipts before you try again.',
  ],
  ...ANY_MONEY,
];

const input = z
  .object({
    idempotencyKey: z.uuid(),
    memberId: uuidSchema,
    branchId: uuidSchema,
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
    held: z.string(),
    values: z.string(),
  })
  .refine(({ currencyCode, held }) => cashAmount(currencyCode).safeParse(held).success)
  .transform((given, context) => ({
    ...given,
    values: formValues(heldPaymentSchema(given.currencyCode, given.held))(given, context),
  }));

const madeSchema = z.object({ receipt: z.object({ id: uuidSchema }) });

/** Pays what a member owes with money held for them, and opens its receipt. */
export async function applyHeldMoney(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(input, formData, async (given) => {
        const { memberId, branchId, values, idempotencyKey } = given;
        const { receipt } = madeSchema.parse(
          await apiPost(
            `${heldMoneyApi(memberId)}/applications`,
            heldPaymentBody(branchId, values, idempotencyKey),
            idempotencyKey,
          ),
        );
        redirect(receiptPath(receipt.id));
      }),
      EXPLAINED,
    ),
    'the money',
  );
}
