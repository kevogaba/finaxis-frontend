import { z } from 'zod';
import { decimalSchema } from '@/modules/accounting/reports/report-contract';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** Cash between two tills (`/api/v1/cash-transfers`, platform #570, ADR 0067 M10). */

export const TRANSFER_STATUSES = [
  ...(['PENDING', 'APPROVED', 'RECEIVED'] as const),
  ...(['REJECTED', 'WITHDRAWN', 'CANCELLED'] as const),
] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

export const cashTransferSchema = z
  .object({
    id: uuidSchema,
    from_till_id: uuidSchema,
    to_till_id: uuidSchema,
    amount: decimalSchema,
    currency_code: z.string(),
    status: z.enum(TRANSFER_STATUSES),
    request_reason: z.string().nullable(),
    requested_by: uuidSchema,
    requested_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    self_approved: z.boolean(),
    received_by: uuidSchema.nullable(),
    received_at: instantSchema.nullable(),
    journal_entry_id: uuidSchema.nullable(),
    cancelled_by: uuidSchema.nullable(),
    cancelled_at: instantSchema.nullable(),
    cancel_reason: z.string().nullable(),
  })
  .transform((transfer) => ({
    id: transfer.id,
    fromTillId: transfer.from_till_id,
    toTillId: transfer.to_till_id,
    amount: transfer.amount,
    currencyCode: transfer.currency_code,
    status: transfer.status,
    requestReason: transfer.request_reason,
    requestedBy: transfer.requested_by,
    requestedAt: transfer.requested_at,
    decidedBy: transfer.decided_by,
    decidedAt: transfer.decided_at,
    decisionReason: transfer.decision_reason,
    selfApproved: transfer.self_approved,
    receivedBy: transfer.received_by,
    receivedAt: transfer.received_at,
    journalEntryId: transfer.journal_entry_id,
    cancelledBy: transfer.cancelled_by,
    cancelledAt: transfer.cancelled_at,
    cancelReason: transfer.cancel_reason,
  }));

export type CashTransfer = z.output<typeof cashTransferSchema>;
export const cashTransferPageSchema = pageSchema(cashTransferSchema);
