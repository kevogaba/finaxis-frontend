import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** Payouts that leave together in one file for a bank or a mobile money service
 * (`/api/v1/payout-batches`, platform #572, ADR 0067 M4). The platform gives a file no number. */

export const PAYMENT_FILE_STATUSES = [
  'PENDING',
  'APPROVED',
  'EXPORTED',
  'SETTLED',
  'REJECTED',
  'WITHDRAWN',
] as const;
export type PaymentFileStatus = (typeof PAYMENT_FILE_STATUSES)[number];

export const paymentFileSchema = z
  .object({
    id: uuidSchema,
    settlement_account_id: uuidSchema,
    file_profile_id: uuidSchema,
    payout_count: z.number().int(),
    total_amount: z.string(),
    currency_code: z.string(),
    status: z.enum(PAYMENT_FILE_STATUSES),
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    self_approved: z.boolean(),
    exported_at: instantSchema.nullable(),
    row_version: z.number(),
  })
  .transform((file) => ({
    id: file.id,
    accountId: file.settlement_account_id,
    layoutId: file.file_profile_id,
    payoutCount: file.payout_count,
    totalAmount: file.total_amount,
    currencyCode: file.currency_code,
    status: file.status,
    proposedBy: file.proposed_by,
    proposedAt: file.proposed_at,
    decidedBy: file.decided_by,
    decidedAt: file.decided_at,
    decisionReason: file.decision_reason,
    selfApproved: file.self_approved,
    exportedAt: file.exported_at,
  }));

export type PaymentFile = z.output<typeof paymentFileSchema>;
export const paymentFilePageSchema = pageSchema(paymentFileSchema);
