import { z } from 'zod';
import { trimToMinorUnit, trimTrailingZeros } from '@/lib/accounting/money';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { journalOfPostingSchema } from '../posted-journals/posted-contract';

/**
 * Opening balance batches (completion contract, section 4; platform `OpeningBalanceController`).
 * Amounts and rates stay decimal strings; the zeros the platform stores past a currency's minor
 * unit are dropped and nothing is rounded.
 */

/** The limits the platform checks, so the forms can say so first. */
export const OPENING_MAX_LINES = 2000;
export const OPENING_MIN_LINES = 2;
export const OPENING_TEXT_MAX = 500;

const decimalSchema = z.string().regex(/^-?\d+(\.\d+)?$/);
const currencySchema = z.string().regex(/^[A-Z]{3}$/);

export const openingBatchSchema = z
  .object({
    id: uuidSchema,
    opening_date: businessDateSchema,
    description: z.string().nullable(),
    functional_currency_code: currencySchema,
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
    reversal_posting_request_id: uuidSchema.nullable(),
    row_version: z.number().int().min(0),
    // Only `GET /{id}` sends these four; the list sends null. The journals are its approval's.
    journals: z.array(journalOfPostingSchema).nullable(),
    total_debit: decimalSchema.nullable(),
    total_credit: decimalSchema.nullable(),
    line_count: z.number().int().min(0).nullable(),
  })
  .transform((wire) => ({
    id: wire.id,
    openingDate: wire.opening_date,
    description: wire.description,
    functionalCurrencyCode: wire.functional_currency_code,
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
    reversalPostingRequestId: wire.reversal_posting_request_id,
    rowVersion: wire.row_version,
    journals: wire.journals ?? [],
    totalDebit:
      wire.total_debit === null
        ? null
        : trimToMinorUnit(wire.total_debit, wire.functional_currency_code),
    totalCredit:
      wire.total_credit === null
        ? null
        : trimToMinorUnit(wire.total_credit, wire.functional_currency_code),
    lineCount: wire.line_count,
  }));

export type OpeningBatch = z.output<typeof openingBatchSchema>;

export const openingLineSchema = z
  .object({
    line_number: z.number().int().min(1),
    branch_id: uuidSchema.nullable(),
    account_id: uuidSchema,
    account_code: z.string(),
    account_name: z.string(),
    currency: currencySchema,
    side: z.enum(['DEBIT', 'CREDIT']),
    amount: decimalSchema,
    exchange_rate: decimalSchema,
    functional_amount: decimalSchema,
    subledger_item_count: z.number().int().nullable(),
  })
  .transform((wire) => ({
    lineNumber: wire.line_number,
    /** `null` is the head office. */
    branchId: wire.branch_id,
    accountId: wire.account_id,
    accountCode: wire.account_code,
    accountName: wire.account_name,
    currency: wire.currency,
    side: wire.side,
    amount: trimToMinorUnit(wire.amount, wire.currency),
    exchangeRate: trimTrailingZeros(wire.exchange_rate),
    functionalAmount: wire.functional_amount,
    subledgerItemCount: wire.subledger_item_count,
  }));

export type OpeningLine = z.output<typeof openingLineSchema>;

/**
 * What submitting a draft, or approving what waits, would refuse now, in the platform's order; empty
 * when nothing would. The platform's own sentences are dropped: the page has its own.
 */
export const openingReadinessSchema = z
  .object({
    ready: z.boolean(),
    problems: z.array(
      z
        .object({ code: z.string(), line_number: z.number().int().min(1).nullable() })
        .transform((wire) => ({ code: wire.code, lineNumber: wire.line_number })),
    ),
  })
  .transform((wire) => wire.problems);

export type OpeningProblem = z.output<typeof openingReadinessSchema>[number];

export const openingBatchPageSchema = pageSchema(openingBatchSchema);
export const openingLinePageSchema = pageSchema(openingLineSchema);
