import { z } from 'zod';
import { instantSchema, uuidSchema } from '@/lib/api/wire';

/** The proposal and decision that every set-up act of lending carries (platform `DecisionResponse`). */
export const DECISION_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
  'SUPERSEDED',
] as const;
export type DecisionStatus = (typeof DECISION_STATUSES)[number];

export const decisionSchema = z
  .object({
    status: z.enum(DECISION_STATUSES),
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
  })
  .transform((decision) => ({
    status: decision.status,
    proposedBy: decision.proposed_by,
    proposedAt: decision.proposed_at,
    decidedBy: decision.decided_by,
    decidedAt: decision.decided_at,
    decisionReason: decision.decision_reason,
  }));
export type Decision = z.output<typeof decisionSchema>;

/** The status of a list's filter, or none. */
export const parseDecisionStatus = (value: string | null): DecisionStatus | undefined =>
  DECISION_STATUSES.find((status) => status === value);
