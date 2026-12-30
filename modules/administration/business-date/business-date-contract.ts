import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema } from '@/lib/api/wire';

export const BUSINESS_DATE_STATUSES = ['OPEN', 'CLOSING', 'CLOSED'] as const;
export type BusinessDateStatus = (typeof BUSINESS_DATE_STATUSES)[number];

export const currentBusinessDateSchema = z
  .object({
    organisation_id: z.string(),
    current_business_date: businessDateSchema,
    status: z.enum(BUSINESS_DATE_STATUSES),
  })
  .transform((value) => ({ date: value.current_business_date, status: value.status }));

export type CurrentBusinessDate = z.output<typeof currentBusinessDateSchema>;

const historyEntrySchema = z
  .object({
    event_type: z.string(),
    from_status: z.string().nullable(),
    to_status: z.string(),
    from_business_date: businessDateSchema.nullable(),
    to_business_date: businessDateSchema,
    actor_id: z.string().nullable(),
    reason: z.string().nullable(),
    occurred_at: instantSchema,
  })
  .transform((entry) => ({
    eventType: entry.event_type,
    fromStatus: entry.from_status,
    toStatus: entry.to_status,
    fromBusinessDate: entry.from_business_date,
    toBusinessDate: entry.to_business_date,
    actorUserId: entry.actor_id,
    reason: entry.reason,
    occurredAt: entry.occurred_at,
  }));

export type BusinessDateHistoryEntry = z.output<typeof historyEntrySchema>;

export const businessDateHistoryPageSchema = pageSchema(historyEntrySchema);

export const READINESS_SEVERITIES = ['BLOCKING', 'ADVISORY'] as const;
export const READINESS_RESULTS = ['PASS', 'FAIL', 'WARN'] as const;

/**
 * `GET /tenant/business-date/cob/readiness` (platform #168, ADR 0038). Since platform #582 the day
 * ends only when no blocking check fails, or under an approved request. `detail` is backend prose and is dropped here: a
 * check is explained by its `code` (readiness-rules.ts). `count` is absent on the lifecycle checks
 * and on `next_business_date_period_open`, so it is nullable, never zero.
 */
const cobReadinessCheckSchema = z
  .object({
    code: z.string(),
    severity: z.enum(READINESS_SEVERITIES),
    status: z.enum(READINESS_RESULTS),
    count: z.number().int().nonnegative().nullish(),
  })
  .transform((check) => ({ ...check, count: check.count ?? null }));

export const cobReadinessSchema = z
  .object({
    business_date: businessDateSchema,
    status: z.enum(BUSINESS_DATE_STATUSES),
    ready: z.boolean(),
    checks: z.array(cobReadinessCheckSchema),
  })
  .transform((value) => ({
    date: value.business_date,
    status: value.status,
    ready: value.ready,
    checks: value.checks,
  }));

export type CobReadiness = z.output<typeof cobReadinessSchema>;
export type CobReadinessCheck = CobReadiness['checks'][number];
