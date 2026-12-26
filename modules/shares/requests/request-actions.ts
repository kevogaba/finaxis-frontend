'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { isoToBusinessDate } from '@/lib/business-date';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { transferPath } from './request-rules';
import { askTransferSchema } from './request-schemas';

const RELOAD = 'Reload the page.';
const DECIDED = `Somebody already decided this request. ${RELOAD}`;
const NOT_ASKER = 'Only the person who asked can withdraw this request.';
const ASKER = 'You asked for this, so someone else must decide it.';
const PACK =
  'The regulatory pack doesn’t say yet what the law allows for share transfers. Ask your platform administrator to add it.';

/** What is checked when a transfer is asked for, and again when it is approved. */
const TRANSFER_RULES: readonly Explained[] = [
  [
    'shares.transfer_not_allowed',
    'The law that applies to your institution doesn’t let members transfer shares.',
  ],
  [
    'shares.product_not_transferable',
    'The terms of this product don’t let its shares be transferred, except by a member who is leaving.',
  ],
  ['shares.member_indebted', 'This member owes the society, so their shares can’t be transferred.'],
  [
    'shares.transfer_held_too_short',
    'The member hasn’t held these shares for as long as the law asks for.',
  ],
  [
    'shares.transfer_exceeds_balance',
    'The member doesn’t hold this much.',
    { amount: 'Enter no more than the account holds.' },
  ],
  [
    'shares.transfer_below_minimum',
    'The member would keep less than the least they must hold.',
    { amount: 'Enter a smaller amount.' },
  ],
  [
    'shares.ownership_cap_exceeded',
    'The person receiving would hold more of the share capital than the law allows.',
    { amount: 'Enter a smaller amount.' },
  ],
  [
    'shares.amount_invalid',
    'Check the amount and try again.',
    { amount: 'Use no more decimals than the currency allows.' },
  ],
  ['shares.transfer_to_self', 'Choose another member to receive the shares.'],
  ['shares.transferee_unknown', 'The person receiving is no longer on the register.'],
  [
    'shares.transferee_not_active',
    'The person receiving isn’t an active member. An applicant has to be admitted before the transfer is approved.',
  ],
  ['shares.member_not_eligible', 'The member giving the shares has left the society.'],
  ['shares.account_closed', `One of the share accounts is closed. ${RELOAD}`],
  [
    'shares.product_not_in_force',
    'These shares have no approved terms in force today, so nothing can change on them.',
  ],
  ['regulatory.parameter_missing', PACK],
  ['regulatory.binding_missing', PACK],
  ['regulatory.pack_version_missing', PACK],
];

const POSTING: readonly Explained[] = [
  [
    'accounting.context_mismatch',
    'These shares belong to another branch than the one you have selected. Select their branch and try again.',
  ],
  [
    'accounting.reversal_branch_mismatch',
    'This payment was posted in another branch. Select the account’s branch and try again.',
  ],
  [
    'accounting.journal_self_reversal',
    'You recorded this payment, so someone else must reverse it.',
  ],
  ['accounting.posting_retries_exhausted', 'The ledger was busy. Try again; it’s safe to retry.'],
];

/** A decision's dialog holds no amount, so its messages name no field. */
const DECISIONS: readonly Explained[] = [
  ...TRANSFER_RULES.map(([code, message]): Explained => [code, message]),
  ...POSTING,
  [
    'shares.committee_minute_invalid',
    'Check the committee’s minute.',
    { committeeMetOn: 'Enter a day that is not after the business date.' },
  ],
  ['shares.transfer_not_pending', DECIDED],
  ['shares.reversal_not_pending', DECIDED],
  ['shares.offset_not_pending', DECIDED],
  ['shares.transfer_self_decision', ASKER],
  ['shares.reversal_self_decision', ASKER],
  ['shares.offset_self_decision', ASKER],
  ['shares.transfer_not_requester', NOT_ASKER],
  ['shares.reversal_not_proposer', NOT_ASKER],
  ['shares.offset_not_requester', NOT_ASKER],
  ['shares.movement_already_reversed', `This payment was already reversed. ${RELOAD}`],
  [
    'shares.reversal_exceeds_balance',
    'The account no longer holds the shares this payment bought, so it can’t be reversed.',
  ],
];

const askInput = z
  .object({
    idempotencyKey: z.uuid(),
    accountId: uuidSchema,
    toMemberId: uuidSchema,
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(askTransferSchema)(input, context),
  }));

/** Asks for a transfer. Nothing moves until it is approved, and the request opens. */
export async function askShareTransfer(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(askInput, formData, async (input) => {
      const asked = z.object({ id: uuidSchema }).parse(
        await apiPost(
          '/api/v1/share-transfers',
          {
            from_account_id: input.accountId,
            to_member_id: input.toMemberId,
            amount: input.values.amount,
            reason: input.values.reason,
          },
          input.idempotencyKey,
        ),
      );
      refresh();
      redirect(transferPath(asked.id));
    }),
    [
      ...TRANSFER_RULES,
      [
        'idempotency_key_reused',
        'Your first try was saved, without what you changed since. Look for it under Requests.',
      ],
    ],
  );
}

const PATHS = {
  transfer: '/api/v1/share-transfers',
  reversal: '/api/v1/share-reversals',
  offset: '/api/v1/share-offsets',
} as const;
const target = {
  idempotencyKey: z.uuid(),
  kind: z.enum(['transfer', 'reversal', 'offset']),
  requestId: uuidSchema,
};
const url = ({ kind, requestId }: { kind: keyof typeof PATHS; requestId: string }, verb: string) =>
  `${PATHS[kind]}/${requestId}/${verb}`;

const minuteInput = z.object({
  ...target,
  kind: z.literal('transfer'),
  committeeMinuteReference: z
    .string()
    .trim()
    .min(1, 'Enter the reference of the committee’s minute.')
    .max(200, 'Keep this to 200 characters.'),
  committeeMetOn: z.string().transform((iso, context) => {
    const date = isoToBusinessDate(iso);
    if (date !== null) return date;
    context.addIssue({ code: 'custom', message: 'Enter the day the committee met.' });
    return z.NEVER;
  }),
});

/** Moves the shares, with where the committee's own approval is written down. */
export async function approveShareTransfer(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(minuteInput, formData, (input) =>
      apiPost(
        url(input, 'approve'),
        {
          committee_minute_reference: input.committeeMinuteReference,
          committee_met_on: input.committeeMetOn,
        },
        input.idempotencyKey,
      ),
    ),
    DECISIONS,
  );
}

export async function approveShareReversal(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(z.object({ ...target, kind: z.literal('reversal') }), formData, (input) =>
      apiPost(url(input, 'approve'), {}, input.idempotencyKey),
    ),
    DECISIONS,
  );
}

export async function withdrawShareRequest(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(z.object(target), formData, (input) =>
      apiPost(url(input, 'withdraw'), {}, input.idempotencyKey),
    ),
    DECISIONS,
  );
}

export async function rejectShareRequest(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(
      z.object({ ...target, reason: askTransferSchema.shape.reason }),
      formData,
      (input) => apiPost(url(input, 'reject'), { reason: input.reason }, input.idempotencyKey),
    ),
    DECISIONS,
  );
}
