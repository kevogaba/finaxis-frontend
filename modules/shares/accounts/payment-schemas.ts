import { z } from 'zod';

/** The payment forms' rules, read by the forms and by their Server Actions. */

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
/** `RECEIPT_NUMBER_PATTERN` of the platform. */
const RECEIPT_NUMBER = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

export const payerSchema = z.object({
  memberNumber: z
    .string()
    .trim()
    .min(1, { error: "Enter the member's number.", abort: true })
    .max(100, 'Keep this to 100 characters.'),
});
export type PayerValues = z.output<typeof payerSchema>;

export const sharePaymentSchema = z.object({
  productId: z.uuid('Choose the share product.'),
  amount: z
    .string()
    .trim()
    .regex(AMOUNT, { error: 'Enter an amount, such as 1500.', abort: true })
    .refine((value) => /[1-9]/.test(value), 'Enter an amount above zero.'),
  receiptNumber: z
    .string()
    .trim()
    .min(1, { error: 'Enter the receipt number.', abort: true })
    .max(60, 'Keep this to 60 characters.')
    .regex(
      RECEIPT_NUMBER,
      'Start with a letter or a number, and use only letters, numbers and . _ / -',
    ),
});
export type SharePaymentValues = z.output<typeof sharePaymentSchema>;
