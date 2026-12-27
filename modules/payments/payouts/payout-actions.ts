'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { heldMoneyApi } from '../held/held-rules';
import { explainPosting } from '../posting-failures';
import { cashAmount } from '../transfers/transfer-form';
import { payBackBody, payBackSchema } from './pay-back-form';
import { FAILURE_CODES, PAYOUT_CHANNELS } from './payout-contract';
import { PAYOUTS_API } from './payout-query';
import { payoutPath } from './payout-rules';

const CHANGED: readonly Explained[] = [
  ['payments.payout_wrong_status', 'This payout changed since the page opened. Reload the page.'],
  ['payments.payout_stale', 'This payout changed since the page opened. Reload the page.'],
  [
    'payments.payout_batch_wrong_status',
    'The payment file it is in changed, or hasn’t been made yet. Reload the page.',
  ],
];
/** Why money that was released can't be taken back by this person. */
const TAKING_BACK: readonly Explained[] = [
  [
    'accounting.journal_self_reversal',
    'You released this money or approved its file, so a colleague must do this.',
  ],
  [
    'accounting.authority_limit_exceeded',
    'This amount is above what you may take back. Ask somebody with a higher limit.',
  ],
];

const actInput = z.object({ idempotencyKey: z.uuid(), payoutId: uuidSchema });

const post = (
  payoutId: string,
  act: string,
  body: Record<string, unknown>,
  idempotencyKey: string,
) => apiPost(`${PAYOUTS_API}/${payoutId}/${act}`, body, idempotencyKey);

/** Approves a payout in cash or by cheque. A file's payouts are approved with the file. */
export async function approvePayout(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, (input) =>
      post(input.payoutId, 'approve', {}, input.idempotencyKey),
    ),
    [
      ...CHANGED,
      [
        'payments.payout_self_decision',
        'You released this money, so a colleague must approve its payout.',
      ],
    ],
  );
}

const channelInput = actInput.extend({
  channel: z.enum(PAYOUT_CHANNELS, 'Choose how the member is paid.'),
  rowVersion: z.coerce.number().int().min(0),
});

export async function choosePayoutChannel(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(channelInput, formData, ({ payoutId, channel, ...input }) =>
      post(payoutId, 'channel', { channel, row_version: input.rowVersion }, input.idempotencyKey),
    ),
    CHANGED,
  );
}

const cancelInput = actInput.extend({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

/** Calls a payout off. The member is owed the money again. */
export async function cancelPayout(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    explainPosting(
      await runServerAction(cancelInput, formData, (input) =>
        post(input.payoutId, 'cancel', { reason: input.reason }, input.idempotencyKey),
      ),
      'this',
    ),
    [...CHANGED, ...TAKING_BACK],
  );
}

const confirmInput = actInput.extend({
  externalReference: z
    .string()
    .trim()
    .max(100, 'Keep the reference to 100 characters.')
    .default(''),
});

export async function confirmPayout(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(confirmInput, formData, (input) =>
      post(
        input.payoutId,
        'confirm',
        { external_reference: input.externalReference || null },
        input.idempotencyKey,
      ),
    ),
    CHANGED,
  );
}

const failInput = actInput.extend({
  failureCode: z.enum(FAILURE_CODES, 'Say why it didn’t arrive.'),
});

/** Records that a payout didn't arrive. What was booked for it is undone. */
export async function failPayout(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    explainPosting(
      await runServerAction(failInput, formData, (input) =>
        post(input.payoutId, 'fail', { failure_code: input.failureCode }, input.idempotencyKey),
      ),
      'this',
    ),
    [...CHANGED, ...TAKING_BACK],
  );
}

const payBackInput = z
  .object({
    idempotencyKey: z.uuid(),
    memberId: uuidSchema,
    branchId: uuidSchema,
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
    held: z.string(),
    values: z.string(),
  })
  .refine(({ currencyCode, held }) => cashAmount(currencyCode).safeParse(held).success)
  .transform((given, context) => ({
    ...given,
    values: formValues(payBackSchema(given.currencyCode, given.held))(given, context),
  }));

/** Pays a member back what a branch holds for them, as a payout, and opens it. */
export async function payHeldMoneyBack(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(payBackInput, formData, async (given) => {
        const { id } = z
          .object({ id: uuidSchema })
          .parse(
            await apiPost(
              `${heldMoneyApi(given.memberId)}/payouts`,
              payBackBody(given.branchId, given.values, given.idempotencyKey),
              given.idempotencyKey,
            ),
          );
        redirect(payoutPath(id));
      }),
      [
        [
          'payments.held_money_insufficient',
          'Less is held for the member now than when this page opened, so nothing was paid back. Reload the page.',
        ],
        [
          'idempotency_key_reused',
          'Your first try was recorded, without what you changed since. Look at the member’s payouts before you try again.',
        ],
        [
          'payments.payout_source_conflict',
          'Your first try was recorded, without what you changed since. Look at the member’s payouts before you try again.',
        ],
      ],
    ),
    'the money',
  );
}
