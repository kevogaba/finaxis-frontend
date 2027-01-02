import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The institution's loan products and the versions of their rules (platform #605, ADR 0069 N1). A
 * product is a code and a name; its versions state everything a loan does. Money and rates are
 * decimal strings, never numbers.
 */

export const METHODS = ['REDUCING_ANNUITY', 'REDUCING_EQUAL_PRINCIPAL', 'FLAT', 'BULLET'] as const;
export type Method = (typeof METHODS)[number];

export const LATE_INTERESTS = ['ACTUAL_BALANCE', 'AS_SCHEDULED'] as const;
export type LateInterest = (typeof LATE_INTERESTS)[number];

export const DAY_COUNTS = ['ACTUAL_365', 'ACTUAL_360', 'ACTUAL_ACTUAL', 'THIRTY_360'] as const;
export type DayCount = (typeof DAY_COUNTS)[number];

export const FREQUENCIES = ['WEEKLY', 'FORTNIGHTLY', 'MONTHLY', 'QUARTERLY'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const COMPONENTS = ['PENALTY', 'FEE', 'INTEREST', 'PRINCIPAL'] as const;
export type Component = (typeof COMPONENTS)[number];

export const PREPAYMENTS = ['REDUCE_TERM', 'REDUCE_INSTALMENT'] as const;
export type Prepayment = (typeof PREPAYMENTS)[number];

export const RULE_TYPES = [
  'DEPOSIT_MULTIPLE',
  'NET_PAY',
  'TENURE',
  'SHARES',
  'EXISTING_LOANS',
] as const;
export type RuleType = (typeof RULE_TYPES)[number];

/** What an application goes through before somebody decides, in the order the form states it. */
export const ROUTE_STAGES = [
  'APPRAISAL',
  'EMPLOYER_CONFIRMATION',
  'SECURITY_CONFIRMATION',
] as const;
export type RouteStage = (typeof ROUTE_STAGES)[number];

export const SECURITY_KINDS = ['DEPOSITS', 'GUARANTORS', 'COLLATERAL'] as const;
export type SecurityKind = (typeof SECURITY_KINDS)[number];

export const BASES = ['FLAT', 'PERCENT'] as const;
export type Basis = (typeof BASES)[number];

export const TIMINGS = ['DEDUCTED', 'CAPITALISED', 'PERIODIC', 'AT_PAYOFF'] as const;
export type Timing = (typeof TIMINGS)[number];

export const CHARGE_ROLES = ['FEES', 'INSURANCE_PAYABLE'] as const;
export type ChargeRole = (typeof CHARGE_ROLES)[number];

export const PENALTY_BASES = ['INSTALMENT', 'PRINCIPAL'] as const;
export type PenaltyBase = (typeof PENALTY_BASES)[number];

export const loanProductSchema = z
  .object({
    id: uuidSchema,
    code: z.string(),
    name: z.string(),
    currency_code: z.string().regex(/^[A-Z]{3}$/),
    version_in_force_id: uuidSchema.nullable(),
    pending_version_id: uuidSchema.nullable(),
  })
  .transform((product) => ({
    id: product.id,
    code: product.code,
    name: product.name,
    currencyCode: product.currency_code,
    inForceId: product.version_in_force_id,
    pendingId: product.pending_version_id,
  }));
export type LoanProduct = z.output<typeof loanProductSchema>;
export const loanProductPageSchema = pageSchema(loanProductSchema);

const count = z.number().int().nullable();
const chargeSchema = z
  .object({
    code: z.string(),
    name: z.string(),
    basis: z.enum(BASES),
    value: z.string(),
    minimum: z.string().nullable(),
    maximum: z.string().nullable(),
    timing: z.enum(TIMINGS),
    role: z.enum(CHARGE_ROLES).nullable(),
  })
  .transform((charge) => ({ ...charge, role: charge.role ?? 'FEES' }));
export type Charge = z.output<typeof chargeSchema>;

const termsSchema = z
  .object({
    effective_from: businessDateSchema,
    amount_min: z.string(),
    amount_max: z.string(),
    interest: z.object({
      method: z.enum(METHODS),
      annual_rate: z.string(),
      late_interest: z.enum(LATE_INTERESTS),
      day_count: z.enum(DAY_COUNTS),
    }),
    repayment: z.object({
      frequency: z.enum(FREQUENCIES),
      instalments_min: z.number().int(),
      instalments_max: z.number().int(),
      principal_grace: count,
      interest_grace: count,
      due_day: count,
      first_instalment_days: count,
      rounding_step: z.string(),
      allocation_order: z.array(z.enum(COMPONENTS)),
      prepayment_mode: z.enum(PREPAYMENTS),
    }),
    appraisal: z.object({
      rules: z.array(z.object({ type: z.enum(RULE_TYPES), limit: z.string() })).nullable(),
      route: z.array(z.enum(ROUTE_STAGES)),
      new_member_months: count,
    }),
    security: z
      .array(z.object({ kind: z.enum(SECURITY_KINDS), cover_percent: z.string() }))
      .nullable(),
    charges: z.array(chargeSchema).nullable(),
    penalty: z
      .object({
        basis: z.enum(BASES),
        value: z.string(),
        base: z.enum(PENALTY_BASES).nullable(),
        grace_days: count,
        monthly: z.boolean().nullable(),
        maximum: z.string().nullable(),
      })
      .nullable(),
    offer: z.object({ acceptance_methods: z.array(z.string()), days: z.number().int() }),
    top_up_allowed: z.boolean().nullable(),
    tranches_allowed: z.boolean().nullable(),
    authority_approval_reference: z.string().nullable(),
    mapping_set_id: uuidSchema,
    approval_policy_id: uuidSchema,
  })
  .transform((terms) => ({
    amountMin: terms.amount_min,
    amountMax: terms.amount_max,
    method: terms.interest.method,
    annualRate: terms.interest.annual_rate,
    lateInterest: terms.interest.late_interest,
    dayCount: terms.interest.day_count,
    frequency: terms.repayment.frequency,
    instalmentsMin: terms.repayment.instalments_min,
    instalmentsMax: terms.repayment.instalments_max,
    principalGrace: terms.repayment.principal_grace ?? 0,
    interestGrace: terms.repayment.interest_grace ?? 0,
    dueDay: terms.repayment.due_day,
    firstInstalmentDays: terms.repayment.first_instalment_days ?? 0,
    roundingStep: terms.repayment.rounding_step,
    allocationOrder: terms.repayment.allocation_order,
    prepayment: terms.repayment.prepayment_mode,
    checks: terms.appraisal.rules ?? [],
    route: terms.appraisal.route,
    newMemberMonths: terms.appraisal.new_member_months,
    security: (terms.security ?? []).map(({ kind, cover_percent }) => ({
      kind,
      coverPercent: cover_percent,
    })),
    charges: terms.charges ?? [],
    penalty: terms.penalty && {
      basis: terms.penalty.basis,
      value: terms.penalty.value,
      base: terms.penalty.base,
      graceDays: terms.penalty.grace_days ?? 0,
      monthly: terms.penalty.monthly ?? false,
      maximum: terms.penalty.maximum,
    },
    offerDays: terms.offer.days,
    topUpAllowed: terms.top_up_allowed ?? false,
    tranchesAllowed: terms.tranches_allowed ?? false,
    authorityReference: terms.authority_approval_reference,
    mappingSetId: terms.mapping_set_id,
    policyId: terms.approval_policy_id,
    effectiveFrom: terms.effective_from,
  }));

/** The rules of a version, without when they start: what the forms, the record and a comparison
 * say. */
export type LoanRules = Omit<z.output<typeof termsSchema>, 'effectiveFrom'>;

export const loanVersionSchema = z
  .object({
    id: uuidSchema,
    loan_product_id: uuidSchema,
    version_number: z.number().int(),
    currency_code: z.string().regex(/^[A-Z]{3}$/),
    terms: termsSchema,
    effective_to: businessDateSchema.nullable(),
    decision: z.object({
      status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED']),
      proposed_by: uuidSchema,
      proposed_at: instantSchema,
      decided_by: uuidSchema.nullable(),
      decided_at: instantSchema.nullable(),
      decision_reason: z.string().nullable(),
    }),
  })
  .transform(({ terms: { effectiveFrom, ...rules }, ...version }) => ({
    id: version.id,
    productId: version.loan_product_id,
    versionNumber: version.version_number,
    currencyCode: version.currency_code,
    effectiveFrom,
    effectiveTo: version.effective_to,
    rules: rules satisfies LoanRules,
    status: version.decision.status,
    proposedBy: version.decision.proposed_by,
    proposedAt: version.decision.proposed_at,
    decidedBy: version.decision.decided_by,
    decidedAt: version.decision.decided_at,
    decisionReason: version.decision.decision_reason,
  }));
export type LoanVersion = z.output<typeof loanVersionSchema>;
export const loanVersionPageSchema = pageSchema(loanVersionSchema);

export const quotedChargeSchema = z.object({
  code: z.string(),
  name: z.string(),
  timing: z.enum(TIMINGS),
  role: z.enum(CHARGE_ROLES),
  amount: z.string(),
});

/** What a loan would cost under a version's rules: nothing is stored. */
export const loanQuoteSchema = z
  .object({
    currency_code: z.string(),
    amount: z.string(),
    deducted_charges: z.string(),
    capitalised_charges: z.string(),
    net_payout: z.string(),
    principal: z.string(),
    total_interest: z.string(),
    total_instalment_charges: z.string(),
    total_payable: z.string(),
    effective_annual_rate: z.string(),
    charges: z.array(quotedChargeSchema),
    schedule: z.array(
      z.object({
        instalment_number: z.number().int(),
        due_on: businessDateSchema,
        principal_due: z.string(),
        interest_due: z.string(),
        charges_due: z.string(),
        total_due: z.string(),
        principal_after: z.string(),
      }),
    ),
  })
  .transform((quote) => ({
    currencyCode: quote.currency_code,
    amount: quote.amount,
    netPayout: quote.net_payout,
    principal: quote.principal,
    totalInterest: quote.total_interest,
    totalPayable: quote.total_payable,
    yearlyCost: quote.effective_annual_rate,
    charges: quote.charges,
    schedule: quote.schedule.map((line) => ({
      number: line.instalment_number,
      dueOn: line.due_on,
      principal: line.principal_due,
      interest: line.interest_due,
      charges: line.charges_due,
      total: line.total_due,
      left: line.principal_after,
    })),
  }));
export type LoanQuote = z.output<typeof loanQuoteSchema>;

/** An approval policy the rules can name: only what the picker needs. */
export const policyOptionSchema = z.object({ id: uuidSchema, code: z.string(), name: z.string() });
export const policyOptionPageSchema = pageSchema(policyOptionSchema);
