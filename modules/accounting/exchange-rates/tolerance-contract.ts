import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * Wire shapes for exchange-rate tolerances (`ExchangeRateToleranceController`, completion contract
 * section 4). `currency_code: null` is the organisation's default tolerance. `status` is an open
 * string: a value the platform adds later displays as `Unknown (VALUE)`.
 */
export const toleranceSchema = z
  .object({
    id: uuidSchema,
    currency_code: z.string().nullable(),
    band_bps: z.int().nonnegative(),
    max_rate_age_days: z.int().nonnegative(),
    status: z.string(),
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    retired_by: uuidSchema.nullable(),
    retired_at: instantSchema.nullable(),
    // Null when a replacement retired it.
    retirement_reason: z.string().nullable(),
  })
  .transform((tolerance) => ({
    id: tolerance.id,
    currencyCode: tolerance.currency_code,
    bandBps: tolerance.band_bps,
    maxRateAgeDays: tolerance.max_rate_age_days,
    status: tolerance.status,
    proposedBy: tolerance.proposed_by,
    proposedAt: tolerance.proposed_at,
    decidedBy: tolerance.decided_by,
    decidedAt: tolerance.decided_at,
    decisionReason: tolerance.decision_reason,
    retiredBy: tolerance.retired_by,
    retiredAt: tolerance.retired_at,
    retirementReason: tolerance.retirement_reason,
  }));

export type Tolerance = z.output<typeof toleranceSchema>;

/** An offset page (`ApiPage`), newest proposal first. */
export const tolerancePageSchema = pageSchema(toleranceSchema);
