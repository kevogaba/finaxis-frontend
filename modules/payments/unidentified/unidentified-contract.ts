import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { decimalSchema } from '@/modules/accounting/reports/report-contract';
import { OBLIGATION_TYPES } from '../receipts/receipt-contract';

/** Money whose owner nobody knows (`/api/v1/suspense-items` and `/suspense-resolutions`, platform
 * #577, ADR 0067 M8). Amounts are decimal strings. */

export const ITEM_STATUSES = ['OPEN', 'IDENTIFIED', 'REFUNDED', 'REVERSED'] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

/** A member's, an employer's for its staff, or sent back by the bank. */
export const CLAIM_KINDS = ['IDENTIFY', 'EMPLOYER', 'REFUND'] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];

export const itemSchema = z
  .object({
    id: uuidSchema,
    receipt_id: uuidSchema,
    branch_id: uuidSchema,
    amount: decimalSchema,
    currency_code: z.string(),
    status: z.enum(ITEM_STATUSES),
    opened_on: businessDateSchema,
    resolve_by: businessDateSchema.nullable(),
    escalated_on: businessDateSchema.nullable(),
    closed_on: businessDateSchema.nullable(),
    release_journal_id: uuidSchema.nullable(),
  })
  .transform((item) => ({
    id: item.id,
    receiptId: item.receipt_id,
    branchId: item.branch_id,
    amount: item.amount,
    currencyCode: item.currency_code,
    status: item.status,
    openedOn: item.opened_on,
    /** `null` where the regulatory pack gives no last day. */
    settleBy: item.resolve_by,
    escalatedOn: item.escalated_on,
    closedOn: item.closed_on,
    journalId: item.release_journal_id,
  }));
export type Item = z.output<typeof itemSchema>;
export const itemPageSchema = pageSchema(itemSchema);

/** What somebody said the money is, and what became of it. */
export const claimSchema = z
  .object({
    id: uuidSchema,
    kind: z.enum(CLAIM_KINDS),
    member_id: uuidSchema.nullable(),
    employer_id: uuidSchema.nullable(),
    parts: z
      .array(
        z.object({ type: z.enum(OBLIGATION_TYPES), reference: z.string(), amount: decimalSchema }),
      )
      .readonly()
      .nullable(),
    refund_reference: z.string().nullable(),
    request_reason: z.string().nullable(),
    status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN']),
    requested_by: uuidSchema,
    requested_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    self_approved: z.boolean(),
  })
  .transform((claim) => ({
    id: claim.id,
    kind: claim.kind,
    memberId: claim.member_id,
    employerId: claim.employer_id,
    /** What it pays where somebody said so; `null` for the order of the by-laws. */
    parts: claim.parts,
    refundReference: claim.refund_reference,
    reason: claim.request_reason,
    status: claim.status,
    requestedBy: claim.requested_by,
    requestedAt: claim.requested_at,
    decidedBy: claim.decided_by,
    decidedAt: claim.decided_at,
    decisionReason: claim.decision_reason,
    selfApproved: claim.self_approved,
  }));
export type Claim = z.output<typeof claimSchema>;

/** The latest claim first. */
export const itemDetailsSchema = z.object({
  item: itemSchema,
  resolutions: z.array(claimSchema).readonly(),
});
export type ItemDetails = z.output<typeof itemDetailsSchema>;
