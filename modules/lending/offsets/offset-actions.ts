'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { offsetPath as depositOffsetPath } from '@/modules/deposits/leaving/leaving-rules';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '@/modules/payments/posting-failures';
import { offsetPath as shareOffsetPath } from '@/modules/shares/requests/request-rules';
import { offsetsApi } from './offset-rules';
import { offsetBody, offsetFormSchema, payingOf } from './offset-schemas';

const EXPLAINED: readonly Explained[] = [
  [
    'lending.loan_not_active',
    'This loan no longer runs, so nothing is left to pay. Reload the page.',
  ],
  [
    'lending.loan_movement_exceeds_balance',
    'This is more than clears the loan now.',
    { amount: 'Enter less.' },
  ],
  [
    'deposits.balance_insufficient',
    'The account no longer holds that much that can be used.',
    { amount: 'Enter less.' },
  ],
  [
    'shares.offset_exceeds_balance',
    'The member’s shares are worth less than this.',
    { amount: 'Enter less.' },
  ],
  [
    'deposits.offset_account_not_ready',
    'This account is frozen or closed, so it can’t pay a loan now.',
  ],
  [
    'deposits.term_running',
    'A fixed or call deposit runs on this account. It has to end before its money can pay a loan.',
  ],
  [
    'deposits.offset_notice_running',
    'The member’s notice has not ended yet. Try again once it has.',
  ],
  ['shares.offset_notice_running', 'The member’s notice has not ended yet. Try again once it has.'],
  [
    'shares.offset_member_not_leaving',
    'The member is not leaving, so their shares can’t be used for that reason.',
  ],
  [
    'shares.not_seizable',
    'The rules of this share product don’t let its shares pay an unpaid loan.',
  ],
  ['shares.seizure_not_allowed', 'The law doesn’t let these shares pay an unpaid loan.'],
  [
    'regulatory.parameter_missing',
    'The regulatory pack doesn’t say yet how many days’ notice the member gets, or whether shares can be used. A platform administrator has to publish it.',
  ],
];

const askInput = z
  .object({
    idempotencyKey: z.uuid(),
    loanId: uuidSchema,
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(offsetFormSchema(input.currencyCode))(input, context),
  }));

/** Asks that a member's own deposits, savings or shares pay their loan, and opens the request. */
export async function askOffset(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(askInput, formData, async ({ loanId, values, idempotencyKey }) => {
      const from = payingOf(values.account);
      if (from === null) throw new Error('The schema accepts only an account of a known kind.');
      const { offset_id: id } = z
        .object({ offset_id: uuidSchema })
        .parse(await apiPost(offsetsApi(loanId), offsetBody(values, from), idempotencyKey));
      redirect(from.payer === 'shares' ? shareOffsetPath(id) : depositOffsetPath(from.payer, id));
    }),
    [
      ...EXPLAINED,
      [
        'deposits.offset_already_requested',
        'Somebody asked already that this account pays this loan. That must be decided or taken back first.',
      ],
      [
        'idempotency_key_reused',
        'Your first try was saved, without what you changed since. Look for it among the loan offsets.',
      ],
    ],
  );
}

const approveInput = z.object({
  idempotencyKey: z.uuid(),
  loanId: uuidSchema,
  offsetId: uuidSchema,
});

/** Takes the money from the account and pays the loan with it, in one step. */
export async function approveOffset(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(
    approveInput,
    formData,
    ({ loanId, offsetId, idempotencyKey }) =>
      apiPost(`${offsetsApi(loanId)}/${offsetId}/approve`, {}, idempotencyKey),
  );
  const SELF = 'You asked for this, so someone else must approve it.';
  const DECIDED = 'Somebody already decided this request. Reload the page.';
  return explainPosting(
    explainAll(result, [
      ...EXPLAINED,
      ['lending.offset_not_waiting', DECIDED],
      ['deposits.offset_not_pending', DECIDED],
      ['shares.offset_not_pending', DECIDED],
      ['deposits.offset_self_decision', SELF],
      ['shares.offset_self_decision', SELF],
      [
        'lending.offset_mapping_invalid',
        'Nothing was booked: the loan and the account don’t pass the money through the same ledger account. Ask whoever keeps the accounts to check both mapping sets.',
      ],
    ]),
    'this payment',
    "the two products' posting rules",
  );
}
