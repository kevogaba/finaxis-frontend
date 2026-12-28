import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { decimalSchema } from '@/modules/accounting/reports/report-contract';

/** What an employer says it deducted, and the payment that brings it (`/api/v1/checkoff-remittances`,
 * platform #581, ADR 0067 M15). Amounts are decimal strings. */

export const REMITTANCE_STATUSES = [
  ...(['UPLOADED', 'REFUSED', 'READ', 'PENDING'] as const),
  ...(['APPROVED', 'CREDITED', 'REJECTED', 'WITHDRAWN'] as const),
] as const;
export type RemittanceStatus = (typeof REMITTANCE_STATUSES)[number];

/** How what was deducted from a person differs from what was asked. */
export const DIFFERENCES = [
  ...(['NONE', 'SHORT', 'EXCESS'] as const),
  ...(['STOPPED', 'LEFT_EMPLOYMENT', 'UNKNOWN'] as const),
] as const;
export type Difference = (typeof DIFFERENCES)[number];

export const remittanceSchema = z
  .object({
    id: uuidSchema,
    checkoff_cycle_id: uuidSchema,
    status: z.enum(REMITTANCE_STATUSES),
    currency_code: z.string(),
    findings: z.array(z.object({ line: z.number().int(), code: z.string() })),
    line_count: z.number().int().nullable(),
    file_amount: decimalSchema.nullable(),
    receipt_id: uuidSchema.nullable(),
    unpaid_count: z.number().int(),
    unpaid_amount: decimalSchema,
    proposed_by: uuidSchema.nullable(),
    proposed_at: instantSchema.nullable(),
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    self_approved: z.boolean(),
    credited_at: instantSchema.nullable(),
    uploaded_by: uuidSchema,
    uploaded_at: instantSchema,
  })
  .transform((file) => ({
    id: file.id,
    cycleId: file.checkoff_cycle_id,
    status: file.status,
    currencyCode: file.currency_code,
    findings: file.findings,
    /** `null` until the file was read. */
    lineCount: file.line_count,
    amount: file.file_amount,
    receiptId: file.receipt_id,
    unpaidCount: file.unpaid_count,
    unpaidAmount: file.unpaid_amount,
    submittedBy: file.proposed_by,
    submittedAt: file.proposed_at,
    decidedBy: file.decided_by,
    decidedAt: file.decided_at,
    reason: file.decision_reason,
    selfApproved: file.self_approved,
    creditedAt: file.credited_at,
    uploadedBy: file.uploaded_by,
    uploadedAt: file.uploaded_at,
  }));

export type Remittance = z.output<typeof remittanceSchema>;
export const remittancePageSchema = pageSchema(remittanceSchema);

export const remittanceSummarySchema = z
  .object({
    totals: z.array(
      z.object({
        variance: z.enum(DIFFERENCES),
        people: z.number().int(),
        expected_amount: decimalSchema,
        amount: decimalSchema,
        unpaid_amount: decimalSchema,
      }),
    ),
    to_credit_count: z.number().int(),
    credited_count: z.number().int(),
  })
  .transform(({ totals, to_credit_count, credited_count }) => ({
    totals: totals.map((total) => ({
      difference: total.variance,
      people: total.people,
      asked: total.expected_amount,
      deducted: total.amount,
      unpaid: total.unpaid_amount,
    })),
    toCredit: to_credit_count,
    credited: credited_count,
  }));

export type RemittanceSummary = z.output<typeof remittanceSummarySchema>;
export type DifferenceTotal = RemittanceSummary['totals'][number];

const remittanceLineSchema = z
  .object({
    id: uuidSchema,
    line_number: z.number().int().nullable(),
    member_id: uuidSchema.nullable(),
    payroll_number: z.string().nullable(),
    amount: decimalSchema,
    expected_amount: decimalSchema,
    unpaid_amount: decimalSchema,
    variance: z.enum(DIFFERENCES),
    receipt_id: uuidSchema.nullable(),
  })
  .transform((line) => ({
    id: line.id,
    /** `null` for somebody who was asked for and isn't in the file. */
    lineNumber: line.line_number,
    memberId: line.member_id,
    /** Given only for a number that is nobody's. */
    payrollNumber: line.payroll_number,
    deducted: line.amount,
    asked: line.expected_amount,
    unpaid: line.unpaid_amount,
    difference: line.variance,
    receiptId: line.receipt_id,
  }));

export type RemittanceLine = z.output<typeof remittanceLineSchema>;
export const remittanceLinePageSchema = pageSchema(remittanceLineSchema);
