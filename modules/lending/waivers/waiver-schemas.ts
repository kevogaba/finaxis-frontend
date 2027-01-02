import { z } from 'zod';
import { compareAmounts } from '@/lib/accounting/money';
import { formatMoney } from '../products/loan-product-rules';
import { amountProblem } from '../products/loan-product-schemas';
import { WAIVER_KINDS, type WaiverKind } from './waiver-contract';

export const WAIVER_REASON_MAX = 500;

/** What somebody asks to waive, read by the form and by its Server Action. The form also knows the
 * most of each part, which the platform checks again. */
export const waiverFormSchema = (
  currencyCode: string,
  most: Partial<Record<WaiverKind, string>> = {},
) =>
  z
    .object({
      kind: z
        .enum([...WAIVER_KINDS, ''])
        .refine((kind): boolean => kind !== '', 'Choose what to waive.'),
      amount: z.string().trim(),
      reason: z
        .string()
        .trim()
        .min(1, 'Say why it should be waived.')
        .max(WAIVER_REASON_MAX, `Keep this to ${WAIVER_REASON_MAX} characters.`),
    })
    .superRefine(({ kind, amount }, context) => {
      const limit = kind === '' ? undefined : most[kind];
      const message =
        amountProblem(amount, currencyCode) ??
        (limit !== undefined && compareAmounts(amount, limit) > 0
          ? `Only ${formatMoney(limit, currencyCode)} is owed of it.`
          : null);
      if (message !== null) context.addIssue({ code: 'custom', path: ['amount'], message });
    });
export type WaiverFormValues = z.output<ReturnType<typeof waiverFormSchema>>;
