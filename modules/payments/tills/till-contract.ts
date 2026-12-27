import { z } from 'zod';
import { decimalSchema } from '@/modules/accounting/reports/report-contract';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The tills and vaults of the branches, and each person's day at one (`/api/v1/tills`,
 * `/api/v1/till-sessions`, platform #570 and #574, ADR 0067 M10). Amounts are decimal strings.
 */

export const TILL_KINDS = ['TILL', 'VAULT'] as const;
export type TillKind = (typeof TILL_KINDS)[number];

export const TILL_STATUSES = ['ACTIVE', 'CLOSED'] as const;
export type TillStatus = (typeof TILL_STATUSES)[number];

export const tillSchema = z
  .object({
    id: uuidSchema,
    branch_id: uuidSchema,
    code: z.string(),
    name: z.string(),
    kind: z.enum(TILL_KINDS),
    status: z.enum(TILL_STATUSES),
    currency_code: z.string(),
    cash_limit: decimalSchema.nullable(),
    cash_balance: decimalSchema,
    over_limit: z.boolean(),
    row_version: z.number().int(),
  })
  .transform((till) => ({
    id: till.id,
    branchId: till.branch_id,
    code: till.code,
    name: till.name,
    kind: till.kind,
    status: till.status,
    currencyCode: till.currency_code,
    cashLimit: till.cash_limit,
    cashBalance: till.cash_balance,
    overLimit: till.over_limit,
    rowVersion: till.row_version,
  }));

export type Till = z.output<typeof tillSchema>;
export const tillPageSchema = pageSchema(tillSchema);

/** `OPEN` takes and gives cash; `BALANCING` was counted; `CLOSED` is done. */
export const SESSION_STATUSES = ['OPEN', 'BALANCING', 'CLOSED'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const tillSessionSchema = z
  .object({
    id: uuidSchema,
    till_id: uuidSchema,
    teller_user_id: uuidSchema,
    business_date: businessDateSchema,
    status: z.enum(SESSION_STATUSES),
    opening_balance: decimalSchema,
    opened_at: instantSchema,
    expected_closing: decimalSchema.nullable(),
    counted_closing: decimalSchema.nullable(),
    denominations: z
      .array(z.object({ value: decimalSchema, count: z.number().int() }))
      .readonly()
      .nullable(),
    variance: decimalSchema.nullable(),
    variance_status: z.enum(['PENDING', 'APPROVED']).nullable(),
    variance_reason: z.string().nullable(),
    variance_decided_by: uuidSchema.nullable(),
    variance_decided_at: instantSchema.nullable(),
    variance_self_approved: z.boolean(),
    variance_journal_entry_id: uuidSchema.nullable(),
    reopened_by: uuidSchema.nullable(),
    reopened_at: instantSchema.nullable(),
    reopen_reason: z.string().nullable(),
    closed_at: instantSchema.nullable(),
    row_version: z.number().int(),
  })
  .transform((session) => ({
    id: session.id,
    tillId: session.till_id,
    tellerId: session.teller_user_id,
    businessDate: session.business_date,
    status: session.status,
    openingBalance: session.opening_balance,
    openedAt: session.opened_at,
    expected: session.expected_closing,
    counted: session.counted_closing,
    denominations: session.denominations,
    /** Counted less expected; `null` until it is counted. */
    difference: session.variance,
    differenceStatus: session.variance_status,
    differenceReason: session.variance_reason,
    differenceDecidedBy: session.variance_decided_by,
    differenceDecidedAt: session.variance_decided_at,
    differenceSelfApproved: session.variance_self_approved,
    differenceJournalId: session.variance_journal_entry_id,
    reopenedBy: session.reopened_by,
    reopenedAt: session.reopened_at,
    reopenReason: session.reopen_reason,
    closedAt: session.closed_at,
    rowVersion: session.row_version,
  }));

export type TillSession = z.output<typeof tillSessionSchema>;
export const tillSessionPageSchema = pageSchema(tillSessionSchema);

export const MOVEMENT_TYPES = [
  ...(['RECEIPT', 'PAYOUT', 'TRANSFER_IN', 'TRANSFER_OUT'] as const),
  ...(['OVER', 'SHORT', 'OPENING', 'REVERSAL'] as const),
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

/** Cash in (above zero) or out (below zero) of a till on somebody's day. */
export const tillMovementSchema = z
  .object({
    id: uuidSchema,
    type: z.enum(MOVEMENT_TYPES),
    amount: decimalSchema,
    origin: z
      .object({
        type: z.enum(['RECEIPT', 'PAYOUT', 'CASH_TRANSFER', 'TREASURY_TRANSFER']),
        id: uuidSchema,
        number: z.string().nullable(),
        member_id: uuidSchema.nullable(),
      })
      .nullable(),
    created_at: instantSchema,
  })
  .transform((movement) => ({
    id: movement.id,
    type: movement.type,
    amount: movement.amount,
    /** What it was made for; `null` for an opening or a difference. */
    origin: movement.origin && {
      type: movement.origin.type,
      id: movement.origin.id,
      number: movement.origin.number,
      memberId: movement.origin.member_id,
    },
    at: movement.created_at,
  }));

export type TillMovement = z.output<typeof tillMovementSchema>;
export const tillMovementPageSchema = pageSchema(tillMovementSchema);

/** The till the caller holds, and what moved through it on their day. */
export const myTillSchema = z
  .object({
    business_date: businessDateSchema.nullable(),
    denominations: z.array(decimalSchema).readonly(),
    till: tillSchema.nullable(),
    session: tillSessionSchema.nullable(),
    totals: z
      .array(
        z.object({
          type: z.enum(MOVEMENT_TYPES),
          count: z.number().int(),
          amount: decimalSchema,
        }),
      )
      .readonly(),
  })
  .transform((mine) => ({
    businessDate: mine.business_date,
    /** The notes and coins a count may name; empty where the institution states none. */
    denominations: mine.denominations,
    held: mine.till && mine.session ? { till: mine.till, session: mine.session } : null,
    totals: mine.totals,
  }));

export type MyTill = z.output<typeof myTillSchema>;
export type HeldTill = NonNullable<MyTill['held']>;
