import { z } from 'zod';
import { compareAmounts } from '@/lib/accounting/money';
import { documentFile } from '@/modules/members/applications/documents-schema';

/** The forms that declare interest, read by the forms and by their Server Actions. */

/** The platform's limit: a percentage of at most four decimals. */
const RATE = /^\d{1,3}(\.\d{1,4})?$/;

const chosen = (message: string) => z.uuid(message);
const ratePercent = z
  .string()
  .trim()
  .refine((value) => RATE.test(value) && compareAmounts(value, '100') <= 0, {
    error: 'Enter a percentage from 0 to 100, with at most 4 decimals.',
  });

export const declareInterestSchema = z.object({
  productId: chosen('Choose the product.'),
  fiscalYearId: chosen('Choose the year.'),
  ratePercent,
  /** Empty where the by-laws make the interest a cost of the year; the platform judges which. */
  appropriationId: z.union([z.literal(''), z.uuid()]),
});
export type DeclareInterestValues = z.output<typeof declareInterestSchema>;

export const leavingRateSchema = z.object({
  productId: chosen('Choose the product.'),
  ratePercent,
  effectiveFrom: z.iso.date('Choose the first day.'),
});
export type LeavingRateValues = z.output<typeof leavingRateSchema>;

export const minuteFormSchema = z.object({ file: documentFile });
export type MinuteFormValues = z.input<typeof minuteFormSchema>;
