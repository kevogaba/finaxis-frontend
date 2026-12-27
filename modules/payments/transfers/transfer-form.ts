import { z } from 'zod';
import { compareAmounts } from '@/lib/accounting/money';
import { UUID_PATTERN } from '@/lib/api/wire';
import { cashLimitProblem } from '../cash-limit';

/** What asking for a transfer takes, read by the form and by its Server Action. */

export const REASON_MAX = 500;

/** An amount above zero, in a currency's own decimals. */
export function cashAmountProblem(value: string, currencyCode: string): string | null {
  if (value === '') return 'Enter an amount.';
  const problem = cashLimitProblem(value, currencyCode);
  if (problem !== null) return problem;
  return compareAmounts(value, '0') > 0 ? null : 'Enter more than 0.';
}

export const cashAmount = (currencyCode: string) =>
  z
    .string()
    .trim()
    .superRefine((value, context) => {
      const message = cashAmountProblem(value, currencyCode);
      if (message !== null) context.addIssue({ code: 'custom', message });
    });

/** `held` is what the till holds, where the page knows it. */
export const sendCashSchema = (currencyCode: string, held: string | null) =>
  z
    .object({
      toTillId: z.string().regex(UUID_PATTERN, 'Choose where the cash goes.'),
      amount: cashAmount(currencyCode),
      reason: z.string().trim().max(REASON_MAX, `Keep the reason to ${REASON_MAX} characters.`),
    })
    .superRefine(({ amount }, context) => {
      // An amount that isn't one was refused above.
      if (held === null || cashAmountProblem(amount, currencyCode) !== null) return;
      if (compareAmounts(amount, held) > 0) {
        context.addIssue({
          code: 'custom',
          path: ['amount'],
          message: 'Your till holds less than this.',
        });
      }
    });
export type SendCashValues = z.output<ReturnType<typeof sendCashSchema>>;

export const sendCashBody = (fromTillId: string, values: SendCashValues) => ({
  from_till_id: fromTillId,
  to_till_id: values.toTillId,
  amount: values.amount,
  reason: values.reason || null,
});
