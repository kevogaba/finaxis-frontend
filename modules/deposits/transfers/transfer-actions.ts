'use server';

import { refresh } from 'next/cache';
import { redirect, unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '@/modules/payments/posting-failures';
import { ACCOUNT_NUMBER_MAX } from '../accounts/deposit-account-query';
import { accountPath } from '../accounts/deposit-account-rules';
import { FAMILIES, familyInfo } from '../families';
import { EXPLAINED_REFUSALS, PRODUCT_RULES } from '../withdrawals/withdrawal-rules';
import { BY_ORDER } from './transfer-rules';
import { sentMoveSchema, sentPayOwedSchema } from './transfer-schemas';
import { savingsByNumber } from './transfer-service';

const TOO_MUCH = 'The account no longer holds this much that can leave it.';
const SHARED: readonly Explained[] = [
  ...EXPLAINED_REFUSALS,
  ['deposits.balance_insufficient', TOO_MUCH, { amount: TOO_MUCH }],
  [
    'deposits.amount_invalid',
    'Enter an amount above zero, with no more decimals than the currency allows.',
    { amount: 'Check the amount.' },
  ],
  [
    'deposits.business_date_missing',
    'The institution has no business date yet. Ask your administrator to open it.',
  ],
];

const MOVING: readonly Explained[] = [
  ...SHARED,
  [
    'deposits.member_not_eligible',
    'Nothing was moved. The member who would receive the money is leaving or has left.',
  ],
  [
    'deposits.destination_invalid',
    'The money can’t go into that account.',
    { to: 'Choose another account.' },
  ],
  [
    'deposits.member_transfer_not_allowed',
    'Nothing was moved. The law set for your institution doesn’t let a member move money to another member.',
  ],
  [
    'regulatory.parameter_missing',
    'Nothing was moved. The law set for your institution doesn’t say yet whether a member may move money to another member. A platform administrator adds it.',
  ],
  [
    'deposits.signatories_insufficient',
    'Not enough of the people who may sign were named.',
    { signedBy: 'Tick everybody who signed. One of them may no longer be allowed to.' },
  ],
];

const moveInput = z
  .object({
    idempotencyKey: z.uuid(),
    accountId: uuidSchema,
    toFamily: z.enum(FAMILIES),
    toAccountId: uuidSchema,
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(sentMoveSchema)(input, context),
  }));

/** Moves savings into another account. It is final. */
export async function moveMoney(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(
        moveInput,
        formData,
        async ({ accountId, toFamily, toAccountId, values, idempotencyKey }) => {
          const { amount, signedBy } = values;
          const account = `${familyInfo('savings').accountsApi}/${accountId}`;
          await (toFamily === 'savings'
            ? apiPost(
                `${account}/transfers`,
                { to_savings_account_id: toAccountId, amount, signed_by: signedBy },
                idempotencyKey,
              )
            : apiPost(
                `${account}/bosa-contributions`,
                { to_bosa_account_id: toAccountId, amount },
                idempotencyKey,
              ));
          refresh();
          redirect(accountPath('savings', accountId));
        },
      ),
      MOVING,
    ),
    'this transfer',
    PRODUCT_RULES,
  );
}

const PAYING: readonly Explained[] = [
  ...SHARED,
  [
    'payments.split_obligation_exceeded',
    'Nothing was paid. This is more than the member owes.',
    { amount: 'Enter no more than what they owe.' },
  ],
  [
    'payments.receipt_part_declined',
    'Nothing was paid. One of the things the member owes can’t take its part now.',
  ],
  [
    'deposits.not_cleared_to_receipts',
    'Nothing was paid. The product’s posting rules don’t send this money to the receipts clearing account. Ask whoever keeps the accounts to correct them.',
  ],
];

const payInput = z
  .object({ idempotencyKey: z.uuid(), accountId: uuidSchema, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(sentPayOwedSchema)(input, context),
  }));

/** Pays what the member owes with their savings. It is final. */
export async function payOwed(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(payInput, formData, async ({ accountId, values, idempotencyKey }) => {
        await apiPost(
          `${familyInfo('savings').accountsApi}/${accountId}/obligation-payments`,
          {
            obligation: values.obligation === BY_ORDER ? null : values.obligation,
            amount: values.amount,
          },
          idempotencyKey,
        );
        refresh();
        redirect(accountPath('savings', accountId));
      }),
      PAYING,
    ),
    'this payment',
    PRODUCT_RULES,
  );
}

export type FoundAccount =
  | { kind: 'found'; id: string; label: string; memberId: string; member: string | null }
  | { kind: 'missing' }
  | { kind: 'unavailable' };

/** Whose account a number is, before any money goes there. It only reads, so it answers a failure instead
 * of redirecting. */
export async function findSavingsAccount(number: string): Promise<FoundAccount> {
  try {
    const wanted = z.string().trim().min(1).max(ACCOUNT_NUMBER_MAX).safeParse(number);
    if (!wanted.success) return { kind: 'missing' };
    const selected = await getCurrentContextProfile();
    if (selected.kind !== 'resolved') return { kind: 'unavailable' };
    const found = await savingsByNumber(wanted.data, permissionHolder(selected.profile));
    if (found === null) return { kind: 'missing' };
    const { id, label, memberId, member } = found;
    return { kind: 'found', id, label, memberId, member };
  } catch (error) {
    unstable_rethrow(error);
    return { kind: 'unavailable' };
  }
}
