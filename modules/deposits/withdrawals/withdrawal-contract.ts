import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { PAYOUT_CHANNELS } from '@/modules/payments/payouts/payout-contract';

/** Savings taken out, and the notices of large withdrawals (platform #595, ADR 0068). Money is a
 * decimal string in the account's currency. */

export const WITHDRAWAL_STATUSES = ['NOTICE', 'POSTED', 'RETURNED', 'CANCELLED'] as const;
export type WithdrawalStatus = (typeof WITHDRAWAL_STATUSES)[number];

export const withdrawalSchema = z
  .object({
    id: uuidSchema,
    savings_account_id: uuidSchema,
    account_number: z.string(),
    member_id: uuidSchema,
    branch_id: uuidSchema,
    amount: z.string(),
    currency_code: z.string(),
    status: z.enum(WITHDRAWAL_STATUSES),
    notice_given_on: businessDateSchema.nullable(),
    available_on: businessDateSchema.nullable(),
    channel: z.enum(PAYOUT_CHANNELS).nullable(),
    signed_by: z.array(uuidSchema),
    payout_id: uuidSchema.nullable(),
    requested_by: uuidSchema,
    requested_at: instantSchema,
  })
  .transform((withdrawal) => ({
    id: withdrawal.id,
    accountId: withdrawal.savings_account_id,
    accountNumber: withdrawal.account_number,
    memberId: withdrawal.member_id,
    branchId: withdrawal.branch_id,
    amount: withdrawal.amount,
    currencyCode: withdrawal.currency_code,
    status: withdrawal.status,
    /** Both only on one that was announced first. */
    noticeGivenOn: withdrawal.notice_given_on,
    availableOn: withdrawal.available_on,
    /** `null` until it is paid, as the payout is. */
    channel: withdrawal.channel,
    signedBy: withdrawal.signed_by,
    payoutId: withdrawal.payout_id,
    requestedBy: withdrawal.requested_by,
    requestedAt: withdrawal.requested_at,
  }));
export type Withdrawal = z.output<typeof withdrawalSchema>;
export const withdrawalPageSchema = pageSchema(withdrawalSchema);

/** What a withdrawal would meet now. It promises nothing: the platform judges it again. */
export const withdrawalOutlookSchema = z
  .object({
    as_of: businessDateSchema,
    currency_code: z.string(),
    balance: z.string(),
    available: z.string(),
    minimum_balance: z.string().nullable(),
    maximum: z.string(),
    charge: z.string().nullable(),
    monthly_limit: z.number().int().nullable(),
    made_this_month: z.number().int(),
    notice_above: z.string().nullable(),
    notice_days: z.number().int().nullable(),
    required_signatories: z.number().int().nullable(),
    signatory_member_ids: z.array(uuidSchema),
    refusals: z.array(z.string()),
  })
  .transform((outlook) => ({
    asOf: outlook.as_of,
    currencyCode: outlook.currency_code,
    balance: outlook.balance,
    available: outlook.available,
    minimumBalance: outlook.minimum_balance,
    /** The most that can be taken now, zero while `refusals` name a reason. */
    maximum: outlook.maximum,
    /** Taken from what is left after the withdrawal. */
    charge: outlook.charge,
    monthlyLimit: outlook.monthly_limit,
    madeThisMonth: outlook.made_this_month,
    noticeAbove: outlook.notice_above,
    noticeDays: outlook.notice_days,
    /** `null` for an individual, who signs alone. */
    requiredSignatories: outlook.required_signatories,
    signatoryMemberIds: outlook.signatory_member_ids,
    refusals: outlook.refusals,
  }));
export type WithdrawalOutlook = z.output<typeof withdrawalOutlookSchema>;
