import { z } from 'zod';
import {
  compareAmounts,
  currencyFractionDigits,
  fractionDigitsOf,
  isPositiveAmount,
  trimTrailingZeros,
} from '@/lib/accounting/money';
import { toWireDate } from '@/lib/accounting/wire-date';
import { UUID_PATTERN } from '@/lib/api/wire';
import type { DepositFamily } from '../families';
import {
  DAY_COUNTS,
  INTEREST_PAYMENTS,
  SAVINGS_TYPES,
  TIER_METHODS,
  type ProductRules,
  type ProductType,
  type SavingsRules,
} from './deposit-product-contract';
import { isTerm, type RulesView } from './deposit-product-rules';

/** The two forms' rules, read by the form and by its Server Action (platform
 * `DepositProductService`, `DepositTermsRules`). */

export const CODE_MAX = 20;
export const NAME_MAX = 200;
export const TIERS_MAX = 20;
const TERM_MONTHS_MAX = 120;

const nameField = z
  .string()
  .trim()
  .min(1, "Enter the product's name.")
  .max(NAME_MAX, `Keep the name to ${NAME_MAX} characters.`);
const codeField = z
  .string()
  .transform((value) => value.trim().toUpperCase())
  .pipe(
    z
      .string()
      .min(1, { error: "Enter the product's code.", abort: true })
      .max(CODE_MAX, `Keep the code to ${CODE_MAX} characters.`)
      .regex(/^[A-Z][A-Z0-9_]*$/, 'Start with a letter, then use letters, digits and _ only.'),
  );

/** A member deposit product has one type, so only savings ask for it. */
export const productFormSchema = (family: DepositFamily) =>
  z.object({
    name: nameField,
    code: codeField,
    productType:
      family === 'bosa'
        ? z.string().transform((): ProductType => 'MEMBER_DEPOSIT')
        : z.enum(SAVINGS_TYPES, 'Choose the kind of savings.'),
  });
export interface ProductFormValues {
  name: string;
  code: string;
  productType: string;
}

const text = z.string().trim();

const shape = {
  effectiveFrom: text,
  dayCount: text,
  mappingSetId: text,
  interestPayment: text,
  tierMethod: text,
  tiers: z.array(z.object({ from: text, rate: text })),
  minimumInterestBalance: text,
  minimumBalance: text,
  withdrawalLimitCount: text,
  withdrawalCharge: text,
  monthlyCharge: text,
  belowMinimumCharge: text,
  dormancyMonths: text,
  withdrawalsFrom: text,
  withdrawalsTo: text,
  termMonthsMin: text,
  termMonthsMax: text,
  callNoticeDays: text,
  earlyInterestPercent: text,
};
/** What the form holds while it is filled in: a choice not made yet is ''. */
export type RulesFormValues = z.output<z.ZodObject<typeof shape>>;
type Field = keyof RulesFormValues;

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const WHOLE = /^\d{1,4}$/;
const decimals = (value: string) => fractionDigitsOf(trimTrailingZeros(value));

function amountProblem(value: string, currencyCode: string): string | null {
  if (!AMOUNT.test(value)) return 'Enter an amount, such as 100.';
  const digits = currencyFractionDigits(currencyCode);
  if (decimals(value) <= digits) return null;
  return digits === 0
    ? `${currencyCode} has no decimals. Enter a whole amount.`
    : `Use at most ${digits} decimals for ${currencyCode}.`;
}

function percentProblem(value: string, digits: number): string | null {
  if (!AMOUNT.test(value) || compareAmounts(value, '100') === 1) {
    return 'Enter a percentage from 0 to 100.';
  }
  return decimals(value) > digits ? `Use at most ${digits} decimals.` : null;
}

const countProblem = (value: string, most: number): string | null =>
  WHOLE.test(value) && Number(value) >= 1 && Number(value) <= most
    ? null
    : `Enter a whole number from 1 to ${most}.`;

/**
 * A product's whole rules as the form holds them. Every rule is checked in one place, so each step's
 * problems show whatever the steps after it still lack.
 */
export function rulesFormSchema(type: ProductType, currencyCode: string) {
  return z.object(shape).superRefine((values, context) => {
    const report = (path: (string | number)[], message: string | null) => {
      if (message !== null) context.addIssue({ code: 'custom', path, message });
    };
    const amount = (field: Field, value: string) => {
      report([field], amountProblem(value, currencyCode));
    };
    /** A charge or a least balance may be left out, which is none. */
    const optionalAmount = (field: Field, value: string) => {
      if (value !== '') amount(field, value);
    };

    if (!/^\d{4}-\d{2}-\d{2}$/.test(values.effectiveFrom)) {
      report(['effectiveFrom'], 'Choose the start date.');
    }
    if (!UUID_PATTERN.test(values.mappingSetId)) {
      report(['mappingSetId'], 'Choose the account mapping set.');
    }
    const earns = type === 'MEMBER_DEPOSIT' || values.interestPayment !== 'NONE';
    if (!isOneOf(DAY_COUNTS, values.dayCount)) {
      report(['dayCount'], 'Choose how the days are counted.');
    }
    if (earns) optionalAmount('minimumInterestBalance', values.minimumInterestBalance);
    if (type === 'MEMBER_DEPOSIT') return;

    if (!isTerm(type) && !isOneOf(PAYMENT_CHOICES, values.interestPayment)) {
      report(['interestPayment'], 'Choose when interest is paid.');
    }
    if (earns) checkTiers(values, currencyCode, report);

    if (isTerm(type)) {
      report(['earlyInterestPercent'], percentProblem(values.earlyInterestPercent, 2));
      if (type === 'CALL') {
        report(['callNoticeDays'], countProblem(values.callNoticeDays, 365));
        return;
      }
      const least = countProblem(values.termMonthsMin, TERM_MONTHS_MAX);
      const most = countProblem(values.termMonthsMax, TERM_MONTHS_MAX);
      report(['termMonthsMin'], least);
      report(
        ['termMonthsMax'],
        most ??
          (least === null && Number(values.termMonthsMax) < Number(values.termMonthsMin)
            ? 'The longest is at least the shortest.'
            : null),
      );
      return;
    }

    optionalAmount('minimumBalance', values.minimumBalance);
    if (values.withdrawalLimitCount !== '') {
      report(['withdrawalLimitCount'], countProblem(values.withdrawalLimitCount, 999));
    }
    optionalAmount('withdrawalCharge', values.withdrawalCharge);
    optionalAmount('monthlyCharge', values.monthlyCharge);
    optionalAmount('belowMinimumCharge', values.belowMinimumCharge);
    report(['dormancyMonths'], countProblem(values.dormancyMonths, 120));
    if (type === 'HOLIDAY') {
      if (values.withdrawalsFrom !== '' && values.withdrawalsTo === '') {
        report(['withdrawalsTo'], 'Choose the last month too.');
      }
      if (values.withdrawalsTo !== '' && values.withdrawalsFrom === '') {
        report(['withdrawalsFrom'], 'Choose the first month too.');
      }
    }
  });
}

const isOneOf = (values: readonly string[], value: string) => values.includes(value);

/** What savings that aren't a fixed or call deposit can choose. */
export const PAYMENT_CHOICES = INTEREST_PAYMENTS.filter((payment) => payment !== 'AT_MATURITY');

function checkTiers(
  { tiers, tierMethod }: RulesFormValues,
  currencyCode: string,
  report: (path: (string | number)[], message: string | null) => void,
) {
  if (tiers.length === 0) report(['tiers'], 'Add a rate.');
  if (tiers.length > 1 && !isOneOf(TIER_METHODS, tierMethod)) {
    report(['tierMethod'], 'Choose what a higher rate applies to.');
  }
  tiers.forEach(({ from, rate }, index) => {
    report(['tiers', index, 'rate'], percentProblem(rate, 6));
    // The first step always starts at zero, and the form doesn't ask for it.
    if (index === 0) return;
    const problem = amountProblem(from, currencyCode);
    const previous = index === 1 ? '0' : (tiers[index - 1]?.from ?? '');
    report(
      ['tiers', index, 'from'],
      problem ??
        (AMOUNT.test(previous) && compareAmounts(from, previous) !== 1
          ? 'Enter more than the step before it.'
          : null),
    );
  });
}

const amountOrZero = (value: string) => (value === '' ? '0' : value);
/** The platform takes no charge of zero: it is left out. */
const chargeOrNull = (value: string) => (value !== '' && isPositiveAmount(value) ? value : null);
const countOrNull = (value: string) => (value === '' ? null : Number(value));

/** The rules the values state, for the review and for the wire. Call it with checked values only. */
export function statedRules(
  values: RulesFormValues,
  type: ProductType,
  currencyCode: string,
): RulesView {
  const base = {
    dayCount: values.dayCount as RulesView['dayCount'],
    currencyCode,
    mappingSetId: values.mappingSetId,
  };
  const minimumInterestBalance = amountOrZero(values.minimumInterestBalance);
  if (type === 'MEMBER_DEPOSIT') return { ...base, minimumInterestBalance, savings: null };
  const term = isTerm(type);
  const interestPayment = (
    term ? 'AT_MATURITY' : values.interestPayment
  ) as SavingsRules['interestPayment'];
  const earns = interestPayment !== 'NONE';
  const charges = {
    withdrawal: chargeOrNull(values.withdrawalCharge),
    monthly: chargeOrNull(values.monthlyCharge),
    belowMinimum: chargeOrNull(values.belowMinimumCharge),
  };
  return {
    ...base,
    minimumInterestBalance: earns ? minimumInterestBalance : '0',
    savings: {
      interestPayment,
      rateTiers: earns
        ? values.tiers.map(({ from, rate }, index) => ({ from: index === 0 ? '0' : from, rate }))
        : [],
      // With one rate both methods come to the same.
      tierMethod: !earns
        ? null
        : values.tiers.length > 1
          ? (values.tierMethod as SavingsRules['tierMethod'])
          : 'WHOLE',
      minimumBalance: term ? '0' : amountOrZero(values.minimumBalance),
      withdrawalLimitCount: term ? null : countOrNull(values.withdrawalLimitCount),
      withdrawalsFrom: type === 'HOLIDAY' ? countOrNull(values.withdrawalsFrom) : null,
      withdrawalsTo: type === 'HOLIDAY' ? countOrNull(values.withdrawalsTo) : null,
      charges: !term && Object.values(charges).some((charge) => charge !== null) ? charges : null,
      dormancyMonths: term ? null : countOrNull(values.dormancyMonths),
      termMonthsMin: type === 'FIXED' ? countOrNull(values.termMonthsMin) : null,
      termMonthsMax: type === 'FIXED' ? countOrNull(values.termMonthsMax) : null,
      callNoticeDays: type === 'CALL' ? countOrNull(values.callNoticeDays) : null,
      earlyInterestPercent: term ? values.earlyInterestPercent : null,
    },
  };
}

/** The wire's rules. What a kind of savings doesn't have is left out. */
export function rulesBody(values: RulesFormValues, type: ProductType, currencyCode: string) {
  const { savings, ...rules } = statedRules(values, type, currencyCode);
  const body = {
    effective_from: toWireDate(values.effectiveFrom),
    day_count: rules.dayCount,
    minimum_interest_balance: rules.minimumInterestBalance,
    mapping_set_id: rules.mappingSetId,
  };
  if (savings === null) return body;
  const optional = {
    tier_method: savings.tierMethod,
    withdrawal_limit_count: savings.withdrawalLimitCount,
    withdrawals_from: savings.withdrawalsFrom,
    withdrawals_to: savings.withdrawalsTo,
    charges: savings.charges && {
      withdrawal: savings.charges.withdrawal ?? undefined,
      monthly: savings.charges.monthly ?? undefined,
      below_minimum: savings.charges.belowMinimum ?? undefined,
    },
    dormancy_months: savings.dormancyMonths,
    term_months_min: savings.termMonthsMin,
    term_months_max: savings.termMonthsMax,
    call_notice_days: savings.callNoticeDays,
    early_interest_percent: savings.earlyInterestPercent,
  };
  return {
    ...body,
    interest_payment: savings.interestPayment,
    rate_tiers: savings.rateTiers,
    minimum_balance: savings.minimumBalance,
    ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== null)),
  };
}

const plain = (amount: string | null | undefined) =>
  amount && isPositiveAmount(amount) ? trimTrailingZeros(amount) : '';
const digits = (count: number | null | undefined) => (count == null ? '' : String(count));

/** A new version usually changes one rule of the approved one. Its start is its own, so it is never
 * copied. */
export function rulesDefaults(
  approved: ProductRules | null,
  offeredMappingSets: readonly string[],
): RulesFormValues {
  const savings = approved?.savings ?? null;
  const set = approved?.mappingSetId ?? '';
  const tiers = (savings?.rateTiers ?? []).map(({ from, rate }) => ({
    from: trimTrailingZeros(from),
    rate: trimTrailingZeros(rate),
  }));
  return {
    effectiveFrom: '',
    dayCount: approved?.dayCount ?? 'ACTUAL_365',
    mappingSetId: offeredMappingSets.includes(set) ? set : '',
    interestPayment: savings?.interestPayment ?? '',
    tierMethod: savings?.tierMethod ?? '',
    tiers: tiers.length > 0 ? tiers : [{ from: '0', rate: '' }],
    minimumInterestBalance: plain(approved?.minimumInterestBalance),
    minimumBalance: plain(savings?.minimumBalance),
    withdrawalLimitCount: digits(savings?.withdrawalLimitCount),
    withdrawalCharge: plain(savings?.charges?.withdrawal),
    monthlyCharge: plain(savings?.charges?.monthly),
    belowMinimumCharge: plain(savings?.charges?.belowMinimum),
    dormancyMonths: digits(savings?.dormancyMonths),
    withdrawalsFrom: digits(savings?.withdrawalsFrom),
    withdrawalsTo: digits(savings?.withdrawalsTo),
    termMonthsMin: digits(savings?.termMonthsMin),
    termMonthsMax: digits(savings?.termMonthsMax),
    callNoticeDays: digits(savings?.callNoticeDays),
    earlyInterestPercent: savings?.earlyInterestPercent
      ? trimTrailingZeros(savings.earlyInterestPercent)
      : '',
  };
}
