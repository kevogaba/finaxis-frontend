'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { CHEQUES_API } from '../cheques/cheque-query';
import { PAYOUTS_API } from '../payouts/payout-query';
import { explainPosting } from '../posting-failures';
import { writeChequeSchema } from './written-cheque-form';
import { writtenChequePath } from './written-cheque-rules';

const NOTHING = 'Nothing was recorded, so don’t hand the cheque over.';

const writeInput = z
  .object({ idempotencyKey: z.uuid(), payoutId: uuidSchema, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(writeChequeSchema)(input, context),
  }));

/** Records the cheque written for an approved payout, and opens it. */
export async function writeCheque(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPosting(
    explainAll(
      await runServerAction(writeInput, formData, async ({ payoutId, values, idempotencyKey }) => {
        const { id } = z
          .object({ id: uuidSchema })
          .parse(
            await apiPost(
              `${PAYOUTS_API}/${payoutId}/cheque`,
              { settlement_account_id: values.accountId, cheque_number: values.chequeNumber },
              idempotencyKey,
            ),
          );
        redirect(writtenChequePath(id));
      }),
      [
        [
          'payments.cheque_number_already_used',
          `A cheque with this number was written on this account before. ${NOTHING}`,
          { chequeNumber: 'Used before on this account.' },
        ],
        [
          'payments.cheque_number_invalid',
          'Check the number of the cheque.',
          { chequeNumber: 'Use 1 to 20 letters and digits.' },
        ],
        [
          'payments.cheque_account_invalid',
          `No cheque for this payout can be written on this account. ${NOTHING}`,
          { accountId: 'Choose another bank account.' },
        ],
        [
          'payments.settlement_account_not_approved',
          `This account is no longer in use. ${NOTHING}`,
          { accountId: 'No longer in use.' },
        ],
        [
          'payments.payout_wrong_status',
          `This payout changed since the page opened. ${NOTHING} Open the payout to see what happened.`,
        ],
        [
          'idempotency_key_reused',
          'Your first try was recorded, without what you changed since. Look for it under Cheques written.',
        ],
      ],
    ),
    'the cheque',
  );
}

const SETTLED: Explained = [
  'payments.cheque_state_invalid',
  'The bank paid this cheque or it was cancelled already. Reload the page.',
];
const actInput = z.object({ idempotencyKey: z.uuid(), chequeId: uuidSchema });

/** Says that the bank paid the cheque, which confirms its payout. */
export async function markPresented(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, ({ chequeId, idempotencyKey }) =>
      apiPost(`${CHEQUES_API}/${chequeId}/present`, {}, idempotencyKey),
    ),
    [SETTLED],
  );
}

/** Stops a cheque the bank hasn't paid. The member is owed the money again. */
export async function cancelCheque(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  // The ledger's own refusal is explained last, or it would read as a mistake in the accounts.
  return explainAll(
    explainPosting(
      await runServerAction(actInput, formData, ({ chequeId, idempotencyKey }) =>
        apiPost(`${CHEQUES_API}/${chequeId}/cancel`, {}, idempotencyKey),
      ),
      'this',
    ),
    [
      SETTLED,
      [
        'accounting.journal_self_reversal',
        'You wrote this cheque, so somebody else must cancel it.',
      ],
      [
        'accounting.authority_limit_exceeded',
        'This amount is above what you may take back. Ask somebody with a higher limit.',
      ],
    ],
  );
}
