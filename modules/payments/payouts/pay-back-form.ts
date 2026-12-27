import { z } from 'zod';
import { compareAmounts } from '@/lib/accounting/money';
import { counterReference } from '../receipts/receipt-rules';
import { cashAmount, cashAmountProblem } from '../transfers/transfer-form';
import { PAYOUT_CHANNELS } from './payout-contract';

/** Paying held money back, read by the form and by its Server Action. */

/** The way the member's own account says, or cash where they have none. */
export const PREFERRED = 'PREFERRED';

export const payBackSchema = (currencyCode: string, held: string) =>
  z
    .object({
      amount: cashAmount(currencyCode),
      channel: z.enum([PREFERRED, ...PAYOUT_CHANNELS], 'Choose how the member is paid.'),
    })
    .superRefine(({ amount }, context) => {
      // An amount that isn't one was refused above.
      if (cashAmountProblem(amount, currencyCode) !== null) return;
      if (compareAmounts(amount, held) > 0) {
        context.addIssue({
          code: 'custom',
          path: ['amount'],
          message: 'The branch holds less than this.',
        });
      }
    });
export type PayBackValues = z.output<ReturnType<typeof payBackSchema>>;

export const payBackBody = (branchId: string, values: PayBackValues, idempotencyKey: string) => ({
  branch_id: branchId,
  amount: values.amount,
  reference: counterReference(idempotencyKey),
  channel: values.channel === PREFERRED ? null : values.channel,
});
