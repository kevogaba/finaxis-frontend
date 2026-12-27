import { z } from 'zod';
import { toWireDate } from '@/lib/accounting/wire-date';
import { UUID_PATTERN } from '@/lib/api/wire';
import { cashAmount } from '../transfers/transfer-form';

/** What recording a member's cheque asks, read by the forms and by their Server Actions. */

export const CODE_MAX = 20;
export const DRAWER_MAX = 200;

export const startChequeSchema = z.object({
  memberNumber: z
    .string()
    .trim()
    .min(1, { error: "Enter the member's number.", abort: true })
    .max(100, 'Keep this to 100 characters.'),
});
export type StartChequeValues = z.output<typeof startChequeSchema>;

/** The bank account a cheque is paid into and the account where it waits, as one choice. */
export const accountPair = (bankId: string, clearingId: string) => `${bankId}:${clearingId}`;
const isPair = (value: string): boolean => {
  const ids = value.split(':');
  return ids.length === 2 && ids.every((id) => UUID_PATTERN.test(id));
};

/** Letters and digits; the platform keeps them in capitals and without spaces. */
export const chequeCode = (missing: string) =>
  z
    .string()
    .transform((value) => value.replace(/\s/g, '').toUpperCase())
    .refine((value) => value !== '', { error: missing, abort: true })
    .refine((value) => value.length <= CODE_MAX, {
      error: `Keep this to ${CODE_MAX} letters and digits.`,
      abort: true,
    })
    .refine((value) => /^[0-9A-Z]+$/.test(value), 'Use letters and digits only.');

const EARLIEST = '1900-01-01';

/** `today` is today's business date, `yyyy-mm-dd`. */
export const chequeSchema = (currencyCode: string, today: string) =>
  z.object({
    amount: cashAmount(currencyCode),
    chequeNumber: chequeCode('Enter the number printed on the cheque.'),
    bankCode: chequeCode('Enter the code of the bank.'),
    chequeDate: z.iso
      .date({ error: 'Enter the date on the cheque.', abort: true })
      .refine((day) => day <= today, "This is after today's business date.")
      .refine((day) => day >= EARLIEST, 'Check the year.'),
    drawer: z.string().trim().max(DRAWER_MAX, `Keep this to ${DRAWER_MAX} characters.`),
    accounts: z.string().refine(isPair, 'Choose the bank account it is paid into.'),
  });
export type ChequeValues = z.output<ReturnType<typeof chequeSchema>>;

export function chequeBody(memberId: string, values: ChequeValues) {
  const [bankAccountId, clearingAccountId] = values.accounts.split(':');
  return {
    clearing_account_id: clearingAccountId,
    bank_account_id: bankAccountId,
    member_id: memberId,
    amount: values.amount,
    cheque_number: values.chequeNumber,
    bank_code: values.bankCode,
    cheque_date: toWireDate(values.chequeDate),
    drawer: values.drawer || null,
  };
}
