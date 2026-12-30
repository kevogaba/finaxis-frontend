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
import { LAST_DAY, startReceivingSchema } from './receive-form';
import { receiptPath, receivePath, takeCashPath } from './receipt-rules';
import { paymentSchema, receiveBody, startCashSchema, takeCashBody } from './take-cash-form';

const currencyCode = z.string().regex(/^[A-Z]{3}$/);

/** The one member with this number the caller can view. The number goes in the search's body. */
async function findMember(memberNumber: string): Promise<string | null> {
  const { items } = await apiSearch(
    '/api/v1/members/search',
    { member_number: memberNumber, page: 0, size: 2 },
    memberPageSchema,
  );
  return items[0]?.id ?? null;
}

const NO_SUCH_MEMBER: ActionResult = {
  ok: false,
  formError: 'Check the highlighted field and try again.',
  fieldErrors: { memberNumber: 'No member you can view has this number.' },
  code: 'validation_failed',
  requestId: null,
};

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
    const found = await findMember(values.memberNumber);
    if (found !== null) redirect(takeCashPath(found, values.amount));
    search.unknown = true;
  });
  return search.unknown ? NO_SUCH_MEMBER : result;
}

const NOTHING_TAKEN = 'Nothing was recorded.';
const CHANGED_SINCE =
  'What the member owes changed since this page opened, so nothing was recorded. Reload the page and look at the split again.';

/** What stops any payment, wherever it came. */
const EXPLAINED: readonly Explained[] = [
  [
    'payments.receipt_reference_invalid',
    'Check the highlighted reference.',
    { reference: 'Use letters, numbers and simple signs, at most 100.' },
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
    'payments.clearing_not_designated',
    `The institution hasn’t chosen the account money passes through when it is received. ${NOTHING_TAKEN} Ask whoever keeps the accounts to set it.`,
  ],
];

const AT_TILL: readonly Explained[] = [
  [
    'payments.receipt_reference_conflict',
    `You used this deposit slip number at your till today already. ${NOTHING_TAKEN}`,
    { reference: 'Used at your till today already.' },
  ],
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
    'idempotency_key_reused',
    'Your first try was recorded, without what you changed since. Look for it under My till before you take the money again.',
  ],
];

/** The amount and the form of a payment, read again on the server. */
function withPayment<I extends { currencyCode: string; amount: string; values: string }>(
  input: I,
  context: z.RefinementCtx,
  today?: string,
) {
  const amount = cashAmount(input.currencyCode).safeParse(input.amount);
  if (!amount.success) {
    context.addIssue({ code: 'custom', path: ['amount'], message: 'Enter the amount again.' });
    return z.NEVER;
  }
  const schema = paymentSchema(input.currencyCode, amount.data, [], today);
  return { ...input, amount: amount.data, values: formValues(schema)(input, context) };
}

const madeReceiptSchema = z.object({ receipt: z.object({ id: uuidSchema }) });

const takeInput = z
  .object({
    idempotencyKey: z.uuid(),
    sessionId: uuidSchema,
    memberId: uuidSchema,
    currencyCode,
    amount: z.string(),
    values: z.string(),
  })
  .transform((input, context) => withPayment(input, context));

/** Takes the cash into the caller's own till, and opens its receipt. */
export async function takeCash(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(takeInput, formData, async (input) => {
        const { receipt } = madeReceiptSchema.parse(
          await apiPost(
            `/api/v1/till-sessions/${input.sessionId}/receipts`,
            takeCashBody(input.memberId, input.amount, input.values, input.idempotencyKey),
            input.idempotencyKey,
          ),
        );
        redirect(`${receiptPath(receipt.id)}?taken=1`);
      }),
      [...AT_TILL, ...EXPLAINED],
    ),
    'the cash',
  );
}

const startReceivingInput = z
  .object({ idempotencyKey: z.uuid(), currencyCode, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(startReceivingSchema(input.currencyCode))(input, context),
  }));

/** Goes on to the bank's own details and, for a member, to what the money pays. Nothing is recorded
 * yet. */
export async function startReceiving(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const search = { unknown: false };
  const result = await runServerAction(startReceivingInput, formData, async ({ values }) => {
    const { accountId, amount, from } = values;
    if (from === 'unknown') redirect(receivePath(accountId, amount, { from }));
    if (from === 'employer') {
      redirect(receivePath(accountId, amount, { from, id: values.employerId }));
    }
    const id = await findMember(values.memberNumber);
    if (id !== null) redirect(receivePath(accountId, amount, { from, id }));
    search.unknown = true;
  });
  return search.unknown ? NO_SUCH_MEMBER : result;
}

const AT_ACCOUNT: readonly Explained[] = [
  [
    'payments.receipt_reference_conflict',
    `Another payment into this account was recorded with this reference already. ${NOTHING_TAKEN} Look for it under Receipts.`,
    { reference: 'Recorded for this account already.' },
  ],
  [
    'payments.receipt_value_date_invalid',
    'Check the day the money arrived.',
    { arrivedOn: "This can't be after today's business date." },
  ],
  [
    'payments.settlement_account_not_approved',
    `This account is no longer in use. ${NOTHING_TAKEN}`,
  ],
  ['payments.receipt_account_invalid', `Money isn't recorded into this account. ${NOTHING_TAKEN}`],
  [
    'idempotency_key_reused',
    'Your first try was recorded, without what you changed since. Look for it under Receipts before you record it again.',
  ],
];

const receiveInput = z
  .object({
    idempotencyKey: z.uuid(),
    accountId: uuidSchema,
    from: z.enum(['member', 'employer', 'unknown']),
    payerId: z.union([z.literal(''), uuidSchema]),
    currencyCode,
    amount: z.string(),
    values: z.string(),
  })
  .refine(({ from, payerId }) => from === 'unknown' || payerId !== '')
  // The platform knows today's business date; the form already compared with it.
  .transform((input, context) => withPayment(input, context, LAST_DAY));

/** Records money that is already in a bank account or float, once for its reference. */
export async function receiveMoney(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(receiveInput, formData, async (input) => {
        const { accountId, from, payerId } = input;
        const payer = from === 'unknown' ? { from } : { from, id: payerId };
        const { receipt } = madeReceiptSchema.parse(
          await apiPost(
            '/api/v1/receipts',
            receiveBody(accountId, payer, input.amount, input.values),
            input.idempotencyKey,
          ),
        );
        redirect(receiptPath(receipt.id));
      }),
      [...AT_ACCOUNT, ...EXPLAINED],
    ),
    'the money',
  );
}
