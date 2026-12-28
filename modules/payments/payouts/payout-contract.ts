import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** Money the institution owes a member and how it leaves (`/api/v1/payouts`, platform #572, ADR 0067
 * M1 and M7). */

export const PAYOUT_CHANNELS = ['BANK', 'MOBILE_MONEY', 'CASH', 'CHEQUE'] as const;
export type PayoutChannel = (typeof PAYOUT_CHANNELS)[number];

export const PAYOUT_STATUSES = [
  'PENDING',
  'APPROVED',
  'ISSUED',
  'CONFIRMED',
  'FAILED',
  'CANCELLED',
] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];

export const FAILURE_CODES = [
  'ACCOUNT_INVALID',
  'NAME_MISMATCH',
  'LIMIT_EXCEEDED',
  'REJECTED',
  'RETURNED',
  'NOT_SENT',
  'OTHER',
] as const;
export type FailureCode = (typeof FAILURE_CODES)[number];

export const payoutSchema = z
  .object({
    id: uuidSchema,
    payout_number: z.string(),
    /** The part of the platform that owes the money, such as `shares`. */
    source_module: z.string(),
    source_journal_id: uuidSchema,
    member_id: uuidSchema,
    branch_id: uuidSchema,
    amount: z.string(),
    currency_code: z.string(),
    channel: z.enum(PAYOUT_CHANNELS),
    /** Savings withdrawn: in cash, a teller pays it while it waits, within their own limit. A platform
     * older than withdrawals (#595) doesn't send it. */
    teller_decides: z.boolean().default(false),
    status: z.enum(PAYOUT_STATUSES),
    payout_batch_id: uuidSchema.nullable(),
    settlement_account_id: uuidSchema.nullable(),
    till_session_id: uuidSchema.nullable(),
    issue_journal_id: uuidSchema.nullable(),
    external_reference: z.string().nullable(),
    failure_code: z.enum(FAILURE_CODES).nullable(),
    requested_by: uuidSchema,
    requested_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    row_version: z.number(),
  })
  .transform((payout) => ({
    id: payout.id,
    number: payout.payout_number,
    sourceModule: payout.source_module,
    sourceJournalId: payout.source_journal_id,
    memberId: payout.member_id,
    branchId: payout.branch_id,
    amount: payout.amount,
    currencyCode: payout.currency_code,
    channel: payout.channel,
    tellerDecides: payout.teller_decides,
    status: payout.status,
    batchId: payout.payout_batch_id,
    accountId: payout.settlement_account_id,
    sessionId: payout.till_session_id,
    issueJournalId: payout.issue_journal_id,
    externalReference: payout.external_reference,
    failureCode: payout.failure_code,
    requestedBy: payout.requested_by,
    requestedAt: payout.requested_at,
    decidedBy: payout.decided_by,
    decidedAt: payout.decided_at,
    decisionReason: payout.decision_reason,
    rowVersion: payout.row_version,
  }));

export type Payout = z.output<typeof payoutSchema>;
export const payoutPageSchema = pageSchema(payoutSchema);
