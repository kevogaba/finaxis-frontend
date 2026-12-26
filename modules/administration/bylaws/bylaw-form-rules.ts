import { z } from 'zod';
import {
  currencyFractionDigits,
  fractionDigitsOf,
  trimTrailingZeros,
} from '@/lib/accounting/money';
import { toWireDate } from '@/lib/accounting/wire-date';
import {
  DIVIDEND_BASES,
  DIVIDEND_ELIGIBILITIES,
  MEMBER_TYPES,
  PAYOUT_ROUTES,
  type BylawParameters,
} from './bylaw-contract';

/**
 * The propose form's rules (`POST /api/v1/tenant/bylaws`, platform `BylawParameterCatalog`). The form
 * and the Server Action read the same bounds. A version is proposed whole: the membership values are
 * required, and a value about shares or dividends left empty is one the version does not state.
 */

export const MAX_NOTICE_DAYS = 365;
export const MAX_DORMANCY_MONTHS = 120;
export const MAX_BUILDUP_MONTHS = 120;

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const CURRENCY = /^[A-Z]{3}$/;
const AMOUNT_MESSAGE = 'Enter an amount of zero or more, with up to 17 digits before the point.';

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

/** A field that may stay empty, which means "not stated". */
function optional(valid: (value: string) => boolean, message: string) {
  return z
    .string()
    .trim()
    .refine((value) => value === '' || valid(value), message);
}

/** The fields as the form holds them: the date ISO (from `type="date"`), the numbers as typed. */
const formFields = z.object({
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the start date.'),
  entranceFee: z.string().trim().regex(AMOUNT, AMOUNT_MESSAGE),
  exitNoticeDays: whole(0, MAX_NOTICE_DAYS),
  dormancyMonths: whole(1, MAX_DORMANCY_MONTHS),
  allowedMemberTypes: z.array(z.enum(MEMBER_TYPES)).min(1, 'Choose at least one member type.'),
  minimumShareCapital: optional((value) => AMOUNT.test(value), AMOUNT_MESSAGE),
  shareBuildupMonths: optional(
    (value) => /^\d{1,3}$/.test(value) && Number(value) <= MAX_BUILDUP_MONTHS,
    `Enter a whole number from 0 to ${MAX_BUILDUP_MONTHS}, or leave it empty.`,
  ),
  dividendBasis: z.enum(['', ...DIVIDEND_BASES]),
  dividendEligibility: z.enum(['', ...DIVIDEND_ELIGIBILITIES]),
  dividendDeductsShareArrears: z.enum(['', 'true', 'false']),
  dividendDefaultPayoutRoute: z.enum(['', ...PAYOUT_ROUTES]),
});

export type BylawFormValues = z.infer<typeof formFields>;

/** An amount takes the decimals its currency has; zeros past them carry no value. */
function checkAmounts(
  values: { entranceFee: string; minimumShareCapital: string },
  currencyCode: string,
  ctx: z.RefinementCtx,
): void {
  if (!CURRENCY.test(currencyCode)) return;
  const digits = currencyFractionDigits(currencyCode);
  for (const name of ['entranceFee', 'minimumShareCapital'] as const) {
    // zod runs this after a failed pattern too, and that field has its message already.
    if (!AMOUNT.test(values[name])) continue;
    if (fractionDigitsOf(trimTrailingZeros(values[name])) <= digits) continue;
    ctx.addIssue({
      code: 'custom',
      path: [name],
      message:
        digits === 0
          ? `${currencyCode} has no decimals. Enter a whole amount.`
          : `Use at most ${digits} decimals for ${currencyCode}.`,
    });
  }
}

export function bylawFormSchema(currencyCode: string) {
  return formFields.superRefine((values, ctx) => {
    checkAmounts(values, currencyCode, ctx);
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
    checkAmounts(values, values.currencyCode, ctx);
  });

export type BylawProposal = z.output<typeof bylawProposalSchema>;

/** A checked form's values as a version holds them; an empty optional one is not stated. */
export function bylawParametersOf(
  values: Omit<BylawFormValues, 'effectiveFrom'>,
  currencyCode: string,
): BylawParameters {
  return {
    entranceFee: { amount: values.entranceFee.trim(), currency: currencyCode },
    exitNoticeDays: Number(values.exitNoticeDays),
    dormancyMonths: Number(values.dormancyMonths),
    allowedMemberTypes: values.allowedMemberTypes,
    minimumShareCapital:
      values.minimumShareCapital.trim() === ''
        ? null
        : { amount: values.minimumShareCapital.trim(), currency: currencyCode },
    shareBuildupMonths:
      values.shareBuildupMonths.trim() === '' ? null : Number(values.shareBuildupMonths),
    dividendBasis: values.dividendBasis || null,
    dividendEligibility: values.dividendEligibility || null,
    dividendDeductsShareArrears:
      values.dividendDeductsShareArrears === ''
        ? null
        : values.dividendDeductsShareArrears === 'true',
    dividendDefaultPayoutRoute: values.dividendDefaultPayoutRoute || null,
  };
}

/** The wire body: each stated value under the platform's key, the date `dd-MM-yyyy`. */
export function proposalBody(values: BylawProposal) {
  const stated = bylawParametersOf(values, values.currencyCode);
  const byKey = {
    entrance_fee: stated.entranceFee,
    exit_notice_days: stated.exitNoticeDays,
    dormancy_months: stated.dormancyMonths,
    allowed_member_types: stated.allowedMemberTypes,
    minimum_share_capital: stated.minimumShareCapital,
    share_buildup_months: stated.shareBuildupMonths,
    dividend_basis: stated.dividendBasis,
    dividend_eligibility: stated.dividendEligibility,
    dividend_deducts_share_arrears: stated.dividendDeductsShareArrears,
    dividend_default_payout_route: stated.dividendDefaultPayoutRoute,
  };
  return {
    effective_from: toWireDate(values.effectiveFrom),
    parameters: Object.entries(byKey)
      .filter(([, value]) => value !== null)
      .map(([parameter_key, value]) => ({ parameter_key, value })),
  };
}

function flagText(flag: boolean | null) {
  if (flag === null) return '';
  return flag ? 'true' : 'false';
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
    minimumShareCapital: current?.minimumShareCapital?.amount ?? '',
    shareBuildupMonths: current?.shareBuildupMonths?.toString() ?? '',
    dividendBasis: current?.dividendBasis ?? '',
    dividendEligibility: current?.dividendEligibility ?? '',
    dividendDeductsShareArrears: flagText(current?.dividendDeductsShareArrears ?? null),
    dividendDefaultPayoutRoute: current?.dividendDefaultPayoutRoute ?? '',
  };
}
