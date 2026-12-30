'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiPut } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import {
  accountBody,
  accountFormSchema,
  settingsBody,
  settingsFormSchema,
} from './settlement-account-form';
import { accountPath } from './settlement-account-rules';

const ACCOUNTS = '/api/v1/tenant/settlement-accounts';

const LAYOUT_NOT_USABLE: Explained = [
  'payments.file_profile_not_usable',
  'One of the file layouts was retired. Choose another one, or none.',
];

/** What is checked when an account is proposed, and again when it is approved. A refusal names the
 * field only where the form that sent it has one. */
const PROPOSAL_EXPLAINED: readonly Explained[] = [
  [
    'payments.settlement_account_code_taken',
    'Another account has this code, or had it before it was closed.',
    { code: 'This code was already used. Choose another.' },
  ],
  [
    'payments.settlement_account_gl_account_taken',
    'Another account already uses the ledger account of this mapping set.',
    {
      mappingSetId: 'Choose a set with a ledger account of its own for this bank account or float.',
    },
  ],
  [
    'payments.settlement_account_not_mapped',
    'The mapping set has no account for the role “Settlement”.',
    { mappingSetId: 'Choose a set with an account for the role “Settlement”.' },
  ],
  [
    'payments.settlement_account_currency_not_functional',
    "The mapping set's settlement account is in another currency than the institution's.",
    { mappingSetId: "Choose a set whose settlement account is in the institution's currency." },
  ],
  [
    'payments.settlement_account_branch_not_active',
    "The branch isn't active.",
    { branchId: "This branch isn't active. Choose another." },
  ],
  [
    'payments.settlement_account_invalid',
    "Something here wasn't accepted. Check the account number, and the least and most to keep.",
  ],
  [
    'accounting.mapping_set_not_found',
    'The mapping set no longer exists.',
    { mappingSetId: 'Choose another set.' },
  ],
  [
    'accounting.mapping_set_not_approved',
    'The mapping set is no longer approved.',
    { mappingSetId: 'Choose an approved set.' },
  ],
  ['payments.code_invalid', "The code wasn't accepted.", { code: 'Choose another code.' }],
  ['payments.name_invalid', "The name wasn't accepted.", { name: 'Choose another name.' }],
  LAYOUT_NOT_USABLE,
];

const ACT_EXPLAINED: readonly Explained[] = [
  // Nothing on a decision's dialog can correct a field, so the messages say what is wrong.
  ...PROPOSAL_EXPLAINED.map(([code, message]): Explained => [code, message]),
  [
    'payments.file_profile_not_usable',
    'One of its file layouts was retired after this was proposed. Reject it, and propose it again with another layout.',
  ],
  ['payments.settlement_account_not_pending', 'This account was already decided. Reload the page.'],
  [
    'payments.settlement_account_self_decision',
    'You proposed this account, so someone else must decide it.',
  ],
  [
    'payments.settlement_account_not_proposer',
    'Only the person who proposed this account can withdraw it.',
  ],
  [
    'payments.settlement_account_not_approved',
    'This account is no longer in use. Reload the page.',
  ],
  [
    'payments.settlement_account_paying_out',
    'A batch of payouts from this account is not finished yet. Close the account once the batch is settled, rejected or withdrawn.',
  ],
];

const currencyCode = z.string().regex(/^[A-Z]{3}$/);

const proposeInput = z
  .object({ idempotencyKey: z.uuid(), currencyCode, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(accountFormSchema(input.currencyCode))(input, context),
  }));

/** Proposes an account, which nothing can use until a second person approves it. Its record opens. */
export async function proposeAccount(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(proposeInput, formData, async (input) => {
      const proposed = z
        .object({ id: uuidSchema })
        .parse(await apiPost(ACCOUNTS, accountBody(input.values), input.idempotencyKey));
      redirect(accountPath(proposed.id));
    }),
    [
      ...PROPOSAL_EXPLAINED,
      [
        'idempotency_key_reused',
        'Your first try was saved, without what you changed since. Look for it under Bank accounts and floats.',
      ],
    ],
  );
}

const settingsInput = z
  .object({
    idempotencyKey: z.uuid(),
    accountId: uuidSchema,
    rowVersion: z.coerce.number().int().min(0),
    currencyCode,
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(settingsFormSchema(input.currencyCode))(input, context),
  }));

/** Changes an account's settings at once: they never say where its money is booked. */
export async function updateAccountSettings(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(settingsInput, formData, async (input) => {
      await apiPut(
        `${ACCOUNTS}/${input.accountId}/settings`,
        { row_version: input.rowVersion, ...settingsBody(input.values) },
        input.idempotencyKey,
      );
      redirect(accountPath(input.accountId));
    }),
    [
      LAYOUT_NOT_USABLE,
      ['payments.name_invalid', "The name wasn't accepted.", { name: 'Choose another name.' }],
      [
        'payments.settlement_account_invalid',
        "Something here wasn't accepted. Check the least and most to keep.",
      ],
      [
        'payments.settlement_account_stale',
        'This account changed after you opened this page. Nothing was saved.',
      ],
      [
        'payments.settlement_account_not_approved',
        "This account is no longer in use, so it can't be changed.",
      ],
      ['idempotency_key_reused', 'Your first try was saved, without what you changed since.'],
    ],
  );
}

const actInput = z.object({ idempotencyKey: z.uuid(), accountId: uuidSchema });

const act = async (
  verb: 'approve' | 'withdraw' | 'close',
  formData: FormData,
): Promise<ActionResult> =>
  explainAll(
    await runServerAction(actInput, formData, (input) =>
      apiPost(`${ACCOUNTS}/${input.accountId}/${verb}`, {}, input.idempotencyKey),
    ),
    ACT_EXPLAINED,
  );

export async function approveAccount(_previous: ActionResult | null, formData: FormData) {
  return act('approve', formData);
}

export async function withdrawAccount(_previous: ActionResult | null, formData: FormData) {
  return act('withdraw', formData);
}

export async function closeAccount(_previous: ActionResult | null, formData: FormData) {
  return act('close', formData);
}

const rejectInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

export async function rejectAccount(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(rejectInput, formData, (input) =>
      apiPost(
        `${ACCOUNTS}/${input.accountId}/reject`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    ACT_EXPLAINED,
  );
}
