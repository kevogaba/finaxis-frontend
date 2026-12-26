import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * Requests to turn a second-person check off (`MakerCheckerSwitchController`, ADR 0065). `status`
 * stays a plain string, so a state the platform adds is shown and never fails the page.
 */
export const SWITCH_REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const;
export type SwitchRequestStatus = (typeof SWITCH_REQUEST_STATUSES)[number];

export const switchRequestSchema = z
  .object({
    id: uuidSchema,
    setting: z.string(),
    status: z.string(),
    request_reason: z.string(),
    requested_by: uuidSchema,
    requested_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
  })
  .transform((request) => ({
    id: request.id,
    /** The setting's key. */
    setting: request.setting,
    status: request.status,
    reason: request.request_reason,
    requestedBy: request.requested_by,
    requestedAt: request.requested_at,
    decidedBy: request.decided_by,
    decidedAt: request.decided_at,
    decisionReason: request.decision_reason,
  }));

export type SwitchRequest = z.output<typeof switchRequestSchema>;

export const switchRequestPageSchema = pageSchema(switchRequestSchema);
