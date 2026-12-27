import { z } from 'zod';
import { decimalSchema } from '@/modules/accounting/reports/report-contract';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** Cash above a teller's own limit (`/api/v1/teller-approvals`, platform #578, ADR 0067 M11). */

export const TELLER_APPROVAL_STATUSES = [
  ...(['PENDING', 'APPROVED', 'USED'] as const),
  ...(['REJECTED', 'WITHDRAWN', 'EXPIRED'] as const),
] as const;
export type TellerApprovalStatus = (typeof TELLER_APPROVAL_STATUSES)[number];

export const tellerApprovalSchema = z
  .object({
    id: uuidSchema,
    till_session_id: uuidSchema,
    operation: z.enum(['RECEIPT', 'PAYOUT']),
    member_id: uuidSchema,
    payout_id: uuidSchema.nullable(),
    amount: decimalSchema,
    currency_code: z.string(),
    receipt_id: uuidSchema.nullable(),
    status: z.enum(TELLER_APPROVAL_STATUSES),
    requested_by: uuidSchema,
    requested_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    self_approved: z.boolean(),
  })
  .transform((approval) => ({
    id: approval.id,
    tillSessionId: approval.till_session_id,
    operation: approval.operation,
    memberId: approval.member_id,
    payoutId: approval.payout_id,
    amount: approval.amount,
    currencyCode: approval.currency_code,
    receiptId: approval.receipt_id,
    status: approval.status,
    requestedBy: approval.requested_by,
    requestedAt: approval.requested_at,
    decidedBy: approval.decided_by,
    decidedAt: approval.decided_at,
    decisionReason: approval.decision_reason,
    selfApproved: approval.self_approved,
  }));

export type TellerApproval = z.output<typeof tellerApprovalSchema>;
export const tellerApprovalPageSchema = pageSchema(tellerApprovalSchema);
