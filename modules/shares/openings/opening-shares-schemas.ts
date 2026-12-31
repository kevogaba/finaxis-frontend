import { z } from 'zod';
import { toWireDate } from '@/lib/accounting/wire-date';
import { csvCell } from '@/modules/accounting/opening-balances/opening-detail-csv';
import { SHARES_CSV_HEADER } from './opening-shares-csv';

/** The forms' rules, read by the form and by its Server Action. */

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;

const amount = z
  .string()
  .trim()
  .regex(AMOUNT, { error: 'Enter an amount, such as 1500.', abort: true })
  .refine((value) => /[1-9]/.test(value), 'Enter an amount above zero.');
const firstPaidOn = z.union([z.literal(''), z.iso.date('Choose a valid date.')]);

export const memberSharesSchema = z.object({
  memberNumber: csvCell("Enter the member's number.", 40),
  productCode: csvCell('Choose the share product.', 20),
  amount,
  firstPaidOn,
});
export type MemberSharesValues = z.output<typeof memberSharesSchema>;

/** One member as the import's file, which is the way that finds a member by their number. */
export const memberSharesCsv = (values: MemberSharesValues): string =>
  `${SHARES_CSV_HEADER}\n${[
    values.memberNumber,
    values.productCode,
    values.amount,
    values.firstPaidOn === '' ? '' : toWireDate(values.firstPaidOn),
  ].join(',')}`;

/** What changes on a line that is there already. */
export const amendSharesFields = { amount, firstPaidOn };
