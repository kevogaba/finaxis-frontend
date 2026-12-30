import { z } from 'zod';
import { decimalSchema } from '@/modules/accounting/reports/report-contract';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** The cheques members pay with, and those the institution draws (`/api/v1/cheques`, platform #580, ADR
 * 0067 M12). Amounts are decimal strings. */

/** Where a cheque a member paid with is on its way. */
export const RECEIVED_STATUSES = ['RECEIVED', 'CLEARED', 'BOUNCED'] as const;
export type ReceivedStatus = (typeof RECEIVED_STATUSES)[number];

export const BOUNCE_REASONS = [
  ...(['INSUFFICIENT_FUNDS', 'ACCOUNT_CLOSED', 'PAYMENT_STOPPED'] as const),
  ...(['NOT_IN_ORDER', 'OTHER', 'RECORDED_IN_ERROR'] as const),
] as const;
export type BounceReason = (typeof BOUNCE_REASONS)[number];

/** A member's cheque: one of the institution's own is another record and doesn't parse as this. */
const receivedChequeSchema = z
  .object({
    id: uuidSchema,
    direction: z.literal('IN'),
    status: z.enum(RECEIVED_STATUSES),
    receipt_id: uuidSchema,
    number: z.string(),
    member_id: uuidSchema.nullable(),
    branch_id: uuidSchema,
    amount: decimalSchema,
    currency_code: z.string(),
    settlement_account_id: uuidSchema,
    cheque_number: z.string(),
    bank_code: z.string().nullable(),
    cheque_date: businessDateSchema,
    settled_on: businessDateSchema.nullable(),
    settled_journal_id: uuidSchema.nullable(),
    bounce_reason: z.enum(BOUNCE_REASONS).nullable(),
    bounce_fee: decimalSchema.nullable(),
    bounce_fee_paid: decimalSchema.nullable(),
    recorded_by: uuidSchema.nullable(),
    recorded_at: instantSchema,
  })
  .transform((cheque) => ({
    id: cheque.id,
    status: cheque.status,
    receiptId: cheque.receipt_id,
    receiptNumber: cheque.number,
    memberId: cheque.member_id,
    branchId: cheque.branch_id,
    amount: cheque.amount,
    currencyCode: cheque.currency_code,
    /** The bank account it is paid into. */
    accountId: cheque.settlement_account_id,
    chequeNumber: cheque.cheque_number,
    bankCode: cheque.bank_code,
    chequeDate: cheque.cheque_date,
    /** When it cleared or bounced. */
    settledOn: cheque.settled_on,
    settledJournalId: cheque.settled_journal_id,
    bounceReason: cheque.bounce_reason,
    bounceFee: cheque.bounce_fee,
    bounceFeePaid: cheque.bounce_fee_paid,
    recordedBy: cheque.recorded_by,
    recordedAt: cheque.recorded_at,
  }));

export type ReceivedCheque = z.output<typeof receivedChequeSchema>;
export const receivedChequePageSchema = pageSchema(receivedChequeSchema);

/** One cheque of either kind. The institution's own comes back as `null`: it has a page elsewhere. */
export const chequeDetailsSchema = z.union([
  z
    .object({ cheque: receivedChequeSchema, drawer: z.string().nullable() })
    .transform(({ cheque, drawer }) => ({
      cheque,
      /** Who drew it, where it wasn't the member. */
      drawer,
    })),
  z.object({ cheque: z.object({ direction: z.literal('OUT') }) }).transform(() => null),
]);
