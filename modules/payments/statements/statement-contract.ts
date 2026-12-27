import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { decimalSchema } from '@/modules/accounting/reports/report-contract';

/** The statements of the bank accounts and floats (`/api/v1/tenant/statement-imports`, platform #571 and
 * #579, ADR 0067 M9). Amounts are decimal strings. */

export const STATEMENT_STATUSES = ['UPLOADED', 'PARSED', 'MATCHED', 'REFUSED'] as const;
export type StatementStatus = (typeof STATEMENT_STATUSES)[number];

export const LINE_RESULTS = [
  'UNMATCHED',
  'MATCHED',
  'CREATED_RECEIPT',
  'EXPLAINED',
  'IGNORED',
] as const;
export type LineResult = (typeof LINE_RESULTS)[number];

export const statementSchema = z
  .object({
    id: uuidSchema,
    settlement_account_id: uuidSchema,
    file_profile_id: uuidSchema,
    period_from: businessDateSchema,
    period_to: businessDateSchema,
    status: z.enum(STATEMENT_STATUSES),
    line_count: z.number().int().nullable(),
    new_line_count: z.number().int().nullable(),
    closing_balance: z
      .string()
      .regex(/^-?\d+(\.\d+)?$/)
      .nullable(),
    findings: z.array(z.object({ line: z.number().int(), code: z.string() })),
    uploaded_by: uuidSchema.nullable(),
    uploaded_at: instantSchema,
    row_version: z.number().int(),
  })
  .transform((statement) => ({
    id: statement.id,
    accountId: statement.settlement_account_id,
    layoutId: statement.file_profile_id,
    from: statement.period_from,
    to: statement.period_to,
    status: statement.status,
    /** The transactions of the file; `null` until it was read. */
    lineCount: statement.line_count,
    /** Those no earlier file had. */
    newLineCount: statement.new_line_count,
    closingBalance: statement.closing_balance,
    findings: statement.findings,
    uploadedBy: statement.uploaded_by,
    uploadedAt: statement.uploaded_at,
  }));

export type Statement = z.output<typeof statementSchema>;
export type StatementFinding = Statement['findings'][number];
export const statementPageSchema = pageSchema(statementSchema);

const statementLineSchema = z
  .object({
    id: uuidSchema,
    line_number: z.number().int(),
    booked_on: businessDateSchema,
    direction: z.enum(['IN', 'OUT']),
    amount: decimalSchema,
    reference: z.string().nullable(),
    details: z.string().nullable(),
    counterparty: z.string().nullable(),
    member_number: z.string().nullable(),
    match_status: z.enum(LINE_RESULTS),
  })
  .transform((line) => ({
    id: line.id,
    lineNumber: line.line_number,
    bookedOn: line.booked_on,
    direction: line.direction,
    amount: line.amount,
    reference: line.reference,
    details: line.details,
    counterparty: line.counterparty,
    /** What the payer gave as one; it may be nobody's. */
    memberNumber: line.member_number,
    result: line.match_status,
  }));

export type StatementLine = z.output<typeof statementLineSchema>;
export const statementLinePageSchema = pageSchema(statementLineSchema);
