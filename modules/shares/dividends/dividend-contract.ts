import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import {
  DIVIDEND_BASES,
  DIVIDEND_ELIGIBILITIES,
  PAYOUT_ROUTES,
} from '@/modules/administration/bylaws/bylaw-contract';

/**
 * Dividends on members' shares (`/api/v1/dividend-declarations`), platform #559, #562 and #564,
 * ADR 0064 S6, S9 and S21. Money and rates are decimal strings, never numbers.
 */

export const DIVIDEND_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'POSTED',
  'CANCELLED',
  'REVERSED',
] as const;
export type DividendStatus = (typeof DIVIDEND_STATUSES)[number];

const currency = z.string().regex(/^[A-Z]{3}$/);

export const dividendSchema = z
  .object({
    id: uuidSchema,
    appropriation_id: uuidSchema,
    status: z.enum(DIVIDEND_STATUSES),
    basis: z.enum(DIVIDEND_BASES),
    eligibility: z.enum(DIVIDEND_ELIGIBILITIES),
    rates: z.array(z.object({ share_product_id: uuidSchema, rate_percent: z.string() })),
    computing: z.boolean(),
    // `null` before the first run.
    total_declared: z.string().nullable(),
    // `null` once the appropriation was reversed.
    source: z
      .object({
        year_end_date: businessDateSchema,
        agm_date: businessDateSchema,
        currency_code: currency,
        amount: z.string(),
        residue: z.string().nullable(),
      })
      .nullable(),
    capital_evidence_attached: z.boolean(),
    decision: z.object({
      regulator_approval_reference: z.string().nullable(),
      submitted_by: uuidSchema.nullable(),
      submitted_at: instantSchema.nullable(),
      return_reason: z.string().nullable(),
      approved_by: uuidSchema.nullable(),
      approved_at: instantSchema.nullable(),
      self_approved: z.boolean(),
      reversed_by: uuidSchema.nullable(),
      reversed_at: instantSchema.nullable(),
      reversal_reason: z.string().nullable(),
    }),
    created_by: uuidSchema,
    created_at: instantSchema,
  })
  .transform(({ decision, source, ...row }) => ({
    id: row.id,
    appropriationId: row.appropriation_id,
    status: row.status,
    basis: row.basis,
    eligibility: row.eligibility,
    rates: row.rates.map((rate) => ({
      productId: rate.share_product_id,
      ratePercent: rate.rate_percent,
    })),
    computing: row.computing,
    totalDeclared: row.total_declared,
    source:
      source === null
        ? null
        : {
            yearEndDate: source.year_end_date,
            agmDate: source.agm_date,
            currencyCode: source.currency_code,
            amount: source.amount,
            /** Negative when the dividend comes to more than was set aside. */
            residue: source.residue,
          },
    evidenceAttached: row.capital_evidence_attached,
    regulatorReference: decision.regulator_approval_reference,
    submittedBy: decision.submitted_by,
    submittedAt: decision.submitted_at,
    returnReason: decision.return_reason,
    approvedBy: decision.approved_by,
    approvedAt: decision.approved_at,
    selfApproved: decision.self_approved,
    reversedBy: decision.reversed_by,
    reversedAt: decision.reversed_at,
    reversalReason: decision.reversal_reason,
    createdBy: row.created_by,
    createdAt: row.created_at,
  }));
export type Dividend = z.output<typeof dividendSchema>;
export const dividendPageSchema = pageSchema(dividendSchema);

const sum = z.object({ accounts: z.number().int().min(0), amount: z.string() });

/** What a dividend comes to. Before the approval the tax is at the rate in force now. */
export const dividendTotalsSchema = z
  .object({
    currency_code: currency,
    gross: sum,
    // `null` when the regulatory pack doesn't state the rate yet.
    withholding_tax_percent: z.string().nullable(),
    withholding_tax: z.string().nullable(),
    after_tax: z.string().nullable(),
    deducts_share_arrears: z.boolean().nullable(),
    // The rest is known once the dividend is posted.
    arrears_to_shares: z.string().nullable(),
    net: z.string().nullable(),
    paid_out: z.array(
      z.object({
        route: z.enum(PAYOUT_ROUTES),
        accounts: z.number().int().min(0),
        amount: z.string(),
      }),
    ),
    still_owed: sum.nullable(),
  })
  .transform((row) => ({
    currencyCode: row.currency_code,
    gross: row.gross,
    taxPercent: row.withholding_tax_percent,
    tax: row.withholding_tax,
    afterTax: row.after_tax,
    deductsShareArrears: row.deducts_share_arrears,
    arrearsToShares: row.arrears_to_shares,
    net: row.net,
    paidOut: row.paid_out,
    stillOwed: row.still_owed,
  }));
export type DividendTotals = z.output<typeof dividendTotalsSchema>;

export const dividendAllocationSchema = z
  .object({
    id: uuidSchema,
    share_account_id: uuidSchema,
    account_number: z.string(),
    member_id: uuidSchema,
    share_product_code: z.string(),
    currency_code: currency,
    basis_amount: z.string(),
    gross: z.string(),
    status: z.enum(['COMPUTED', 'POSTED', 'ROUTED', 'REVERSED']),
    withholding_tax: z.string().nullable(),
    arrears_to_shares: z.string().nullable(),
    net: z.string().nullable(),
    payout_route: z.enum(PAYOUT_ROUTES).nullable(),
  })
  .transform((row) => ({
    id: row.id,
    accountId: row.share_account_id,
    accountNumber: row.account_number,
    memberId: row.member_id,
    productCode: row.share_product_code,
    currencyCode: row.currency_code,
    basisAmount: row.basis_amount,
    gross: row.gross,
    status: row.status,
    tax: row.withholding_tax,
    arrearsToShares: row.arrears_to_shares,
    net: row.net,
    payoutRoute: row.payout_route,
  }));
export type DividendAllocation = z.output<typeof dividendAllocationSchema>;
export const dividendAllocationPageSchema = pageSchema(dividendAllocationSchema);
