import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** Savings nobody has used for as long as the law allows (platform #599, ADR 0068 N10). The platform opens
 * a case by itself where the regulatory pack states the rule. Money is a decimal string. */

export const CASE_STATUSES = [
  'OPEN',
  'NOTIFIED',
  'PENDING',
  'REMITTED',
  'RESERVED',
  'RETURNED',
  'RESTORED',
  'RECLAIMED',
] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];
export type Destination = 'AUTHORITY' | 'SOCIETY_RESERVE';

export const unclaimedCaseSchema = z
  .object({
    id: uuidSchema,
    savings_account_id: uuidSchema,
    account_number: z.string(),
    member_id: uuidSchema,
    branch_id: uuidSchema,
    asset_class: z.enum(['SAVINGS', 'MATURED_TERM', 'RENEWING_TERM']),
    presumed_on: businessDateSchema,
    destination: z.enum(['AUTHORITY', 'SOCIETY_RESERVE']),
    notice_days: z.number().int(),
    needs_general_meeting: z.boolean(),
    status: z.enum(CASE_STATUSES),
    member_told_on: businessDateSchema.nullable(),
    kin_told_on: businessDateSchema.nullable(),
    notice_ends_on: businessDateSchema.nullable(),
    has_meeting_minute: z.boolean(),
    proposed_by: uuidSchema.nullable(),
    proposed_at: instantSchema.nullable(),
    return_reason: z.string().nullable(),
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    self_approved: z.boolean(),
    amount: z.string().nullable(),
    external_reference: z.string().nullable(),
  })
  .transform((one) => ({
    id: one.id,
    accountId: one.savings_account_id,
    accountNumber: one.account_number,
    memberId: one.member_id,
    branchId: one.branch_id,
    assetClass: one.asset_class,
    /** The day the time the law allows was over. */
    presumedOn: one.presumed_on,
    destination: one.destination,
    noticeDays: one.notice_days,
    needsMeeting: one.needs_general_meeting,
    status: one.status,
    memberToldOn: one.member_told_on,
    kinToldOn: one.kin_told_on,
    /** The last day of the notice: the end is proposed after it. */
    noticeEndsOn: one.notice_ends_on,
    minuteAttached: one.has_meeting_minute,
    proposedBy: one.proposed_by,
    proposedAt: one.proposed_at,
    returnReason: one.return_reason,
    decidedBy: one.decided_by,
    decidedAt: one.decided_at,
    selfApproved: one.self_approved,
    /** What left the account; `null` until it did. */
    amount: one.amount,
    externalReference: one.external_reference,
  }));
export type UnclaimedCase = z.output<typeof unclaimedCaseSchema>;
export const unclaimedCasePageSchema = pageSchema(unclaimedCaseSchema);
