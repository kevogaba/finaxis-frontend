import { z } from 'zod';
import {
  currencyFractionDigits,
  fractionDigitsOf,
  trimTrailingZeros,
} from '@/lib/accounting/money';
import { toWireDate } from '@/lib/accounting/wire-date';
import { UUID_PATTERN } from '@/lib/api/wire';
import { SHARE_CLASSES, type ShareTerms } from './share-product-contract';

/** The two forms' rules, read by the form and by its Server Action (platform `ShareProductService`,
 * `ShareTermsPolicyChecks`). */

export const CODE_MAX = 20;
export const NAME_MAX = 200;
export const REFERENCE_MAX = 200;

export const productFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter the product's name.")
    .max(NAME_MAX, `Keep the name to ${NAME_MAX} characters.`),
  code: z
    .string()
    .transform((value) => value.trim().toUpperCase())
    .pipe(
      z
        .string()
        .min(1, { error: "Enter the product's code.", abort: true })
        .max(CODE_MAX, `Keep the code to ${CODE_MAX} characters.`)
        .regex(/^[A-Z][A-Z0-9_]*$/, 'Start with a letter, then use letters, digits and _ only.'),
    ),
  shareClass: z.enum(SHARE_CLASSES, 'Choose who holds these shares.'),
});
export type ProductFormValues = z.output<typeof productFormSchema>;

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const flag = (message: string) => z.enum(['true', 'false'], message);

function amountProblem(value: string, currencyCode: string): string | null {
  if (!AMOUNT.test(value)) return 'Enter an amount, such as 100.';
  const digits = currencyFractionDigits(currencyCode);
  if (fractionDigitsOf(trimTrailingZeros(value)) <= digits) return null;
  return digits === 0
    ? `${currencyCode} has no decimals. Enter a whole amount.`
    : `Use at most ${digits} decimals for ${currencyCode}.`;
}

/** A version's terms as the form holds them: the date ISO, the amounts as typed. */
export function termsFormSchema(currencyCode: string) {
  const amount = z
    .string()
    .trim()
    .superRefine((value, context) => {
      const message = amountProblem(value, currencyCode);
      if (message !== null) context.addIssue({ code: 'custom', message });
    });
  return z.object({
    effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the start date.'),
    parValue: amount.refine(
      (value) => !AMOUNT.test(value) || /[1-9]/.test(value),
      'The price of a share is more than zero.',
    ),
    minimumPaid: amount,
    transferable: flag('Choose whether members can transfer these shares.'),
    seizableOnDefault: flag('Choose whether these shares can pay an unpaid loan.'),
    mappingSetId: z.string().regex(UUID_PATTERN, 'Choose the account mapping set.'),
    regulatorApprovalReference: z
      .string()
      .trim()
      .max(REFERENCE_MAX, `Keep the reference to ${REFERENCE_MAX} characters.`),
  });
}
type TermsValues = z.output<ReturnType<typeof termsFormSchema>>;
/** What the form holds while it is filled in: a choice not made yet is ''. */
export type TermsFormValues = Record<keyof TermsValues, string>;

/** The wire's terms. A refund is never offered: no market's law allows one (ADR 0064 S1). */
export const termsBody = (values: TermsValues) => ({
  effective_from: toWireDate(values.effectiveFrom),
  par_value: values.parValue,
  minimum_paid: values.minimumPaid,
  transferable: values.transferable === 'true',
  refund_rule: 'NEVER',
  seizable_on_default: values.seizableOnDefault === 'true',
  mapping_set_id: values.mappingSetId,
  ...(values.regulatorApprovalReference
    ? { regulator_approval_reference: values.regulatorApprovalReference }
    : {}),
});

/** A new version usually changes one term of the approved one. Its start and the regulator's
 * reference belong to that version alone, so they are never copied. */
export function termsDefaults(
  approved: ShareTerms | null,
  offeredMappingSets: readonly string[],
): TermsFormValues {
  const set = approved?.mappingSetId ?? '';
  return {
    effectiveFrom: '',
    parValue: approved ? trimTrailingZeros(approved.parValue) : '',
    minimumPaid: approved ? trimTrailingZeros(approved.minimumPaid) : '',
    transferable: approved ? String(approved.transferable) : '',
    seizableOnDefault: approved ? String(approved.seizableOnDefault) : '',
    mappingSetId: offeredMappingSets.includes(set) ? set : '',
    regulatorApprovalReference: '',
  };
}
