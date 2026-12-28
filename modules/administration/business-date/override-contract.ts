import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

export const OVERRIDE_STATUSES = ['PENDING', 'APPROVED', 'USED', 'REJECTED', 'WITHDRAWN'] as const;
export type OverrideStatus = (typeof OVERRIDE_STATUSES)[number];

/** A request to end one business day although some of its checks fail (platform #582, V124). */
export const overrideSchema = z
  .object({
    id: uuidSchema,
    business_date: businessDateSchema,
    failed_checks: z.array(z.string()),
    status: z.enum(OVERRIDE_STATUSES),
    request_reason: z.string().nullable(),
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    self_approved: z.boolean(),
    used_at: instantSchema.nullable(),
  })
  .transform((value) => ({
    id: value.id,
    date: value.business_date,
    /** The codes of the checks it covers, and no others. */
    failedChecks: value.failed_checks,
    status: value.status,
    reason: value.request_reason,
    proposedBy: value.proposed_by,
    proposedAt: value.proposed_at,
    decidedBy: value.decided_by,
    decidedAt: value.decided_at,
    decisionReason: value.decision_reason,
    selfApproved: value.self_approved,
    usedAt: value.used_at,
  }));

export type DayOverride = z.output<typeof overrideSchema>;
export const overridePageSchema = pageSchema(overrideSchema);
