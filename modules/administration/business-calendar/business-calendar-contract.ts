import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The tenant business calendar (`GET /api/v1/tenant/business-calendar/…`, platform #507, ADR 0060
 * Q7 and Q8). Snake_case on the wire, camelCase for the pages. Dates are `dd-MM-yyyy`; instants are
 * ISO-8601 with their offset.
 */

export const CLOSURE_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
  'CANCELLED',
] as const;

export type ClosureStatus = (typeof CLOSURE_STATUSES)[number];

export const businessCalendarClosureSchema = z
  .object({
    id: uuidSchema,
    branch_id: uuidSchema.nullable(),
    closure_date: businessDateSchema,
    reason: z.string(),
    status: z.enum(CLOSURE_STATUSES),
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    cancelled_by: uuidSchema.nullable(),
    cancelled_at: instantSchema.nullable(),
    cancellation_reason: z.string().nullable(),
  })
  .transform((closure) => ({
    id: closure.id,
    branchId: closure.branch_id,
    closureDate: closure.closure_date,
    reason: closure.reason,
    status: closure.status,
    proposedBy: closure.proposed_by,
    proposedAt: closure.proposed_at,
    decidedBy: closure.decided_by,
    decidedAt: closure.decided_at,
    decisionReason: closure.decision_reason,
    cancelledBy: closure.cancelled_by,
    cancelledAt: closure.cancelled_at,
    cancellationReason: closure.cancellation_reason,
  }));

export type BusinessCalendarClosure = z.output<typeof businessCalendarClosureSchema>;

export const businessCalendarClosurePageSchema = pageSchema(businessCalendarClosureSchema);

/** A market public holiday as the tenant sees it: the tenant's market, ACTIVE only. */
export const marketHolidaySchema = z
  .object({
    id: uuidSchema,
    market_code: z.string().regex(/^[A-Z]{2}$/),
    holiday_date: businessDateSchema,
    name: z.string(),
    source_citation: z.string(),
    status: z.enum(['ACTIVE', 'CANCELLED']),
  })
  .transform((holiday) => ({
    id: holiday.id,
    marketCode: holiday.market_code,
    holidayDate: holiday.holiday_date,
    name: holiday.name,
    sourceCitation: holiday.source_citation,
    status: holiday.status,
  }));

export type MarketHoliday = z.output<typeof marketHolidaySchema>;

export const marketHolidayPageSchema = pageSchema(marketHolidaySchema);
