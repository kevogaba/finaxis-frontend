'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { derivedKey } from '@/lib/api/derived-key';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { takenOutPath } from '@/modules/payments/cash-out/cash-out-rules';
import { payoutPath } from '@/modules/payments/payouts/payout-rules';
import { explainPosting } from '@/modules/payments/posting-failures';
import { familyInfo } from '../families';
import { sentTillSavingsSchema } from './till-savings-schemas';
import { WITHDRAWALS_API } from './withdrawal-query';
import { EXPLAINED_REFUSALS, PRODUCT_RULES, withdrawalPath } from './withdrawal-rules';
import { paymentBody, sentPaymentSchema, sentWithdrawalSchema } from './withdrawal-schemas';

const TOO_MUCH = 'The account no longer holds this much that can be taken out.';
const EXPLAINED: readonly Explained[] = [
  ...EXPLAINED_REFUSALS,
  ['deposits.balance_insufficient', TOO_MUCH, { amount: TOO_MUCH }],
  [
    'deposits.amount_invalid',
    'Enter an amount above zero, with no more decimals than the currency allows.',
    { amount: 'Check the amount.' },
  ],
  [
    'deposits.withdrawal_notice_required',
    'The by-laws now ask for notice of an amount this large. Reload the page to give it.',
  ],
  [
    'deposits.withdrawal_notice_not_needed',
    'The by-laws no longer ask for notice of this amount. Reload the page to take it out.',
  ],
  [
    'deposits.withdrawal_notice_running',
    'The days of notice are not over yet, so nothing was taken out.',
  ],
  [
    'deposits.withdrawal_not_waiting',
    'This notice was already paid or taken back. Reload the page.',
  ],
  [
    'deposits.signatories_insufficient',
    'Not enough of the people who may sign were named.',
    { signedBy: 'Tick everybody who signed. One of them may no longer be allowed to.' },
  ],
  [
    'deposits.business_date_missing',
    'The institution has no business date yet. Ask your administrator to open it.',
  ],
];
/** The platform said no, rather than failing to answer: asking again would hear the same. */
const isRefusal = (status: number) =>
  status >= 400 && status < 500 && status !== 401 && status !== 429;

const explain = (result: ActionResult) =>
  explainPosting(explainAll(result, EXPLAINED), 'this withdrawal', PRODUCT_RULES);

const written = z.object({ id: uuidSchema });
const paid = z.object({ payout_id: uuidSchema });

const takeOutInput = z
  .object({
    idempotencyKey: z.uuid(),
    accountId: uuidSchema,
    /** What the form said it would do with this amount. */
    act: z.enum(['withdrawals', 'withdrawal-notices']),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(sentWithdrawalSchema)(input, context),
  }));

/** Takes money out of a savings account, or records that the member announced it. */
export async function takeMoneyOut(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explain(
    await runServerAction(
      takeOutInput,
      formData,
      async ({ accountId, act, values, idempotencyKey }) => {
        const amount = { amount: values.amount };
        const withdrawal = written.parse(
          await apiPost(
            `${familyInfo('savings').accountsApi}/${accountId}/${act}`,
            act === 'withdrawals' ? { ...amount, ...paymentBody(values) } : amount,
            idempotencyKey,
          ),
        );
        redirect(withdrawalPath(withdrawal.id));
      },
    ),
  );
}

const PAYMENT_UNSURE =
  'The money left the account, but we couldn’t confirm the payment, so don’t give the cash yet. Try again: nothing is taken or paid twice.';

const tillInput = z
  .object({ idempotencyKey: z.uuid(), sessionId: uuidSchema, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(sentTillSavingsSchema)(input, context),
  }));

/**
 * Takes savings out and pays them from the caller's own till: two writes of the platform, each with its
 * own key, so a second try repeats neither. A payment the platform refuses, such as one above the
 * teller's limit, leaves the money waiting at the till, and its page says what to do.
 */
export async function takeOutAtTill(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const step = { paying: false };
  const result = await runServerAction(
    tillInput,
    formData,
    async ({ sessionId, values, idempotencyKey }) => {
      const { payout_id: payoutId } = paid.parse(
        await apiPost(
          `${familyInfo('savings').accountsApi}/${values.accountId}/withdrawals`,
          { amount: values.amount, channel: 'CASH', signed_by: values.signedBy },
          idempotencyKey,
        ),
      );
      step.paying = true;
      try {
        await apiPost(
          `/api/v1/till-sessions/${sessionId}/payouts`,
          { payout_id: payoutId },
          derivedKey(idempotencyKey, payoutId),
        );
      } catch (error) {
        if (!(error instanceof BackendApiError) || !isRefusal(error.status)) throw error;
        const above = error.code === 'payments.authority_limit_exceeded';
        redirect(takenOutPath(payoutId, above));
      }
      redirect(`${payoutPath(payoutId)}?paid=1`);
    },
  );
  if (step.paying && !result.ok) return { ...result, formError: PAYMENT_UNSURE };
  return explain(result);
}

const payInput = z
  .object({ idempotencyKey: z.uuid(), withdrawalId: uuidSchema, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(sentPaymentSchema)(input, context),
  }));

/** Pays an announced withdrawal whose days of notice are over. */
export async function payNotice(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explain(
    await runServerAction(payInput, formData, async ({ withdrawalId, values, idempotencyKey }) => {
      await apiPost(`${WITHDRAWALS_API}/${withdrawalId}/pay`, paymentBody(values), idempotencyKey);
      refresh();
      redirect(withdrawalPath(withdrawalId));
    }),
  );
}

const cancelInput = z.object({ idempotencyKey: z.uuid(), withdrawalId: uuidSchema });

/** Takes an announced withdrawal back for the member. */
export async function cancelNotice(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explain(
    await runServerAction(cancelInput, formData, ({ withdrawalId, idempotencyKey }) =>
      apiPost(`${WITHDRAWALS_API}/${withdrawalId}/cancel`, {}, idempotencyKey),
    ),
  );
}
