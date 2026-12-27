import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** Requests to undo a receipt (`/api/v1/receipt-reversals`, platform #573, ADR 0067 M5). */

export const UNDO_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const;
export type UndoStatus = (typeof UNDO_STATUSES)[number];

export const undoRequestSchema = z
  .object({
    id: uuidSchema,
    receipt_id: uuidSchema,
    request_reason: z.string(),
    status: z.enum(UNDO_STATUSES),
    /** What an approval did: undid it all, or moved money that did come to unidentified money. */
    outcome: z.enum(['REVERSED', 'TO_SUSPENSE']).nullable(),
    requested_by: uuidSchema,
    requested_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
  })
  .transform((request) => ({
    id: request.id,
    receiptId: request.receipt_id,
    requestReason: request.request_reason,
    status: request.status,
    outcome: request.outcome,
    requestedBy: request.requested_by,
    requestedAt: request.requested_at,
    decidedBy: request.decided_by,
    decidedAt: request.decided_at,
    decisionReason: request.decision_reason,
  }));

export type UndoRequest = z.output<typeof undoRequestSchema>;
export const undoRequestPageSchema = pageSchema(undoRequestSchema);
