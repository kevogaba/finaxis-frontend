import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * Acts on an account that a second person approves, and what is held of its money (platform #588 and
 * #590, ADR 0068 D7). Both families answer in the same shape. Money is a decimal string.
 */

export const REQUEST_KINDS = [
  'FREEZE',
  'UNFREEZE',
  'REACTIVATE',
  'PLACE_HOLD',
  'RELEASE_HOLD',
  'END_TERM',
] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];

const REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const depositRequestSchema = z
  .object({
    id: uuidSchema,
    deposit_account_id: uuidSchema,
    account_number: z.string(),
    member_id: uuidSchema,
    branch_id: uuidSchema,
    kind: z.enum(REQUEST_KINDS),
    hold_amount: z.string().nullable(),
    currency_code: z.string(),
    hold_reference: z.string().nullable(),
    deposit_hold_id: uuidSchema.nullable(),
    status: z.enum(REQUEST_STATUSES),
    request_reason: z.string(),
    requested_by: uuidSchema,
    requested_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
    decision_reason: z.string().nullable(),
    self_approved: z.boolean(),
  })
  .transform((request) => ({
    id: request.id,
    accountId: request.deposit_account_id,
    accountNumber: request.account_number,
    memberId: request.member_id,
    branchId: request.branch_id,
    kind: request.kind,
    /** Both only on a new legal hold. */
    holdAmount: request.hold_amount,
    holdReference: request.hold_reference,
    currencyCode: request.currency_code,
    /** The hold it ends, or the one it made. */
    holdId: request.deposit_hold_id,
    status: request.status,
    reason: request.request_reason,
    askedBy: request.requested_by,
    askedAt: request.requested_at,
    decidedBy: request.decided_by,
    decidedAt: request.decided_at,
    decisionReason: request.decision_reason,
    selfApproved: request.self_approved,
  }));
export type DepositRequest = z.output<typeof depositRequestSchema>;
export const depositRequestPageSchema = pageSchema(depositRequestSchema);

const HOLD_KINDS = ['LOAN_COLLATERAL', 'GUARANTEE_LIEN', 'UNCLEARED', 'LEGAL'] as const;
export type HoldKind = (typeof HOLD_KINDS)[number];
const HOLD_STATUSES = ['ACTIVE', 'RELEASED', 'OFFSET'] as const;
export type HoldStatus = (typeof HOLD_STATUSES)[number];

export const depositHoldPageSchema = pageSchema(
  z
    .object({
      id: uuidSchema,
      kind: z.enum(HOLD_KINDS),
      amount: z.string(),
      currency_code: z.string(),
      obligation_reference: z.string(),
      status: z.enum(HOLD_STATUSES),
      created_at: instantSchema,
      ended_at: instantSchema.nullable(),
    })
    .transform((hold) => ({
      id: hold.id,
      kind: hold.kind,
      amount: hold.amount,
      currencyCode: hold.currency_code,
      /** The loan, or the number of the court order. */
      reference: hold.obligation_reference,
      status: hold.status,
      since: hold.created_at,
      endedAt: hold.ended_at,
    })),
);
export type DepositHold = z.output<typeof depositHoldPageSchema>['items'][number];
