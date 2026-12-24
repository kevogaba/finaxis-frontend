import { z } from 'zod';
import {
  currencyFractionDigits,
  fractionDigitsOf,
  trimTrailingZeros,
} from '@/lib/accounting/money';
import { toWireDate } from '@/lib/accounting/wire-date';
import { MEMBER_TYPES, type BylawParameters } from './bylaw-contract';

/**
 * The propose form's rules (`POST /api/v1/tenant/bylaws`, platform `BylawParameterCatalog`). The form
 * and the Server Action read the same bounds. Every value is required: a version is proposed whole.
 */

export const MAX_NOTICE_DAYS = 365;
export const MAX_DORMANCY_MONTHS = 120;

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const CURRENCY = /^[A-Z]{3}$/;
const FEE = 'Enter an amount of zero or more, with up to 17 digits before the point.';

function whole(minimum: number, maximum: number) {
  const message = `Enter a whole number from ${minimum} to ${maximum}.`;
  return z
    .string()
    .trim()
    .refine(
      (value) => /^\d{1,3}$/.test(value) && Number(value) >= minimum && Number(value) <= maximum,
      message,
    );
}

/** The fields as the form holds them: the date ISO (from `type="date"`), the numbers as typed. */
const formFields = z.object({
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the start date.'),
  entranceFee: z.string().trim().regex(AMOUNT, FEE),
  exitNoticeDays: whole(0, MAX_NOTICE_DAYS),
  dormancyMonths: whole(1, MAX_DORMANCY_MONTHS),
  allowedMemberTypes: z.array(z.enum(MEMBER_TYPES)).min(1, 'Choose at least one member type.'),
});

export type BylawFormValues = z.infer<typeof formFields>;

/** The fee takes the decimals its currency has; zeros past them carry no value. */
function checkFee(fee: string, currencyCode: string, ctx: z.RefinementCtx): void {
  // zod runs this after a failed pattern too, and that field has its message already.
  if (!AMOUNT.test(fee) || !CURRENCY.test(currencyCode)) return;
  const digits = currencyFractionDigits(currencyCode);
  if (fractionDigitsOf(trimTrailingZeros(fee)) <= digits) return;
  ctx.addIssue({
    code: 'custom',
    path: ['entranceFee'],
    message:
      digits === 0
        ? `${currencyCode} has no decimals. Enter a whole amount.`
        : `Use at most ${digits} decimals for ${currencyCode}.`,
  });
}

export function bylawFormSchema(currencyCode: string) {
  return formFields.superRefine((values, ctx) => {
    checkFee(values.entranceFee, currencyCode, ctx);
  });
}

/** The Server Action's input: form data holds the member types as one comma-separated field. */
export const bylawProposalSchema = formFields
  .extend({
    allowedMemberTypes: z
      .string()
      .transform((value) => (value === '' ? [] : value.split(',')))
      .pipe(
        formFields.shape.allowedMemberTypes.refine(
          (types) => new Set(types).size === types.length,
          'Choose each member type once.',
        ),
      ),
    idempotencyKey: z.uuid(),
    currencyCode: z.string().regex(CURRENCY),
  })
  .superRefine((values, ctx) => {
    checkFee(values.entranceFee, values.currencyCode, ctx);
  });

export type BylawProposal = z.output<typeof bylawProposalSchema>;

/** The wire body: each value under the platform's key, the date `dd-MM-yyyy`. */
export function proposalBody(values: BylawProposal) {
  return {
    effective_from: toWireDate(values.effectiveFrom),
    parameters: [
      {
        parameter_key: 'entrance_fee',
        value: { amount: values.entranceFee, currency: values.currencyCode },
      },
      { parameter_key: 'exit_notice_days', value: Number(values.exitNoticeDays) },
      { parameter_key: 'dormancy_months', value: Number(values.dormancyMonths) },
      { parameter_key: 'allowed_member_types', value: values.allowedMemberTypes },
    ],
  };
}

/**
 * What the form opens on: the approved version's values, since a new version usually changes one of
 * them, or nothing. The start date is never copied.
 */
export function bylawFormDefaults(current: BylawParameters | null): BylawFormValues {
  return {
    effectiveFrom: '',
    entranceFee: current?.entranceFee.amount ?? '',
    exitNoticeDays: current?.exitNoticeDays.toString() ?? '',
    dormancyMonths: current?.dormancyMonths.toString() ?? '',
    allowedMemberTypes: current?.allowedMemberTypes ?? [],
  };
}
