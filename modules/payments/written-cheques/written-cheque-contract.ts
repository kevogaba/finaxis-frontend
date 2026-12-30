import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { decimalSchema } from '@/modules/accounting/reports/report-contract';

/** The cheques the institution writes to pay members (`/api/v1/cheques`, `direction=OUT`, platform #580,
 * ADR 0067 M12). Amounts are decimal strings. */

export const WRITTEN_STATUSES = ['ISSUED', 'PRESENTED', 'CANCELLED'] as const;
export type WrittenStatus = (typeof WRITTEN_STATUSES)[number];

const writtenChequeSchema = z
  .object({
    id: uuidSchema,
    direction: z.literal('OUT'),
    status: z.enum(WRITTEN_STATUSES),
    payout_id: uuidSchema,
    number: z.string(),
    member_id: uuidSchema,
    branch_id: uuidSchema,
    amount: decimalSchema,
    currency_code: z.string(),
    settlement_account_id: uuidSchema,
    cheque_number: z.string(),
    cheque_date: businessDateSchema,
    settled_on: businessDateSchema.nullable(),
    settled_journal_id: uuidSchema.nullable(),
    recorded_by: uuidSchema.nullable(),
    recorded_at: instantSchema,
  })
  .transform((cheque) => ({
    id: cheque.id,
    status: cheque.status,
    payoutId: cheque.payout_id,
    payoutNumber: cheque.number,
    memberId: cheque.member_id,
    /** The branch that owes the money. */
    branchId: cheque.branch_id,
    amount: cheque.amount,
    currencyCode: cheque.currency_code,
    /** The bank account it is written on. */
    accountId: cheque.settlement_account_id,
    chequeNumber: cheque.cheque_number,
    /** The business date it was written. */
    writtenOn: cheque.cheque_date,
    /** When the bank paid it, or it was cancelled. */
    settledOn: cheque.settled_on,
    settledJournalId: cheque.settled_journal_id,
    recordedBy: cheque.recorded_by,
    recordedAt: cheque.recorded_at,
  }));

export type WrittenCheque = z.output<typeof writtenChequeSchema>;
export const writtenChequePageSchema = pageSchema(writtenChequeSchema);

/** One cheque of either kind. A member's own comes back as `null`: it has a page elsewhere. */
export const writtenChequeDetailsSchema = z.union([
  z.object({ cheque: writtenChequeSchema }).transform(({ cheque }) => cheque),
  z.object({ cheque: z.object({ direction: z.literal('IN') }) }).transform(() => null),
]);
