import { z } from 'zod';
import { trimToMinorUnit } from '@/lib/accounting/money';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { journalOfPostingSchema } from '../posted-journals/posted-contract';

/**
 * Surplus appropriations (platform `SurplusAppropriationController`, ADR 0061 D11). Amounts stay
 * decimal strings in the functional currency; a loss is negative.
 */
const decimalSchema = z.string().regex(/^-?\d+(\.\d+)?$/);

const lineWire = z.object({
  line_number: z.number().int().min(1),
  kind: z.string(),
  gl_account_id: uuidSchema,
  // `null` only on the answer of a write.
  account_code: z.string().nullable(),
  account_name: z.string().nullable(),
  amount: decimalSchema,
});

export const appropriationSchema = z
  .object({
    id: uuidSchema,
    year_end_date: businessDateSchema,
    // `null` for a declared year that ended before the fiscal calendar.
    fiscal_year_id: uuidSchema.nullable(),
    agm_date: businessDateSchema,
    posting_date: businessDateSchema,
    surplus_source: z.string(),
    net_surplus: decimalSchema,
    functional_currency_code: z.string().regex(/^[A-Z]{3}$/),
    // How things stand now, on the record of a draft or a pending one only. A figure nobody can give is null.
    limits: z
      .object({
        minimum_percent: decimalSchema.nullable(),
        minimum_reserve: decimalSchema.nullable(),
        retained_earnings: decimalSchema.nullable(),
      })
      .nullable(),
    // The minimum it was judged by, recorded when it posts.
    minimum_percent: decimalSchema.nullable(),
    narrative: z.string().nullable(),
    status: z.string(),
    status_reason: z.string().nullable(),
    created_by: uuidSchema,
    submitted_by: uuidSchema.nullable(),
    submitted_at: instantSchema.nullable(),
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    posting_request_id: uuidSchema.nullable(),
    reversed_by: uuidSchema.nullable(),
    reversed_at: instantSchema.nullable(),
    row_version: z.number().int().min(0),
    // The list sends null for both. The journal is its approval's.
    journal: journalOfPostingSchema.nullable(),
    lines: z.array(lineWire).nullable(),
  })
  .transform((wire) => ({
    id: wire.id,
    yearEndDate: wire.year_end_date,
    fiscalYearId: wire.fiscal_year_id,
    agmDate: wire.agm_date,
    postingDate: wire.posting_date,
    surplusSource: wire.surplus_source,
    netSurplus: trimToMinorUnit(wire.net_surplus, wire.functional_currency_code),
    functionalCurrencyCode: wire.functional_currency_code,
    minimumPercent: wire.minimum_percent,
    limits: wire.limits && {
      minimumPercent: wire.limits.minimum_percent,
      minimumReserve:
        wire.limits.minimum_reserve &&
        trimToMinorUnit(wire.limits.minimum_reserve, wire.functional_currency_code),
      retainedEarnings:
        wire.limits.retained_earnings &&
        trimToMinorUnit(wire.limits.retained_earnings, wire.functional_currency_code),
    },
    narrative: wire.narrative,
    status: wire.status,
    statusReason: wire.status_reason,
    createdBy: wire.created_by,
    submittedBy: wire.submitted_by,
    submittedAt: wire.submitted_at,
    decidedBy: wire.decided_by,
    decidedAt: wire.decided_at,
    postingRequestId: wire.posting_request_id,
    reversedBy: wire.reversed_by,
    reversedAt: wire.reversed_at,
    rowVersion: wire.row_version,
    journal: wire.journal,
    lines:
      wire.lines?.map((line) => ({
        lineNumber: line.line_number,
        kind: line.kind,
        accountId: line.gl_account_id,
        accountCode: line.account_code,
        accountName: line.account_name,
        amount: trimToMinorUnit(line.amount, wire.functional_currency_code),
      })) ?? null,
  }));

export type Appropriation = z.output<typeof appropriationSchema>;
export type AppropriationLine = NonNullable<Appropriation['lines']>[number];
export type AppropriationLimits = NonNullable<Appropriation['limits']>;

export const appropriationPageSchema = pageSchema(appropriationSchema);

/** The platform's limit on a narrative or a reason, in characters. */
export const APPROPRIATION_TEXT_MAX = 500;
