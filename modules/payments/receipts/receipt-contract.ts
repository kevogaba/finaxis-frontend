import { z } from 'zod';
import { decimalSchema } from '@/modules/accounting/reports/report-contract';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** Money the institution received and what it paid (`/api/v1/receipts`, platform #573 and #578, ADR
 * 0067 M5 to M7). Amounts are decimal strings. */

export const CHANNELS = [
  ...(['CASH', 'BANK', 'MOBILE_MONEY', 'CHEQUE'] as const),
  ...(['CHECK_OFF', 'INTERNAL'] as const),
] as const;
export type Channel = (typeof CHANNELS)[number];

export const RECEIPT_STATUSES = [
  ...(['ALLOCATED', 'UNCLEARED', 'IN_SUSPENSE'] as const),
  ...(['SPLIT', 'BOUNCED', 'REVERSED'] as const),
] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];

/** What a part of a receipt can pay. `HELD` is what is left over, kept for the member. */
export const OBLIGATION_TYPES = ['FEE', 'LOAN', 'SHARES', 'DEPOSIT'] as const;
export type ObligationType = (typeof OBLIGATION_TYPES)[number];
export const PART_TYPES = [...OBLIGATION_TYPES, 'HELD'] as const;
export type PartType = (typeof PART_TYPES)[number];

export const receiptSchema = z
  .object({
    id: uuidSchema,
    receipt_number: z.string(),
    channel: z.enum(CHANNELS),
    branch_id: uuidSchema,
    settlement_account_id: uuidSchema.nullable(),
    till_session_id: uuidSchema.nullable(),
    member_id: uuidSchema.nullable(),
    employer_id: uuidSchema.nullable(),
    amount: decimalSchema,
    currency_code: z.string(),
    business_date: businessDateSchema,
    value_date: businessDateSchema,
    reference: z.string(),
    status: z.enum(RECEIPT_STATUSES),
    recorded_by: uuidSchema,
    recorded_at: instantSchema,
    reversed_at: instantSchema.nullable(),
  })
  .transform((receipt) => ({
    id: receipt.id,
    number: receipt.receipt_number,
    channel: receipt.channel,
    branchId: receipt.branch_id,
    accountId: receipt.settlement_account_id,
    sessionId: receipt.till_session_id,
    memberId: receipt.member_id,
    employerId: receipt.employer_id,
    amount: receipt.amount,
    currencyCode: receipt.currency_code,
    businessDate: receipt.business_date,
    valueDate: receipt.value_date,
    reference: receipt.reference,
    status: receipt.status,
    recordedBy: receipt.recorded_by,
    recordedAt: receipt.recorded_at,
    reversedAt: receipt.reversed_at,
  }));

export type Receipt = z.output<typeof receiptSchema>;
export const receiptPageSchema = pageSchema(receiptSchema);

export const receiptDetailsSchema = z
  .object({
    receipt: receiptSchema,
    parts: z
      .array(
        z.object({
          id: uuidSchema,
          type: z.enum(PART_TYPES),
          reference: z.string(),
          branch_id: uuidSchema,
          amount: decimalSchema,
          journal_entry_id: uuidSchema,
        }),
      )
      .readonly(),
    payer_reference: z.string().nullable(),
  })
  .transform(({ receipt, parts, payer_reference }) => ({
    receipt,
    parts: parts.map((part) => ({
      id: part.id,
      type: part.type,
      reference: part.reference,
      branchId: part.branch_id,
      amount: part.amount,
      journalId: part.journal_entry_id,
    })),
    /** Who paid, where it wasn't the member. */
    payer: payer_reference,
  }));

export type ReceiptDetails = z.output<typeof receiptDetailsSchema>;

/** What is printed for the member: their number, never their name. */
export const slipSchema = z
  .object({
    organisation_name: z.string(),
    branch_name: z.string(),
    till_code: z.string().nullable(),
    receipt_number: z.string(),
    channel: z.enum(CHANNELS),
    member_number: z.string().nullable(),
    amount: decimalSchema,
    currency_code: z.string(),
    business_date: businessDateSchema,
    recorded_at: instantSchema,
    reference: z.string(),
    parts: z
      .array(z.object({ type: z.enum(PART_TYPES), reference: z.string(), amount: decimalSchema }))
      .readonly(),
    reversed: z.boolean(),
    uncleared: z.boolean(),
  })
  .transform((slip) => ({
    organisationName: slip.organisation_name,
    branchName: slip.branch_name,
    tillCode: slip.till_code,
    number: slip.receipt_number,
    channel: slip.channel,
    memberNumber: slip.member_number,
    amount: slip.amount,
    currencyCode: slip.currency_code,
    businessDate: slip.business_date,
    recordedAt: slip.recorded_at,
    reference: slip.reference,
    parts: slip.parts,
    undone: slip.reversed,
    uncleared: slip.uncleared,
  }));

export type Slip = z.output<typeof slipSchema>;

/** What a member can pay now and, where an amount was asked about, what it would pay. */
export const memberObligationsSchema = z
  .object({
    currency_code: z.string(),
    obligations: z
      .array(
        z.object({
          type: z.enum(OBLIGATION_TYPES),
          reference: z.string(),
          name: z.string().nullable(),
          branch_id: uuidSchema,
          due: decimalSchema,
          due_since: businessDateSchema.nullable(),
          accepts: decimalSchema.nullable(),
        }),
      )
      .readonly(),
    plan: z
      .object({
        parts: z
          .array(
            z.object({
              type: z.enum(OBLIGATION_TYPES),
              reference: z.string(),
              amount: decimalSchema,
            }),
          )
          .readonly(),
        held: decimalSchema,
      })
      .nullable(),
  })
  .transform((read) => ({
    currencyCode: read.currency_code,
    obligations: read.obligations.map((one) => ({
      type: one.type,
      reference: one.reference,
      name: one.name,
      branchId: one.branch_id,
      due: one.due,
      dueSince: one.due_since,
      /** The most it takes now; `null` where no limit is known. */
      accepts: one.accepts,
    })),
    plan: read.plan,
  }));

export type MemberObligations = z.output<typeof memberObligationsSchema>;
export type Obligation = MemberObligations['obligations'][number];
