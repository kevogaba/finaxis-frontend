import { z } from 'zod';
import { decimalSchema } from '@/modules/accounting/reports/report-contract';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { OBLIGATION_TYPES } from '../receipts/receipt-contract';

/** What an employer is asked to deduct from its staff in a month (`/api/v1/checkoff-cycles`, platform
 * #575, ADR 0067 M15). Amounts are decimal strings. */

export const CYCLE_STATUSES = [
  ...(['OPEN', 'BUILDING', 'SCHEDULED'] as const),
  ...(['REMITTED', 'RECONCILED', 'CLOSED'] as const),
] as const;
export type CycleStatus = (typeof CYCLE_STATUSES)[number];

/** Why the last list could not be made. */
export const LIST_FAILURES = ['NOTHING_EXPECTED', 'NOT_ENCODABLE', 'TOO_MANY_MEMBERS'] as const;
export type ListFailure = (typeof LIST_FAILURES)[number];

/** Why somebody of the employer isn't on the list. */
export const EXCLUSIONS = ['LEFT_EMPLOYER', 'NOT_ACTIVE', 'NO_PAYROLL_NUMBER'] as const;
export type Exclusion = (typeof EXCLUSIONS)[number];

export const cycleSchema = z
  .object({
    id: uuidSchema,
    employer_id: uuidSchema,
    period: businessDateSchema,
    currency_code: z.string(),
    status: z.enum(CYCLE_STATUSES),
    schedule_profile_id: uuidSchema.nullable(),
    schedule_as_of: businessDateSchema.nullable(),
    failure_code: z.enum(LIST_FAILURES).nullable(),
    schedule: z
      .object({
        line_count: z.number().int(),
        excluded_count: z.number().int(),
        expected_amount: decimalSchema,
        scheduled_at: instantSchema,
      })
      .nullable(),
    opened_by: uuidSchema.nullable(),
    opened_at: instantSchema,
    closed_at: instantSchema.nullable(),
  })
  .transform((cycle) => ({
    id: cycle.id,
    employerId: cycle.employer_id,
    /** The first day of the month. */
    period: cycle.period,
    currencyCode: cycle.currency_code,
    status: cycle.status,
    layoutId: cycle.schedule_profile_id,
    /** The day whose staff and dues the list states. */
    asOf: cycle.schedule_as_of,
    failure: cycle.failure_code,
    list: cycle.schedule && {
      /** One for each thing a member pays. */
      lineCount: cycle.schedule.line_count,
      excludedCount: cycle.schedule.excluded_count,
      amount: cycle.schedule.expected_amount,
      madeAt: cycle.schedule.scheduled_at,
    },
    openedBy: cycle.opened_by,
    openedAt: cycle.opened_at,
    closedAt: cycle.closed_at,
  }));

export type Cycle = z.output<typeof cycleSchema>;
export const cyclePageSchema = pageSchema(cycleSchema);

const listLineSchema = z
  .object({
    member_id: uuidSchema,
    obligation_type: z.enum(OBLIGATION_TYPES).nullable(),
    obligation_reference: z.string().nullable(),
    expected_amount: decimalSchema,
    overdue_amount: decimalSchema,
    excluded_reason: z.enum(EXCLUSIONS).nullable(),
  })
  .transform((line) => ({
    memberId: line.member_id,
    /** What the member pays; `null` when they are left out. */
    pays:
      line.obligation_type === null || line.obligation_reference === null
        ? null
        : { type: line.obligation_type, reference: line.obligation_reference },
    amount: line.expected_amount,
    /** The part of it that was due before. */
    overdue: line.overdue_amount,
    exclusion: line.excluded_reason,
  }));

export type ListLine = z.output<typeof listLineSchema>;
export const listLinePageSchema = pageSchema(listLineSchema);
