import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import {
  INTEREST_BASES,
  INTEREST_ROUTES,
  INTEREST_SOURCES,
} from '@/modules/administration/bylaws/bylaw-contract';

/**
 * The interest declared on member deposits (platform #593, ADR 0068 N6): the rate of a whole year, or
 * the rate for members who leave before one is declared. Money and rates are decimal strings.
 */

export const DECLARATION_STATUSES = [
  'DRAFT',
  'PENDING',
  'APPROVED',
  'POSTED',
  'PAYING',
  'PAID',
  'REJECTED',
  'WITHDRAWN',
  'REVERSED',
] as const;
export type DeclarationStatus = (typeof DECLARATION_STATUSES)[number];

export type DeclarationKind = 'YEAR' | 'INTERIM';

const currency = z.string().regex(/^[A-Z]{3}$/);

export const declarationSchema = z
  .object({
    id: uuidSchema,
    bosa_product_id: uuidSchema,
    product_code: z.string(),
    kind: z.enum(['YEAR', 'INTERIM']),
    status: z.enum(DECLARATION_STATUSES),
    rate_percent: z.string(),
    year_start_date: businessDateSchema.nullable(),
    year_end_date: businessDateSchema.nullable(),
    basis: z.enum(INTEREST_BASES).nullable(),
    interest_source: z.enum(INTEREST_SOURCES).nullable(),
    appropriation_id: uuidSchema.nullable(),
    effective_from: businessDateSchema.nullable(),
    currency_code: currency,
    total_gross: z.string().nullable(),
    meeting_minute_attached: z.boolean(),
    declared_by: uuidSchema,
    declared_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    self_approved: z.boolean(),
    reversed_by: uuidSchema.nullable(),
    reversed_on: businessDateSchema.nullable(),
    reversal_reason: z.string().nullable(),
  })
  .transform((wire) => ({
    id: wire.id,
    productId: wire.bosa_product_id,
    productCode: wire.product_code,
    kind: wire.kind,
    status: wire.status,
    ratePercent: wire.rate_percent,
    /** What only a year's interest has. */
    yearStart: wire.year_start_date,
    yearEnd: wire.year_end_date,
    basis: wire.basis,
    source: wire.interest_source,
    appropriationId: wire.appropriation_id,
    minuteAttached: wire.meeting_minute_attached,
    /** `null` until it is worked out. */
    totalGross: wire.total_gross,
    /** The first day of a rate for members who leave. */
    effectiveFrom: wire.effective_from,
    currencyCode: wire.currency_code,
    declaredBy: wire.declared_by,
    declaredAt: wire.declared_at,
    decidedBy: wire.decided_by,
    decidedAt: wire.decided_at,
    decisionReason: wire.decision_reason,
    selfApproved: wire.self_approved,
    reversedBy: wire.reversed_by,
    reversedOn: wire.reversed_on,
    reversalReason: wire.reversal_reason,
  }));
export type Declaration = z.output<typeof declarationSchema>;
export const declarationPageSchema = pageSchema(declarationSchema);

export const declarationTotalsSchema = z
  .object({
    currency_code: currency,
    accounts: z.number().int().nonnegative(),
    gross_amount: z.string(),
    withholding_tax_amount: z.string(),
    paid_amount: z.string(),
    owed_amount: z.string(),
    tax_percent: z.string().nullable(),
    expected_tax_amount: z.string().nullable(),
    expected_net_amount: z.string().nullable(),
  })
  .transform((wire) => ({
    currencyCode: wire.currency_code,
    accounts: wire.accounts,
    gross: wire.gross_amount,
    /** What members were paid, after the tax. */
    paid: wire.paid_amount,
    /** What waits for them. The tax comes off when it is paid, so this can be before tax. */
    owed: wire.owed_amount,
    /** The tax of the whole, at the rate the first payment fixed or else today's; `null` together
     * while the regulatory pack states none. */
    taxPercent: wire.tax_percent,
    tax: wire.expected_tax_amount,
    net: wire.expected_net_amount,
  }));
export type DeclarationTotals = z.output<typeof declarationTotalsSchema>;

export const declarationShareSchema = z
  .object({
    id: uuidSchema,
    bosa_account_id: uuidSchema,
    account_number: z.string(),
    member_id: uuidSchema,
    basis_amount: z.string(),
    gross_amount: z.string(),
    withholding_tax_amount: z.string().nullable(),
    net_amount: z.string().nullable(),
    currency_code: currency,
    paid_on: businessDateSchema.nullable(),
    paid_route: z.enum(INTEREST_ROUTES).nullable(),
  })
  .transform((wire) => ({
    id: wire.id,
    accountId: wire.bosa_account_id,
    accountNumber: wire.account_number,
    memberId: wire.member_id,
    basisAmount: wire.basis_amount,
    gross: wire.gross_amount,
    /** Both only once the first members are paid, which fixes the tax. */
    tax: wire.withholding_tax_amount,
    net: wire.net_amount,
    currencyCode: wire.currency_code,
    paidOn: wire.paid_on,
    paidRoute: wire.paid_route,
  }));
export type DeclarationShare = z.output<typeof declarationShareSchema>;
export const declarationSharePageSchema = pageSchema(declarationShareSchema);
