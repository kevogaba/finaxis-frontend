import { z } from 'zod';
import { sharePaymentSchema } from '../accounts/payment-schemas';

/** The transfer form's rules, read by the form and by its Server Action. */
export const askTransferSchema = z.object({
  amount: sharePaymentSchema.shape.amount,
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});
export type AskTransferValues = z.output<typeof askTransferSchema>;
