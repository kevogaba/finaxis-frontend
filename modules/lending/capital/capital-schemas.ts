import { z } from 'zod';
import { toWireDate } from '@/lib/accounting/wire-date';
import { amountProblem } from '../products/loan-product-schemas';

export const SOURCE_MAX = 500;

/** The form of a figure, read by the form and by its Server Action (`CoreCapitalService`). */
export const capitalFormSchema = (currencyCode: string) =>
  z.object({
    asOf: z.iso.date('Choose the day the figure is for.'),
    amount: z
      .string()
      .trim()
      .superRefine((value, context) => {
        const message = amountProblem(value, currencyCode);
        if (message !== null) context.addIssue({ code: 'custom', message });
      }),
    source: z
      .string()
      .trim()
      .min(1, 'Say where the figure comes from.')
      .max(SOURCE_MAX, `Keep this to ${SOURCE_MAX} characters.`),
  });
export type CapitalFormValues = z.output<ReturnType<typeof capitalFormSchema>>;

export const capitalBody = ({ asOf, amount, source }: CapitalFormValues) => ({
  as_of: toWireDate(asOf),
  amount,
  source_note: source,
});
