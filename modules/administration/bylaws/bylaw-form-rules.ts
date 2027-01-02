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
  EXCESS_ROUTES,
  INTEREST_BASES,
  INTEREST_ROUTES,
  INTEREST_SOURCES,
  MEMBER_TYPES,
  OBLIGATION_TYPES,
  PAYOUT_ROUTES,
  type BylawParameters,
  type ObligationType,
} from './bylaw-contract';

/**
 * The propose form's rules (`POST /api/v1/tenant/bylaws`, platform `BylawParameterCatalog`). The form
 * and the Server Action read the same bounds. A version is proposed whole: the membership values are
 * required, and a value about shares, dividends, payments, savings or loans left empty is one the version does not state.
 */

export const MAX_NOTICE_DAYS = 365;
export const MAX_DORMANCY_MONTHS = 120;
export const MAX_BUILDUP_MONTHS = 120;
export const MAX_WITHDRAWAL_NOTICE_DAYS = 90;
export const MAX_LOAN_MEMBERSHIP_MONTHS = 120;

/** The four places in the order a payment is used, each a field of its own. */
export const PRIORITY_FIELDS = ['paysFirst', 'paysSecond', 'paysThird', 'paysFourth'] as const;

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

/** Above 0 and up to 100, with 6 decimals at most, as the platform takes it. */
const upToHundred = (value: string) =>
  /^\d{1,3}(\.\d{1,6})?$/.test(value) && Number(value) > 0 && Number(value) <= 100;

const place = z.enum(['', ...OBLIGATION_TYPES]);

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
  paysFirst: place,
  paysSecond: place,
  paysThird: place,
  paysFourth: place,
  excessMoneyRoute: z.enum(['', ...EXCESS_ROUTES]),
  chequeBounceFee: optional((value) => AMOUNT.test(value), AMOUNT_MESSAGE),
  minimumMonthlyDeposit: optional((value) => AMOUNT.test(value), AMOUNT_MESSAGE),
  depositInterestBasis: z.enum(['', ...INTEREST_BASES]),
  depositInterestSource: z.enum(['', ...INTEREST_SOURCES]),
  depositInterestRoute: z.enum(['', ...INTEREST_ROUTES]),
  withdrawalNoticeAbove: optional((value) => AMOUNT.test(value), AMOUNT_MESSAGE),
  withdrawalNoticeDays: optional(
    (value) =>
      /^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= MAX_WITHDRAWAL_NOTICE_DAYS,
    `Enter a whole number from 1 to ${MAX_WITHDRAWAL_NOTICE_DAYS}, or leave both empty.`,
  ),
  loanDepositMultiple: optional(
    upToHundred,
    'Enter a number above 0 and up to 100, such as 3, or leave it empty.',
  ),
  loanMinimumNetPayPercent: optional(
    upToHundred,
    'Enter a percentage above 0 and up to 100, such as 33.33, or leave it empty.',
  ),
  loanMinimumMembershipMonths: optional(
    (value) =>
      /^\d{1,3}$/.test(value) && Number(value) >= 1 && Number(value) <= MAX_LOAN_MEMBERSHIP_MONTHS,
    `Enter a whole number from 1 to ${MAX_LOAN_MEMBERSHIP_MONTHS}, or leave it empty.`,
  ),
  loanMinimumShareCapital: optional((value) => AMOUNT.test(value), AMOUNT_MESSAGE),
});

export type BylawFormValues = z.infer<typeof formFields>;

const AMOUNT_FIELDS = [
  'entranceFee',
  'minimumShareCapital',
  'chequeBounceFee',
  'minimumMonthlyDeposit',
  'withdrawalNoticeAbove',
  'loanMinimumShareCapital',
] as const;

/** The two halves of the notice rule, which mean nothing without each other. */
export const NOTICE_FIELDS = ['withdrawalNoticeAbove', 'withdrawalNoticeDays'] as const;

/** An amount takes the decimals its currency has; zeros past them carry no value. */
function checkAmounts(
  values: Record<(typeof AMOUNT_FIELDS)[number], string>,
  currencyCode: string,
  ctx: z.RefinementCtx,
): void {
  if (!CURRENCY.test(currencyCode)) return;
  const digits = currencyFractionDigits(currencyCode);
  for (const name of AMOUNT_FIELDS) {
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

type Priority = Record<(typeof PRIORITY_FIELDS)[number], ObligationType | ''>;

/** The whole order or none: the platform takes each kind once, so nothing is left out unnoticed. */
function checkPriority(values: Priority, ctx: z.RefinementCtx): void {
  const places = PRIORITY_FIELDS.map((name) => values[name]);
  if (places.every((type) => type === '')) return;
  PRIORITY_FIELDS.forEach((name, index) => {
    const type = values[name];
    const repeated = type !== '' && places.indexOf(type) < index;
    if (type !== '' && !repeated) return;
    ctx.addIssue({
      code: 'custom',
      path: [name],
      message: repeated
        ? 'This is chosen already. Choose each one once.'
        : 'Choose one, or set all four to "Not stated".',
    });
  });
}

function checkNotice(
  values: Record<(typeof NOTICE_FIELDS)[number], string>,
  ctx: z.RefinementCtx,
): void {
  const missing = NOTICE_FIELDS.filter((name) => values[name].trim() === '');
  const [name] = missing;
  if (!name || missing.length === NOTICE_FIELDS.length) return;
  ctx.addIssue({
    code: 'custom',
    path: [name],
    message:
      name === 'withdrawalNoticeDays'
        ? 'Enter how many days of notice, or leave the amount empty too.'
        : 'Enter the amount above which notice is given, or leave the days empty too.',
  });
}

export function bylawFormSchema(currencyCode: string) {
  return formFields.superRefine((values, ctx) => {
    checkAmounts(values, currencyCode, ctx);
    checkPriority(values, ctx);
    checkNotice(values, ctx);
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
    checkPriority(values, ctx);
    checkNotice(values, ctx);
  });

export type BylawProposal = z.output<typeof bylawProposalSchema>;

/** An optional amount as typed; empty is not stated. */
function moneyOf(typed: string, currency: string) {
  const amount = typed.trim();
  return amount === '' ? null : { amount, currency };
}

/** A checked form's values as a version holds them; an empty optional one is not stated. */
export function bylawParametersOf(
  values: Omit<BylawFormValues, 'effectiveFrom'>,
  currencyCode: string,
): BylawParameters {
  const priority = PRIORITY_FIELDS.map((name) => values[name]).filter((type) => type !== '');
  return {
    entranceFee: { amount: values.entranceFee.trim(), currency: currencyCode },
    exitNoticeDays: Number(values.exitNoticeDays),
    dormancyMonths: Number(values.dormancyMonths),
    allowedMemberTypes: values.allowedMemberTypes,
    minimumShareCapital: moneyOf(values.minimumShareCapital, currencyCode),
    shareBuildupMonths:
      values.shareBuildupMonths.trim() === '' ? null : Number(values.shareBuildupMonths),
    dividendBasis: values.dividendBasis || null,
    dividendEligibility: values.dividendEligibility || null,
    dividendDeductsShareArrears:
      values.dividendDeductsShareArrears === ''
        ? null
        : values.dividendDeductsShareArrears === 'true',
    dividendDefaultPayoutRoute: values.dividendDefaultPayoutRoute || null,
    paymentAllocationPriority: priority.length > 0 ? priority : null,
    excessMoneyRoute: values.excessMoneyRoute || null,
    chequeBounceFee: moneyOf(values.chequeBounceFee, currencyCode),
    minimumMonthlyDeposit: moneyOf(values.minimumMonthlyDeposit, currencyCode),
    depositInterestBasis: values.depositInterestBasis || null,
    depositInterestSource: values.depositInterestSource || null,
    depositInterestRoute: values.depositInterestRoute || null,
    withdrawalNoticeAbove: moneyOf(values.withdrawalNoticeAbove, currencyCode),
    withdrawalNoticeDays:
      values.withdrawalNoticeDays.trim() === '' ? null : Number(values.withdrawalNoticeDays),
    loanDepositMultiple: values.loanDepositMultiple.trim() || null,
    loanMinimumNetPayPercent: values.loanMinimumNetPayPercent.trim() || null,
    loanMinimumMembershipMonths:
      values.loanMinimumMembershipMonths.trim() === ''
        ? null
        : Number(values.loanMinimumMembershipMonths),
    loanMinimumShareCapital: moneyOf(values.loanMinimumShareCapital, currencyCode),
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
    payment_allocation_priority: stated.paymentAllocationPriority,
    excess_money_route: stated.excessMoneyRoute,
    cheque_bounce_fee: stated.chequeBounceFee,
    minimum_monthly_deposit: stated.minimumMonthlyDeposit,
    deposit_interest_basis: stated.depositInterestBasis,
    deposit_interest_source: stated.depositInterestSource,
    deposit_interest_default_route: stated.depositInterestRoute,
    withdrawal_notice_above: stated.withdrawalNoticeAbove,
    withdrawal_notice_days: stated.withdrawalNoticeDays,
    loan_deposit_multiple: stated.loanDepositMultiple,
    loan_minimum_net_pay_percent: stated.loanMinimumNetPayPercent,
    loan_minimum_membership_months: stated.loanMinimumMembershipMonths,
    loan_minimum_share_capital: stated.loanMinimumShareCapital,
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
  const [paysFirst = '', paysSecond = '', paysThird = '', paysFourth = ''] =
    current?.paymentAllocationPriority ?? [];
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
    paysFirst,
    paysSecond,
    paysThird,
    paysFourth,
    excessMoneyRoute: current?.excessMoneyRoute ?? '',
    chequeBounceFee: current?.chequeBounceFee?.amount ?? '',
    minimumMonthlyDeposit: current?.minimumMonthlyDeposit?.amount ?? '',
    depositInterestBasis: current?.depositInterestBasis ?? '',
    depositInterestSource: current?.depositInterestSource ?? '',
    depositInterestRoute: current?.depositInterestRoute ?? '',
    withdrawalNoticeAbove: current?.withdrawalNoticeAbove?.amount ?? '',
    withdrawalNoticeDays: current?.withdrawalNoticeDays?.toString() ?? '',
    loanDepositMultiple: current?.loanDepositMultiple ?? '',
    loanMinimumNetPayPercent: current?.loanMinimumNetPayPercent ?? '',
    loanMinimumMembershipMonths: current?.loanMinimumMembershipMonths?.toString() ?? '',
    loanMinimumShareCapital: current?.loanMinimumShareCapital?.amount ?? '',
  };
}
