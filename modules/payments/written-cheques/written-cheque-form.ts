import { z } from 'zod';
import { UUID_PATTERN } from '@/lib/api/wire';
import { chequeCode } from '../cheques/cheque-form';

/** What writing a cheque asks, read by the form and by its Server Action. */
export const writeChequeSchema = z.object({
  accountId: z.string().regex(UUID_PATTERN, 'Choose the account it is written on.'),
  chequeNumber: chequeCode('Enter the number printed on the cheque.'),
});
export type WriteChequeValues = z.output<typeof writeChequeSchema>;
