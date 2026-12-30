'use server';

import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '../posting-failures';
import { findMember, NO_SUCH_MEMBER } from '../receipts/receipt-payer';
import { claimFormSchema } from './unidentified-form';
import { CLAIMS_API, ITEMS_API } from './unidentified-query';

const NOTHING = 'Nothing was moved.';

/** What stops the money from being settled, whether it is asked for or approved. */
const ANY: readonly Explained[] = [
  ['payments.suspense_wrong_status', 'This money was settled already. Reload the page to see how.'],
  [
    'payments.receipt_reversal_already_requested',
    'Somebody asked to undo this receipt, and that waits for a decision. Decide that first.',
  ],
  ['payments.business_day_not_open', `The business day is not open. ${NOTHING}`],
  [
    'payments.receipt_member_left',
    `This member has left the institution. ${NOTHING}`,
    { memberNumber: 'This member has left the institution.' },
  ],
  [
    'payments.receipt_part_declined',
    `Something the member pays no longer takes this money. ${NOTHING}`,
  ],
  [
    'payments.suspense_not_mapped',
    `The accounts for unidentified money aren't set up. ${NOTHING} Ask your accountant.`,
  ],
];

const claimInput = z
  .object({ idempotencyKey: z.uuid(), itemId: uuidSchema, values: z.string() })
  .transform((sent, context) => ({ ...sent, values: formValues(claimFormSchema)(sent, context) }));

/** Says whose money it is, or that the bank sent it back. Nothing moves until it is approved. The
 * member's number goes in the search's body, never in an address (ADR 0062 P11). */
export async function sayWhose(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const search = { unknown: false };
  const result = await runServerAction(claimInput, formData, async (input) => {
    const { itemId, idempotencyKey, values } = input;
    const { kind, reason } = values;
    const memberId = kind === 'IDENTIFY' ? await findMember(values.memberNumber) : null;
    if (kind === 'IDENTIFY' && memberId === null) {
      search.unknown = true;
      return;
    }
    await apiPost(
      `${ITEMS_API}/${itemId}/resolutions`,
      {
        kind,
        reason,
        ...(memberId !== null && { member_id: memberId }),
        ...(kind === 'EMPLOYER' && { employer_id: values.employerId }),
        ...(kind === 'REFUND' && { refund_reference: values.refundReference }),
      },
      idempotencyKey,
    );
  });
  if (search.unknown) return NO_SUCH_MEMBER;
  return explainAll(result, [
    ...ANY,
    [
      'payments.suspense_resolution_already_requested',
      'Somebody already said whose money this is, and that waits for a decision. Reload the page.',
    ],
    [
      'payments.suspense_resolution_invalid',
      `This money can't be settled that way. ${NOTHING}`,
      { kind: 'Choose another answer.' },
    ],
    [
      'payments.receipt_reference_invalid',
      'Check the highlighted reference.',
      { refundReference: 'Use letters, numbers and simple signs, at most 100.' },
    ],
    [
      'payments.settlement_account_not_approved',
      `This money didn't come to an account, so no bank can have sent it back. ${NOTHING}`,
      { kind: 'Choose another answer.' },
    ],
    ['idempotency_key_reused', 'Your first try was saved. Reload the page to see it.'],
  ]);
}

const actInput = z.object({ idempotencyKey: z.uuid(), claimId: uuidSchema });
const rejectInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(1, 'Enter a reason.')
    .max(500, 'Keep the reason to 500 characters.'),
});

const NOT_PENDING: Explained = [
  'payments.suspense_resolution_not_pending',
  'This was already decided or withdrawn. Reload the page.',
];

/** Approves what was said, which moves the money. */
export async function approveClaim(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    explainPosting(
      await runServerAction(actInput, formData, (input) =>
        apiPost(`${CLAIMS_API}/${input.claimId}/approve`, {}, input.idempotencyKey),
      ),
      'the money',
    ),
    [
      NOT_PENDING,
      ...ANY,
      [
        'payments.suspense_resolution_self_decision',
        'You gave this answer, so a colleague must approve it.',
      ],
    ],
  );
}

export async function rejectClaim(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(rejectInput, formData, (input) =>
      apiPost(
        `${CLAIMS_API}/${input.claimId}/reject`,
        { reason: input.reason },
        input.idempotencyKey,
      ),
    ),
    [
      NOT_PENDING,
      ['payments.suspense_resolution_self_decision', 'You gave this answer. Withdraw it instead.'],
    ],
  );
}

export async function withdrawClaim(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, (input) =>
      apiPost(`${CLAIMS_API}/${input.claimId}/withdraw`, {}, input.idempotencyKey),
    ),
    [
      NOT_PENDING,
      [
        'payments.suspense_resolution_not_requester',
        'Only the person who gave this answer can withdraw it.',
      ],
    ],
  );
}
