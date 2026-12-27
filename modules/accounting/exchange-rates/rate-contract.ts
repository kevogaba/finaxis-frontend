import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * Wire shapes for reference exchange rates (`ExchangeRateController`, completion contract section on
 * rates and tolerances). `status` and `rate_type` are open strings: a value the platform adds later
 * displays as `Unknown (VALUE)`. A rate is a decimal string with ten decimals, never a number.
 */

/** A decimal string with no sign: a rate is always above zero. */
const rateSchema = z.string().regex(/^\d+(\.\d+)?$/);

export const exchangeRateSchema = z
  .object({
    id: uuidSchema,
    currency_code: z.string(),
    functional_currency_code: z.string(),
    rate_type: z.string(),
    rate_date: businessDateSchema,
    rate: rateSchema,
    status: z.string(),
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    // Null on a rate superseded before the platform kept it.
    superseded_by_rate_id: uuidSchema.nullable(),
    revoked_by: uuidSchema.nullable(),
    revoked_at: instantSchema.nullable(),
    revocation_reason: z.string().nullable(),
  })
  .transform((rate) => ({
    id: rate.id,
    currencyCode: rate.currency_code,
    functionalCurrencyCode: rate.functional_currency_code,
    rateType: rate.rate_type,
    rateDate: rate.rate_date,
    rate: rate.rate,
    status: rate.status,
    proposedBy: rate.proposed_by,
    proposedAt: rate.proposed_at,
    decidedBy: rate.decided_by,
    decidedAt: rate.decided_at,
    decisionReason: rate.decision_reason,
    supersededByRateId: rate.superseded_by_rate_id,
    revokedBy: rate.revoked_by,
    revokedAt: rate.revoked_at,
    revocationReason: rate.revocation_reason,
  }));

export type ExchangeRate = z.output<typeof exchangeRateSchema>;

/** An offset page (`ApiPage`), newest proposal first. */
export const exchangeRatePageSchema = pageSchema(exchangeRateSchema);
