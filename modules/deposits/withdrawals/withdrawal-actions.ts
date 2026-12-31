'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '@/modules/payments/posting-failures';
import { familyInfo } from '../families';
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
const explain = (result: ActionResult) =>
  explainPosting(explainAll(result, EXPLAINED), 'this withdrawal', PRODUCT_RULES);

const written = z.object({ id: uuidSchema });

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
