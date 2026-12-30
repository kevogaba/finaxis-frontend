'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { load } from '@/lib/api/load';
import { apiGet, apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { getAuthenticatedUser } from '@/auth/get-authenticated-user';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { payoutAccountDetailsSchema, type PayoutAccountDetails } from './payout-account-contract';
import { payoutAccountBody, payoutAccountFormSchema } from './payout-account-form';
import { payoutAccountPath, payoutAccountsApi } from './payout-account-rules';

const MEMBER_LEFT: Explained = [
  'payments.payout_account_member_not_active',
  'The member has left the institution, so no account is added for them.',
];

const proposeInput = z
  .object({ idempotencyKey: z.uuid(), memberId: uuidSchema, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(payoutAccountFormSchema)(input, context),
  }));

/** Proposes where a member is paid. The account in use stays until a second person approves. */
export async function proposePayoutAccount(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(proposeInput, formData, async (input) => {
      const proposed = z
        .object({ id: uuidSchema })
        .parse(
          await apiPost(
            payoutAccountsApi(input.memberId),
            payoutAccountBody(input.values),
            input.idempotencyKey,
          ),
        );
      redirect(payoutAccountPath(input.memberId, proposed.id));
    }),
    [
      MEMBER_LEFT,
      [
        'payments.payout_account_already_proposed',
        'An account of this kind already waits for a decision. Decide or withdraw that one first.',
        { channel: 'One of this kind already waits.' },
      ],
      [
        'payments.payout_account_invalid',
        "Something here wasn't accepted. Check the name, the number and the bank's code.",
      ],
      [
        'idempotency_key_reused',
        'Your first try was saved, without what you changed since. Look for it on the member’s Payments tab.',
      ],
    ],
  );
}

const actInput = z.object({
  idempotencyKey: z.uuid(),
  memberId: uuidSchema,
  accountId: uuidSchema,
});
const rejectInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

const ACT_EXPLAINED: readonly Explained[] = [
  MEMBER_LEFT,
  [
    'payments.payout_account_wrong_status',
    'This account changed since the page opened. Reload the page.',
  ],
  [
    'payments.payout_account_self_decision',
    'You proposed this account, so someone else must decide it.',
  ],
  [
    'payments.payout_account_not_proposer',
    'Only the person who proposed this account can withdraw it.',
  ],
];

const act = async (
  verb: 'approve' | 'withdraw' | 'end',
  formData: FormData,
): Promise<ActionResult> =>
  explainAll(
    await runServerAction(actInput, formData, (input) =>
      apiPost(
        `${payoutAccountsApi(input.memberId)}/${input.accountId}/${verb}`,
        {},
        input.idempotencyKey,
      ),
    ),
    ACT_EXPLAINED,
  );

export async function approvePayoutAccount(_previous: ActionResult | null, formData: FormData) {
  return act('approve', formData);
}

export async function withdrawPayoutAccount(_previous: ActionResult | null, formData: FormData) {
  return act('withdraw', formData);
}

export async function endPayoutAccount(_previous: ActionResult | null, formData: FormData) {
  return act('end', formData);
}

export async function rejectPayoutAccount(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(rejectInput, formData, (input) =>
      apiPost(
        `${payoutAccountsApi(input.memberId)}/${input.accountId}/reject`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    ACT_EXPLAINED,
  );
}

const openInput = z.object({ memberId: uuidSchema, accountId: uuidSchema });

/**
 * Opens a proposal in full, for whoever decides on it. The platform records every opening, so it is
 * read when somebody asks and never with the page.
 */
export async function openPayoutAccount(input: {
  memberId: string;
  accountId: string;
}): Promise<{ details: PayoutAccountDetails } | { problem: string }> {
  if (!(await getAuthenticatedUser(await headers()))) redirect('/login?reason=session_expired');
  const { memberId, accountId } = openInput.parse(input);
  const read = await load(
    apiGet(`${payoutAccountsApi(memberId)}/${accountId}/details`, payoutAccountDetailsSchema),
  );
  if (read.ok) return { details: read.value };
  return {
    problem:
      read.problem.code === 'payments.payout_account_wrong_status'
        ? 'This account was already decided, so it can’t be opened any more. Reload the page.'
        : read.problem.message,
  };
}
