import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * Requests to suspend a member, lift a suspension or make a dormant member active again (platform
 * #547, ADR 0062 W1 and D9). Every enum stays a plain string, as the record's do.
 */
const shared = {
  id: uuidSchema,
  member_id: uuidSchema,
  kind: z.string(),
  status: z.string(),
  requested_by: uuidSchema,
  requested_at: instantSchema,
  row_version: z.number().int(),
};

const requestSchema = z
  .object({
    ...shared,
    reason: z.string(),
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
  })
  .transform((request) => ({
    id: request.id,
    memberId: request.member_id,
    kind: request.kind,
    status: request.status,
    reason: request.reason,
    requestedBy: request.requested_by,
    requestedAt: request.requested_at,
    decidedBy: request.decided_by,
    decidedAt: request.decided_at,
    decisionReason: request.decision_reason,
    rowVersion: request.row_version,
  }));

export type StatusRequest = z.output<typeof requestSchema>;

export const statusRequestPageSchema = pageSchema(requestSchema);

const queuedSchema = z
  .object({
    ...shared,
    member_number: z.string().nullable(),
    display_name: z.string(),
    member_status: z.string(),
  })
  .transform((request) => ({
    id: request.id,
    memberId: request.member_id,
    memberNumber: request.member_number,
    displayName: request.display_name,
    /** The member's status now. */
    memberStatus: request.member_status,
    kind: request.kind,
    status: request.status,
    requestedBy: request.requested_by,
    requestedAt: request.requested_at,
    rowVersion: request.row_version,
  }));

export type QueuedStatusRequest = z.output<typeof queuedSchema>;

export const queuedStatusRequestPageSchema = pageSchema(queuedSchema);
