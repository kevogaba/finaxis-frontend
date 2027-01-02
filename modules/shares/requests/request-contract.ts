import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * What waits for a second person about members' shares (platform #554, #556 and #558, ADR 0064 S19):
 * transfers (`/api/v1/share-transfers`), reversals of payments (`/api/v1/share-reversals`) and shares
 * used to pay a loan (`/api/v1/share-offsets`). People are ids, never names (SG-7).
 */

export const REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** What the three have in common once read. */
export interface ShareRequest {
  id: string;
  status: RequestStatus;
  /** Of the account the shares are on. */
  branchId: string;
  reason: string;
  askedBy: string;
  askedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  selfApproved: boolean;
}

const decision = {
  id: uuidSchema,
  branch_id: uuidSchema,
  status: z.enum(REQUEST_STATUSES),
  request_reason: z.string(),
  decided_by: uuidSchema.nullable(),
  decided_at: instantSchema.nullable(),
  decision_reason: z.string().nullable(),
  self_approved: z.boolean(),
};
const requested = { requested_by: uuidSchema, requested_at: instantSchema };

const common = (
  row: z.output<z.ZodObject<typeof decision>>,
  askedBy: string,
  askedAt: string,
): ShareRequest => ({
  id: row.id,
  status: row.status,
  branchId: row.branch_id,
  reason: row.request_reason,
  askedBy,
  askedAt,
  decidedBy: row.decided_by,
  decidedAt: row.decided_at,
  decisionReason: row.decision_reason,
  selfApproved: row.self_approved,
});

export const shareTransferSchema = z
  .object({
    ...decision,
    ...requested,
    from_account_id: uuidSchema,
    from_account_number: z.string(),
    from_member_id: uuidSchema,
    to_member_id: uuidSchema,
    to_account_id: uuidSchema.nullable(),
    amount: z.string(),
    currency_code: z.string(),
    committee_minute_reference: z.string().nullable(),
    committee_met_on: businessDateSchema.nullable(),
  })
  .transform((row) => ({
    ...common(row, row.requested_by, row.requested_at),
    fromAccountId: row.from_account_id,
    fromAccountNumber: row.from_account_number,
    fromMemberId: row.from_member_id,
    toMemberId: row.to_member_id,
    /** `null` until it is approved. */
    toAccountId: row.to_account_id,
    amount: row.amount,
    currencyCode: row.currency_code,
    minuteReference: row.committee_minute_reference,
    committeeMetOn: row.committee_met_on,
  }));
export type ShareTransfer = z.output<typeof shareTransferSchema>;

export const shareReversalSchema = z
  .object({
    ...decision,
    share_movement_id: uuidSchema,
    share_account_id: uuidSchema,
    account_number: z.string(),
    member_id: uuidSchema,
    proposed_by: uuidSchema,
    proposed_at: instantSchema,
  })
  .transform((row) => ({
    ...common(row, row.proposed_by, row.proposed_at),
    movementId: row.share_movement_id,
    accountId: row.share_account_id,
    accountNumber: row.account_number,
    memberId: row.member_id,
  }));
export type ShareReversal = z.output<typeof shareReversalSchema>;

export const OFFSET_KINDS = ['DEFAULT_SEIZURE', 'EXIT_NETTING'] as const;
export type OffsetKind = (typeof OFFSET_KINDS)[number];

export const shareOffsetSchema = z
  .object({
    ...decision,
    ...requested,
    share_account_id: uuidSchema,
    share_account_number: z.string(),
    member_id: uuidSchema,
    kind: z.enum(OFFSET_KINDS),
    loan_reference: z.string(),
    amount: z.string(),
    currency_code: z.string(),
    notice_given_on: businessDateSchema,
    approving_officers: z.array(uuidSchema),
  })
  .transform((row) => ({
    ...common(row, row.requested_by, row.requested_at),
    accountId: row.share_account_id,
    accountNumber: row.share_account_number,
    memberId: row.member_id,
    kind: row.kind,
    loanReference: row.loan_reference,
    amount: row.amount,
    currencyCode: row.currency_code,
    noticeGivenOn: row.notice_given_on,
    approvingOfficers: row.approving_officers,
  }));
export type ShareOffset = z.output<typeof shareOffsetSchema>;

export const shareTransferPageSchema = pageSchema(shareTransferSchema);
export const shareReversalPageSchema = pageSchema(shareReversalSchema);
export const shareOffsetPageSchema = pageSchema(shareOffsetSchema);
