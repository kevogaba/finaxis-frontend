import { z } from 'zod';
import { keysetPageSchema } from '@/lib/api/cursor-paging';
import { businessDateSchema, uuidSchema } from '@/lib/api/wire';

/**
 * Members behind with their monthly deposits (`GET /api/v1/deposits/bosa-contribution-arrears`,
 * platform #598), worked out when it is read and stored nowhere. Money is a decimal string.
 */
const depositArrearsSchema = z
  .object({
    member_id: uuidSchema,
    member_number: z.string(),
    branch_id: uuidSchema,
    currency_code: z.string(),
    overdue: z.string(),
    expected: z.string(),
    overdue_since: businessDateSchema,
  })
  .transform((row) => ({
    memberId: row.member_id,
    memberNumber: row.member_number,
    branchId: row.branch_id,
    currencyCode: row.currency_code,
    /** What is missing of the months before this one. */
    overdue: row.overdue,
    /** The same with what this month asks for. */
    withThisMonth: row.expected,
    /** The first day of the oldest month not paid in full. */
    since: row.overdue_since,
  }));

export type DepositArrears = z.output<typeof depositArrearsSchema>;

/** A page may hold fewer rows than asked for, or none, and still have a next one. */
export const depositArrearsPageSchema = keysetPageSchema(depositArrearsSchema);
