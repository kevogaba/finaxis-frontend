'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, type Explained } from '@/modules/members/applications/draft-input';
import { explainPosting } from '../posting-failures';
import { PAYMENT_FILES_API } from './payment-file-query';
import { paymentFilePath, TICKED_MAX } from './payment-file-rules';

/** What is checked of the account a file is paid from, when it is made and again when approved. */
const ACCOUNT: readonly Explained[] = [
  ['payments.settlement_account_not_approved', 'The account it is paid from is no longer in use.'],
  [
    'payments.payout_profile_missing',
    'The account it is paid from has no layout for payment files. Set one under its settings.',
  ],
  ['payments.payout_batch_account_invalid', 'This account can’t pay members by file.'],
];
const CHANGED: Explained = [
  'payments.payout_batch_wrong_status',
  'This file changed since the page opened. Reload the page.',
];
const STORE: Explained = [
  'document_store.unavailable',
  'Files can’t be kept or opened just now. Try again in a few minutes.',
];

const makeInput = z.object({
  idempotencyKey: z.uuid(),
  accountId: uuidSchema,
  /** Which payouts, by id; none for everything that waits. */
  payoutIds: z
    .string()
    .default('')
    .transform((ids) => ids.split(',').filter(Boolean))
    .pipe(z.array(uuidSchema).max(TICKED_MAX, 'One file can’t hold this many payouts.')),
});

/** Puts waiting payouts in one file for a second person to approve, and opens it. */
export async function preparePaymentFile(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(
        makeInput,
        formData,
        async ({ accountId, payoutIds, idempotencyKey }) => {
          const body = {
            settlement_account_id: accountId,
            payout_ids: payoutIds.length === 0 ? null : payoutIds,
          };
          const { id } = z
            .object({ id: uuidSchema })
            .parse(await apiPost(PAYMENT_FILES_API, body, idempotencyKey));
          redirect(paymentFilePath(id));
        },
      ),
      [
        ...ACCOUNT,
        [
          'payments.payout_not_payable',
          'No file was made. A payout may have been put in another file or cancelled meanwhile, or its member has no approved account. Reload the page and look at where these members are paid.',
        ],
      ],
    ),
    'the file',
  );
}

const actInput = z.object({ idempotencyKey: z.uuid(), fileId: uuidSchema });

const act = (formData: FormData, name: string) =>
  runServerAction(actInput, formData, ({ fileId, idempotencyKey }) =>
    apiPost(`${PAYMENT_FILES_API}/${fileId}/${name}`, {}, idempotencyKey),
  );

export async function approvePaymentFile(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(await act(formData, 'approve'), [
      ...ACCOUNT,
      CHANGED,
      [
        'payments.payout_batch_self_decision',
        'You made this file, so someone else must approve it.',
      ],
      [
        'payments.payout_account_missing',
        'A member in this file no longer has an approved account. Reject the file, and make another one without them.',
      ],
      [
        'payments.payout_file_not_encodable',
        'A member’s name has letters that this file layout can’t hold. Reject the file, and pay that member another way.',
      ],
    ]),
    'the file',
  );
}

const rejectInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

export async function rejectPaymentFile(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(rejectInput, formData, ({ fileId, reason, idempotencyKey }) =>
      apiPost(`${PAYMENT_FILES_API}/${fileId}/reject`, { reason }, idempotencyKey),
    ),
    [
      CHANGED,
      ['payments.payout_batch_self_decision', 'You made this file, so withdraw it instead.'],
    ],
  );
}

export async function withdrawPaymentFile(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(await act(formData, 'withdraw'), [
    CHANGED,
    ['payments.payout_batch_not_proposer', 'Only the person who made this file may withdraw it.'],
  ]);
}

/** Makes the file itself, once. */
export async function makePaymentFile(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(await act(formData, 'export'), [
    CHANGED,
    STORE,
    [
      'payments.payout_batch_not_issued',
      'Some payouts are still being booked in the accounts. Try again in a minute.',
    ],
  ]);
}

/** Says that every payout of the file nobody marked as failed was paid. */
export async function settlePaymentFile(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(await act(formData, 'settle'), [CHANGED]);
}
