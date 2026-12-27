import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { decimalSchema } from '@/modules/accounting/reports/report-contract';

/** What a statement and the books don't agree on (`/api/v1/reconciliation-exceptions`, platform #579,
 * ADR 0067 M13). Settling one moves no money. */

export const PROBLEMS = [
  'UNEXPLAINED_IN',
  'UNEXPLAINED_OUT',
  'AMOUNT_DIFFERS',
  'NOT_ON_STATEMENT',
  'TRANSFER_OVERDUE',
  'BALANCE_DIFFERS',
] as const;
export type Problem = (typeof PROBLEMS)[number];

export const RECORD_KINDS = ['RECEIPT', 'PAYOUT', 'TRANSFER', 'PAYOUT_BATCH'] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

export const RESOLUTIONS = [
  'MATCHED',
  'JOURNAL_POSTED',
  'REVERSED',
  'PROVIDER_CORRECTED',
  'ACCEPTED',
] as const;
export type Resolution = (typeof RESOLUTIONS)[number];

const differenceSchema = z
  .object({
    id: uuidSchema,
    reason: z.enum(PROBLEMS),
    settlement_account_id: uuidSchema,
    statement_line_id: uuidSchema.nullable(),
    record_kind: z.enum(RECORD_KINDS).nullable(),
    record_id: uuidSchema.nullable(),
    statement_import_id: uuidSchema.nullable(),
    status: z.enum(['OPEN', 'RESOLVED']),
    opened_on: businessDateSchema,
    resolve_by: businessDateSchema.nullable(),
    escalated_on: businessDateSchema.nullable(),
    resolution: z.enum(RESOLUTIONS).nullable(),
    resolved_by: uuidSchema.nullable(),
    resolved_at: instantSchema.nullable(),
    resolution_journal_id: uuidSchema.nullable(),
    resolution_note: z.string().nullable(),
    independence_waived: z.boolean(),
  })
  .transform((difference) => ({
    id: difference.id,
    problem: difference.reason,
    accountId: difference.settlement_account_id,
    lineId: difference.statement_line_id,
    record:
      difference.record_kind !== null && difference.record_id !== null
        ? { kind: difference.record_kind, id: difference.record_id }
        : null,
    /** The statement whose balance differs. */
    statementId: difference.statement_import_id,
    open: difference.status === 'OPEN',
    foundOn: difference.opened_on,
    /** Where the regulator gives a last day. */
    settleBy: difference.resolve_by,
    escalatedOn: difference.escalated_on,
    resolution: difference.resolution,
    /** `null` while it is open, and when what was missing came after all. */
    settledBy: difference.resolved_by,
    settledAt: difference.resolved_at,
    journalId: difference.resolution_journal_id,
    note: difference.resolution_note,
    /** Whoever settled it had a part in the money. */
    involved: difference.independence_waived,
  }));

export type Difference = z.output<typeof differenceSchema>;
export const differencePageSchema = pageSchema(differenceSchema);

export const differenceDetailsSchema = z
  .object({
    exception: differenceSchema,
    line: z
      .object({
        id: uuidSchema,
        statement_import_id: uuidSchema,
        booked_on: businessDateSchema,
        direction: z.enum(['IN', 'OUT']),
        amount: decimalSchema,
        reference: z.string().nullable(),
        details: z.string().nullable(),
        counterparty: z.string().nullable(),
      })
      .transform((line) => ({
        statementId: line.statement_import_id,
        bookedOn: line.booked_on,
        direction: line.direction,
        amount: line.amount,
        reference: line.reference,
        details: line.details,
        counterparty: line.counterparty,
      }))
      .nullable(),
  })
  .transform(({ exception, line }) => ({ difference: exception, line }));

export type DifferenceDetails = z.output<typeof differenceDetailsSchema>;
export type DifferenceLine = NonNullable<DifferenceDetails['line']>;
