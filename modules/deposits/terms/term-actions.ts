'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiPut } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '@/modules/payments/posting-failures';
import { accountPath } from '../accounts/deposit-account-rules';
import { familyInfo } from '../families';
import { PRODUCT_RULES } from '../withdrawals/withdrawal-rules';
import { endEarlySchema, maturityBody, placeBody, sentTermSchema } from './term-schemas';

const RELOAD = 'Reload the page.';
const TOO_MUCH = 'That account no longer holds this much that can leave it.';
const EXPLAINED: readonly Explained[] = [
  ['deposits.not_a_term_account', 'Only a fixed or call deposit can be placed.'],
  ['deposits.term_running', `The money is already placed. ${RELOAD}`],
  ['deposits.term_not_running', `The deposit has already ended. ${RELOAD}`],
  ['deposits.term_call_state', `The member already asked for the money back. ${RELOAD}`],
  [
    'deposits.term_nothing_to_place',
    'The account holds no money to place. Choose where the money comes from.',
    { from: 'Choose an account.' },
  ],
  [
    'deposits.term_length_invalid',
    'The product doesn’t run for this many months.',
    { months: 'Enter a number of months the product allows.' },
  ],
  [
    'deposits.term_instruction_invalid',
    'This can’t be done at the end of the deposit.',
    { instruction: 'Choose something else.', to: 'Choose another account.' },
  ],
  [
    'deposits.interest_tax_not_stated',
    'Nothing was placed. The law set for your institution doesn’t say yet what tax to take from interest. A platform administrator adds it.',
  ],
  ['deposits.product_not_in_force', 'The product has no approved rules in force today.'],
  ['deposits.member_not_eligible', 'The member is leaving or has left.'],
  [
    'deposits.member_restricted',
    'The member can’t move money out of that account as they stand. Their record says what has to be put right.',
  ],
  [
    'deposits.account_not_open',
    'The account isn’t open. A frozen or dormant account has to be put right first.',
  ],
  ['deposits.account_closed', 'The account is closed.'],
  ['deposits.balance_insufficient', TOO_MUCH, { amount: TOO_MUCH }],
  [
    'deposits.not_withdrawable_now',
    'The product of that account only lets money out between set months of the year.',
    { from: 'Choose another account.' },
  ],
  [
    'deposits.destination_invalid',
    'The money has to come from another savings account of the same member.',
    { from: 'Choose another account.' },
  ],
  [
    'deposits.amount_invalid',
    'Enter an amount above zero, with no more decimals than the currency allows.',
    { amount: 'Check the amount.' },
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

const termInput = z
  .object({
    idempotencyKey: z.uuid(),
    accountId: uuidSchema,
    mode: z.enum(['place', 'change', 'call']),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(sentTermSchema)(input, context),
  }));

/** Places the account's money, changes what happens to it at the end, or asks for a call deposit back. */
export async function saveTerm(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(
        termInput,
        formData,
        async ({ accountId, mode, values, idempotencyKey }) => {
          const account = `${familyInfo('savings').accountsApi}/${accountId}`;
          if (mode === 'place') {
            await apiPost(`${account}/terms`, placeBody(values), idempotencyKey);
          } else {
            const end = maturityBody(values) ?? {};
            await (mode === 'change'
              ? apiPut(`${account}/running-term/maturity`, end, idempotencyKey)
              : apiPost(`${account}/running-term/call`, end, idempotencyKey));
          }
          refresh();
          redirect(accountPath('savings', accountId));
        },
      ),
      EXPLAINED,
    ),
    'this deposit',
    PRODUCT_RULES,
  );
}

const ENDING: readonly Explained[] = [
  ['deposits.request_not_possible', `The deposit has already ended. ${RELOAD}`],
  [
    'deposits.request_pending_exists',
    `Another request about this account waits for a decision. ${RELOAD} Only one can wait at a time.`,
  ],
  ['deposits.account_closed', 'The account is closed, so nothing can change on it.'],
];

const endInput = z
  .object({ idempotencyKey: z.uuid(), accountId: uuidSchema, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(endEarlySchema)(input, context),
  }));

/** Asks a second person to end the running deposit early. Nothing happens to it until then. */
export async function askToEndEarly(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(endInput, formData, async ({ accountId, values, idempotencyKey }) => {
      await apiPost(
        `${familyInfo('savings').accountsApi}/${accountId}/requests`,
        { kind: 'END_TERM', reason: values.reason },
        idempotencyKey,
      );
      refresh();
      redirect(accountPath('savings', accountId));
    }),
    ENDING,
  );
}
