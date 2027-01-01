import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The institution's by-laws (`GET /api/v1/tenant/bylaws`, platform #534, ADR 0062 D6). Each version
 * states the four membership values, and any of the six about shares and dividends (ADR 0064) and the
 * three about payments (ADR 0067) and the six about deposits and savings (ADR 0068): one not stated is `null` here. Money is a decimal string in the
 * functional currency, never a number; dates are `dd-MM-yyyy`; instants are ISO-8601 with their offset.
 */

export const BYLAW_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
  'SUPERSEDED',
] as const;
export const MEMBER_TYPES = ['INDIVIDUAL', 'JOINT', 'GROUP', 'CORPORATE'] as const;

export const DIVIDEND_BASES = ['YEAR_END_BALANCE', 'WEIGHTED_AVERAGE'] as const;
export const DIVIDEND_ELIGIBILITIES = ['HOLDER_AT_YEAR_END', 'HELD_DURING_YEAR'] as const;
export const PAYOUT_ROUTES = ['SAVINGS', 'CASH', 'REINVEST', 'PAYABLE'] as const;

/** What a member's money can pay (platform `ObligationType`), in the order used when none is stated. */
export const OBLIGATION_TYPES = ['FEE', 'LOAN', 'SHARES', 'DEPOSIT'] as const;
export const EXCESS_ROUTES = ['PAYABLE', 'SAVINGS'] as const;

export const INTEREST_BASES = DIVIDEND_BASES;
export const INTEREST_SOURCES = ['EXPENSE', 'SURPLUS'] as const;
export const INTEREST_ROUTES = ['DEPOSITS', 'SAVINGS', 'CASH', 'PAYABLE'] as const;

export type ObligationType = (typeof OBLIGATION_TYPES)[number];
export type BylawStatus = (typeof BYLAW_STATUSES)[number];
export type MemberType = (typeof MEMBER_TYPES)[number];

const moneySchema = z.object({
  amount: z.string().regex(/^\d+(\.\d+)?$/),
  currency: z.string().regex(/^[A-Z]{3}$/),
});

const parametersSchema = z
  .object({
    entrance_fee: moneySchema,
    exit_notice_days: z.number().int(),
    dormancy_months: z.number().int(),
    allowed_member_types: z.array(z.enum(MEMBER_TYPES)).min(1),
    minimum_share_capital: moneySchema.optional(),
    share_buildup_months: z.number().int().optional(),
    dividend_basis: z.enum(DIVIDEND_BASES).optional(),
    dividend_eligibility: z.enum(DIVIDEND_ELIGIBILITIES).optional(),
    dividend_deducts_share_arrears: z.boolean().optional(),
    dividend_default_payout_route: z.enum(PAYOUT_ROUTES).optional(),
    payment_allocation_priority: z.array(z.enum(OBLIGATION_TYPES)).optional(),
    excess_money_route: z.enum(EXCESS_ROUTES).optional(),
    cheque_bounce_fee: moneySchema.optional(),
    minimum_monthly_deposit: moneySchema.optional(),
    deposit_interest_basis: z.enum(INTEREST_BASES).optional(),
    deposit_interest_source: z.enum(INTEREST_SOURCES).optional(),
    deposit_interest_default_route: z.enum(INTEREST_ROUTES).optional(),
    withdrawal_notice_above: moneySchema.optional(),
    withdrawal_notice_days: z.number().int().optional(),
    // Decimal strings, as amounts are, so that no reader rounds them.
    loan_deposit_multiple: z.string().optional(),
    loan_minimum_net_pay_percent: z.string().optional(),
    loan_minimum_membership_months: z.number().int().optional(),
    loan_minimum_share_capital: moneySchema.optional(),
  })
  .transform((values) => ({
    entranceFee: values.entrance_fee,
    exitNoticeDays: values.exit_notice_days,
    dormancyMonths: values.dormancy_months,
    allowedMemberTypes: values.allowed_member_types,
    minimumShareCapital: values.minimum_share_capital ?? null,
    shareBuildupMonths: values.share_buildup_months ?? null,
    dividendBasis: values.dividend_basis ?? null,
    dividendEligibility: values.dividend_eligibility ?? null,
    dividendDeductsShareArrears: values.dividend_deducts_share_arrears ?? null,
    dividendDefaultPayoutRoute: values.dividend_default_payout_route ?? null,
    paymentAllocationPriority: values.payment_allocation_priority ?? null,
    excessMoneyRoute: values.excess_money_route ?? null,
    chequeBounceFee: values.cheque_bounce_fee ?? null,
    minimumMonthlyDeposit: values.minimum_monthly_deposit ?? null,
    depositInterestBasis: values.deposit_interest_basis ?? null,
    depositInterestSource: values.deposit_interest_source ?? null,
    depositInterestRoute: values.deposit_interest_default_route ?? null,
    withdrawalNoticeAbove: values.withdrawal_notice_above ?? null,
    withdrawalNoticeDays: values.withdrawal_notice_days ?? null,
    loanDepositMultiple: values.loan_deposit_multiple ?? null,
    loanMinimumNetPayPercent: values.loan_minimum_net_pay_percent ?? null,
    loanMinimumMembershipMonths: values.loan_minimum_membership_months ?? null,
    loanMinimumShareCapital: values.loan_minimum_share_capital ?? null,
  }));

/** A value looser than the law, and the limit the platform applies in its place (ADR 0062 P13). */
const breachSchema = z
  .object({
    parameter: z.string(),
    stated: z.number().int(),
    legal_limit: z.number().int(),
    limit_kind: z.enum(['MAXIMUM', 'MINIMUM']),
  })
  .transform((breach) => ({
    parameter: breach.parameter,
    stated: breach.stated,
    legalLimit: breach.legal_limit,
    limitKind: breach.limit_kind,
  }));

export type BylawLimitBreach = z.output<typeof breachSchema>;

export type BylawParameters = z.output<typeof parametersSchema>;

export const bylawVersionSchema = z
  .object({
    id: uuidSchema,
    version_number: z.number().int(),
    status: z.enum(BYLAW_STATUSES),
    effective_from: businessDateSchema,
    effective_to: businessDateSchema.nullable(),
    parameters: parametersSchema,
    // A platform older than the limits (pull request 814) sends none.
    legal_limit_breaches: z.array(breachSchema).default([]),
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    row_version: z.number().int(),
  })
  .transform((version) => ({
    id: version.id,
    versionNumber: version.version_number,
    status: version.status,
    effectiveFrom: version.effective_from,
    effectiveTo: version.effective_to,
    parameters: version.parameters,
    legalLimitBreaches: version.legal_limit_breaches,
    proposedBy: version.proposed_by,
    proposedAt: version.proposed_at,
    decidedBy: version.decided_by,
    decidedAt: version.decided_at,
    decisionReason: version.decision_reason,
    rowVersion: version.row_version,
  }));

export type BylawVersion = z.output<typeof bylawVersionSchema>;

export const bylawPageSchema = pageSchema(bylawVersionSchema);
