import { z } from 'zod';
import { businessDateSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The days a savings product's interest was worked out for, one for each branch (platform #592,
 * `GET /api/v1/tenant/savings-products/{id}/interest-runs`). Money is a decimal string.
 */
export const INTEREST_DAY_STATUSES = ['RUNNING', 'POSTED', 'PAYMENT_DUE', 'PAID'] as const;
export type InterestDayStatus = (typeof INTEREST_DAY_STATUSES)[number];

const interestDaySchema = z
  .object({
    id: uuidSchema,
    branch_id: uuidSchema,
    accrued_on: businessDateSchema,
    status: z.enum(INTEREST_DAY_STATUSES),
    accounts: z.number().int(),
    posted_amount: z.string(),
    not_taken_back_amount: z.string(),
    currency_code: z.string(),
    journal_entry_id: uuidSchema.nullish(),
  })
  .transform((day) => ({
    id: day.id,
    branchId: day.branch_id,
    on: day.accrued_on,
    status: day.status,
    accounts: day.accounts,
    posted: day.posted_amount,
    /** Interest of deposits undone later, which the members had been paid already. */
    notTakenBack: day.not_taken_back_amount,
    currencyCode: day.currency_code,
    /** `null` when the day came to less than the smallest coin. */
    journalId: day.journal_entry_id ?? null,
  }));

export type InterestDay = z.output<typeof interestDaySchema>;
export const interestDayPageSchema = pageSchema(interestDaySchema);
