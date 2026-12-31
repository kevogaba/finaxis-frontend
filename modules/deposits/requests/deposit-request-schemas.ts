import { z } from 'zod';
import { isPositiveAmount } from '@/lib/accounting/money';
import { amountProblem } from '../accounts/deposit-account-schemas';

/** The rules of what is typed about a request, read by the forms and by their Server Actions. */

export const ORDER_REFERENCE_MAX = 200;
export const REQUEST_REASON_MAX = 500;

export const requestReason = z
  .string()
  .trim()
  .min(3, 'Say why, in at least 3 characters.')
  .max(REQUEST_REASON_MAX, `Use at most ${String(REQUEST_REASON_MAX)} characters.`);

/** What a court order says, and why it is recorded. */
export const legalHoldSchema = (currencyCode: string) =>
  z.object({
    amount: z
      .string()
      .trim()
      .superRefine((amount, context) => {
        const message =
          amountProblem(amount, currencyCode) ??
          (isPositiveAmount(amount) ? null : 'Enter an amount above zero.');
        if (message !== null) context.addIssue({ code: 'custom', message });
      }),
    reference: z
      .string()
      .trim()
      .min(1, 'Enter the number of the court order.')
      .max(ORDER_REFERENCE_MAX, `Use at most ${String(ORDER_REFERENCE_MAX)} characters.`),
    reason: requestReason,
  });
export type LegalHoldValues = z.output<ReturnType<typeof legalHoldSchema>>;
