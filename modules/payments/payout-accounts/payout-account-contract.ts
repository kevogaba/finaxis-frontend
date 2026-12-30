import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** Where members are paid (`/api/v1/members/{id}/payout-accounts`, platform #572, ADR 0067 M4). */

export const PAYOUT_ACCOUNT_CHANNELS = ['BANK', 'MOBILE_MONEY'] as const;
export type PayoutAccountChannel = (typeof PAYOUT_ACCOUNT_CHANNELS)[number];

export const PAYOUT_ACCOUNT_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
  'ENDED',
] as const;
export type PayoutAccountStatus = (typeof PAYOUT_ACCOUNT_STATUSES)[number];

const payoutAccountSchema = z
  .object({
    id: uuidSchema,
    member_id: uuidSchema,
    channel: z.enum(PAYOUT_ACCOUNT_CHANNELS),
    account_masked: z.string(),
    preferred: z.boolean(),
    status: z.enum(PAYOUT_ACCOUNT_STATUSES),
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    self_approved: z.boolean(),
    ended_at: instantSchema.nullable(),
  })
  .transform((account) => ({
    id: account.id,
    memberId: account.member_id,
    channel: account.channel,
    accountMasked: account.account_masked,
    preferred: account.preferred,
    status: account.status,
    proposedBy: account.proposed_by,
    proposedAt: account.proposed_at,
    decidedBy: account.decided_by,
    decidedAt: account.decided_at,
    decisionReason: account.decision_reason,
    selfApproved: account.self_approved,
    endedAt: account.ended_at,
  }));

export type PayoutAccount = z.output<typeof payoutAccountSchema>;
export const payoutAccountPageSchema = pageSchema(payoutAccountSchema);

/** A proposal in full, for whoever decides. Personal data: never in a URL, a log line or a cache. */
export const payoutAccountDetailsSchema = z
  .object({
    holder_name: z.string(),
    account: z.string(),
    bank_code: z.string().nullable(),
    branch_code: z.string().nullable(),
  })
  .transform((details) => ({
    holderName: details.holder_name,
    account: details.account,
    bankCode: details.bank_code,
    branchCode: details.branch_code,
  }));
export type PayoutAccountDetails = z.output<typeof payoutAccountDetailsSchema>;
