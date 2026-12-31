import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import type { DepositFamily } from '../families';

/**
 * The institution's deposit products and the versions of their rules (platform #587, ADR 0068 D3).
 * Both families answer the same shape; savings adds what only savings have. Money and rates are
 * decimal strings, never numbers.
 */

export const SAVINGS_TYPES = [
  'ORDINARY',
  'TARGET',
  'CHILDREN',
  'HOLIDAY',
  'FIXED',
  'CALL',
] as const;
export const PRODUCT_TYPES = ['MEMBER_DEPOSIT', ...SAVINGS_TYPES] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];

export const DAY_COUNTS = ['ACTUAL_365', 'ACTUAL_360', 'ACTUAL_ACTUAL'] as const;
export type DayCount = (typeof DAY_COUNTS)[number];

export const INTEREST_PAYMENTS = ['NONE', 'MONTHLY', 'QUARTERLY', 'YEARLY', 'AT_MATURITY'] as const;
export type InterestPayment = (typeof INTEREST_PAYMENTS)[number];

export const TIER_METHODS = ['WHOLE', 'SLICE'] as const;
export type TierMethod = (typeof TIER_METHODS)[number];

export const depositProductSchema = z
  .object({
    id: uuidSchema,
    code: z.string(),
    name: z.string(),
    product_type: z.enum(PRODUCT_TYPES),
    currency_code: z.string().regex(/^[A-Z]{3}$/),
  })
  .transform((product) => ({
    id: product.id,
    code: product.code,
    name: product.name,
    type: product.product_type,
    currencyCode: product.currency_code,
  }));

export type DepositProduct = z.output<typeof depositProductSchema>;

export const depositProductPageSchema = pageSchema(depositProductSchema);

const versionShape = {
  id: uuidSchema,
  version_number: z.number().int(),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED']),
  effective_from: businessDateSchema,
  effective_to: businessDateSchema.nullable(),
  currency_code: z.string(),
  day_count: z.enum(DAY_COUNTS),
  minimum_interest_balance: z.string(),
  mapping_set_id: uuidSchema,
  proposed_by: uuidSchema,
  proposed_at: instantSchema,
  decided_by: uuidSchema.nullable(),
  decided_at: instantSchema.nullable(),
  decision_reason: z.string().nullable(),
};
type Version = z.output<z.ZodObject<typeof versionShape>>;

const common = (version: Version) => ({
  id: version.id,
  versionNumber: version.version_number,
  status: version.status,
  effectiveFrom: version.effective_from,
  effectiveTo: version.effective_to,
  currencyCode: version.currency_code,
  dayCount: version.day_count,
  minimumInterestBalance: version.minimum_interest_balance,
  mappingSetId: version.mapping_set_id,
  proposedBy: version.proposed_by,
  proposedAt: version.proposed_at,
  decidedBy: version.decided_by,
  decidedAt: version.decided_at,
  decisionReason: version.decision_reason,
});

/** What only a savings product states: member deposits earn what is declared once a year. */
export interface SavingsRules {
  interestPayment: InterestPayment;
  /** Ascending, the first from zero; empty when the product pays no interest. */
  rateTiers: { from: string; rate: string }[];
  tierMethod: TierMethod | null;
  minimumBalance: string;
  withdrawalLimitCount: number | null;
  withdrawalsFrom: number | null;
  withdrawalsTo: number | null;
  /** A charge left out is free. */
  charges: Record<'withdrawal' | 'monthly' | 'belowMinimum', string | null> | null;
  dormancyMonths: number | null;
  termMonthsMin: number | null;
  termMonthsMax: number | null;
  callNoticeDays: number | null;
  earlyInterestPercent: string | null;
}

/** One version of a product's rules. */
export type ProductRules = ReturnType<typeof common> & {
  productId: string;
  savings: SavingsRules | null;
};

const bosaVersionSchema = z
  .object({ ...versionShape, bosa_product_id: uuidSchema })
  .transform((version): ProductRules => ({
    ...common(version),
    productId: version.bosa_product_id,
    savings: null,
  }));

const month = z.number().int().min(1).max(12).nullable();
const count = z.number().int().nullable();

const savingsVersionSchema = z
  .object({
    ...versionShape,
    savings_product_id: uuidSchema,
    interest_payment: z.enum(INTEREST_PAYMENTS),
    rate_tiers: z.array(z.object({ from: z.string(), rate: z.string() })),
    tier_method: z.enum(TIER_METHODS).nullable(),
    minimum_balance: z.string(),
    withdrawal_limit_count: count,
    withdrawals_from: month,
    withdrawals_to: month,
    charges: z
      .object({
        withdrawal: z.string().nullable(),
        monthly: z.string().nullable(),
        below_minimum: z.string().nullable(),
      })
      .nullable(),
    dormancy_months: count,
    term_months_min: count,
    term_months_max: count,
    call_notice_days: count,
    early_interest_percent: z.string().nullable(),
  })
  .transform((version): ProductRules => ({
    ...common(version),
    productId: version.savings_product_id,
    savings: {
      interestPayment: version.interest_payment,
      rateTiers: version.rate_tiers,
      tierMethod: version.tier_method,
      minimumBalance: version.minimum_balance,
      withdrawalLimitCount: version.withdrawal_limit_count,
      withdrawalsFrom: version.withdrawals_from,
      withdrawalsTo: version.withdrawals_to,
      charges: version.charges && {
        withdrawal: version.charges.withdrawal,
        monthly: version.charges.monthly,
        belowMinimum: version.charges.below_minimum,
      },
      dormancyMonths: version.dormancy_months,
      termMonthsMin: version.term_months_min,
      termMonthsMax: version.term_months_max,
      callNoticeDays: version.call_notice_days,
      earlyInterestPercent: version.early_interest_percent,
    },
  }));

export const productRulesSchema: Record<DepositFamily, z.ZodType<ProductRules>> = {
  savings: savingsVersionSchema,
  bosa: bosaVersionSchema,
};

export const productRulesPageSchema = {
  savings: pageSchema(savingsVersionSchema),
  bosa: pageSchema(bosaVersionSchema),
};
