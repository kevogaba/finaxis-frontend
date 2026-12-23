import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * Wire shapes for balance-watch thresholds (`BalanceWatchThresholdController`, completion contract).
 * The amount is in the organisation's functional currency, which the answer doesn't name. Kind and
 * status are open strings: a value the platform adds later displays as `Unknown (VALUE)`.
 */
export const thresholdSchema = z
  .object({
    id: uuidSchema,
    watch_kind: z.string(),
    threshold_amount: z.string().regex(/^\d+(\.\d+)?$/),
    status: z.string(),
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
  })
  .transform((threshold) => ({
    id: threshold.id,
    watchKind: threshold.watch_kind,
    amount: threshold.threshold_amount,
    status: threshold.status,
    proposedBy: threshold.proposed_by,
    proposedAt: threshold.proposed_at,
    decidedBy: threshold.decided_by,
    decidedAt: threshold.decided_at,
    decisionReason: threshold.decision_reason,
  }));

export type Threshold = z.output<typeof thresholdSchema>;

/** An offset page (`ApiPage`), newest proposal first. */
export const thresholdPageSchema = pageSchema(thresholdSchema);
