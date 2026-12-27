'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiSearch } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { memberPageSchema } from '@/modules/members/register/member-contract';
import { explainPosting } from '../posting-failures';
import { cashAmount } from '../transfers/transfer-form';
import { receiptPath, takeCashPath } from './receipt-rules';
import { startCashSchema, takeCashBody, takeCashSchema } from './take-cash-form';

const currencyCode = z.string().regex(/^[A-Z]{3}$/);

const startInput = z
  .object({
    idempotencyKey: z.uuid(),
    currencyCode,
    memberId: z.union([z.literal(''), uuidSchema]),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(startCashSchema(input.currencyCode, input.memberId === ''))(input, context),
  }));

/** Goes on to what the payment would pay. The number goes in the search's body, and only the
 * member's id in the address (ADR 0062 P11). Nothing is recorded yet. */
export async function startCash(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const search = { unknown: false };
  const result = await runServerAction(startInput, formData, async ({ memberId, values }) => {
    if (memberId !== '') redirect(takeCashPath(memberId, values.amount));
    const found = await apiSearch(
      '/api/v1/members/search',
      { member_number: values.memberNumber, page: 0, size: 2 },
      memberPageSchema,
    );
    const [member] = found.items;
    if (member) redirect(takeCashPath(member.id, values.amount));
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

const NOTHING_TAKEN = 'Nothing was recorded.';
const CHANGED_SINCE =
  'What the member owes changed since this page opened, so nothing was recorded. Reload the page and look at the split again.';

const EXPLAINED: readonly Explained[] = [
  [
    'payments.receipt_reference_conflict',
    `You used this deposit slip number at your till today already. ${NOTHING_TAKEN}`,
    { slipNumber: 'Used at your till today already.' },
  ],
  [
    'payments.receipt_reference_invalid',
    'Check the deposit slip number.',
    { slipNumber: 'Use letters, numbers and simple signs, at most 100.' },
  ],
  [
    'payments.receipt_payer_reference_invalid',
    'Check who paid.',
    { payer: 'Keep this to 200 plain characters.' },
  ],
  [
    'payments.receipt_member_left',
    `This member has left the institution, so no money is taken for them. ${NOTHING_TAKEN}`,
  ],
  [
    'payments.receipt_part_declined',
    `One of these no longer takes this money. ${NOTHING_TAKEN} Reload the page and look at the split again.`,
  ],
  ['payments.split_total_mismatch', CHANGED_SINCE],
  ['payments.split_obligation_unknown', CHANGED_SINCE],
  ['payments.split_obligation_exceeded', CHANGED_SINCE],
  ['payments.split_duplicate', CHANGED_SINCE],
  [
    'payments.till_limit_exceeded',
    `Your till holds more than it may. Send cash to the vault before you take more. ${NOTHING_TAKEN}`,
  ],
  [
    'payments.till_session_not_open',
    `Your till is no longer open today. ${NOTHING_TAKEN} Go back to My till.`,
  ],
  [
    'payments.till_session_not_teller',
    `Only the person who holds this till takes cash with it. ${NOTHING_TAKEN}`,
  ],
  [
    'payments.till_not_for_members',
    `This is a vault. Members pay at a teller’s till. ${NOTHING_TAKEN}`,
  ],
  [
    'payments.authority_limit_exceeded',
    `This is more than you may take on your own. ${NOTHING_TAKEN} Ask a colleague with a higher limit to take it.`,
  ],
  [
    'payments.clearing_not_designated',
    `The institution hasn’t chosen the account money passes through when it is received. ${NOTHING_TAKEN} Ask whoever keeps the accounts to set it.`,
  ],
  [
    'idempotency_key_reused',
    'Your first try was recorded, without what you changed since. Look for it under My till before you take the money again.',
  ],
];

const takeInput = z
  .object({
    idempotencyKey: z.uuid(),
    sessionId: uuidSchema,
    memberId: uuidSchema,
    currencyCode,
    amount: z.string(),
    values: z.string(),
  })
  .transform((input, context) => {
    const amount = cashAmount(input.currencyCode).safeParse(input.amount);
    if (!amount.success) {
      context.addIssue({ code: 'custom', path: ['amount'], message: 'Enter the amount again.' });
      return z.NEVER;
    }
    return {
      ...input,
      amount: amount.data,
      values: formValues(takeCashSchema(input.currencyCode, amount.data))(input, context),
    };
  });

/** Takes the cash into the caller's own till, and opens its receipt. */
export async function takeCash(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(takeInput, formData, async (input) => {
        const { receipt } = z
          .object({ receipt: z.object({ id: uuidSchema }) })
          .parse(
            await apiPost(
              `/api/v1/till-sessions/${input.sessionId}/receipts`,
              takeCashBody(input.memberId, input.amount, input.values, input.idempotencyKey),
              input.idempotencyKey,
            ),
          );
        redirect(`${receiptPath(receipt.id)}?taken=1`);
      }),
      EXPLAINED,
    ),
    'the cash',
  );
}
