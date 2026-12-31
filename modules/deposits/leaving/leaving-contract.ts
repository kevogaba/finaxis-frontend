import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** What a member who leaves is paid back, and loans paid from deposits (platform #600, ADR 0068 N11).
 * Money is a decimal string. */

export const REFUND_STATUSES = ['SENT', 'OWED'] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];
export const OFFSET_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const;
export type OffsetStatus = (typeof OFFSET_STATUSES)[number];

const about = {
  id: uuidSchema,
  account_id: uuidSchema,
  account_number: z.string(),
  member_id: uuidSchema,
  branch_id: uuidSchema,
  amount: z.string(),
  currency_code: z.string(),
};
const accountOf = (one: z.output<z.ZodObject<typeof about>>) => ({
  id: one.id,
  accountId: one.account_id,
  accountNumber: one.account_number,
  memberId: one.member_id,
  branchId: one.branch_id,
  amount: one.amount,
  currencyCode: one.currency_code,
});

const refundSchema = z
  .object({
    ...about,
    nominee_id: uuidSchema.nullable(),
    status: z.enum(REFUND_STATUSES),
    attempt: z.number().int(),
    created_at: instantSchema,
  })
  .transform((one) => ({
    ...accountOf(one),
    /** A nominee of a member who died, `null` where the member is paid. */
    nomineeId: one.nominee_id,
    status: one.status,
    /** How many times the money was sent. */
    attempt: one.attempt,
    createdAt: one.created_at,
  }));
export type Refund = z.output<typeof refundSchema>;
export const refundPageSchema = pageSchema(refundSchema);

export const offsetSchema = z
  .object({
    ...about,
    /** The loan, as the module that lends names it. */
    obligation_reference: z.string(),
    principal: z.string().nullable(),
    interest: z.string().nullable(),
    fees: z.string().nullable(),
    notice_given_on: businessDateSchema,
    status: z.enum(OFFSET_STATUSES),
    /** `null` once erased. */
    request_reason: z.string().nullable(),
    requested_by: uuidSchema,
    requested_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    self_approved: z.boolean(),
  })
  .transform((one) => ({
    ...accountOf(one),
    loan: one.obligation_reference,
    /** What each part of the loan was paid; `null` until it is approved. */
    principal: one.principal,
    interest: one.interest,
    fees: one.fees,
    noticeGivenOn: one.notice_given_on,
    status: one.status,
    reason: one.request_reason,
    askedBy: one.requested_by,
    askedAt: one.requested_at,
    decidedBy: one.decided_by,
    decidedAt: one.decided_at,
    decisionReason: one.decision_reason,
    selfApproved: one.self_approved,
  }));
export type DepositOffset = z.output<typeof offsetSchema>;
export const offsetPageSchema = pageSchema(offsetSchema);
