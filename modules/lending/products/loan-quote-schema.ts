import { z } from 'zod';
import { amountProblem } from './loan-product-schemas';

/** The calculator's fields. What the product allows is the platform's to say. */
export const quoteFormSchema = (currencyCode: string) =>
  z.object({
    product: z.string().min(1, 'Choose a product.'),
    amount: z
      .string()
      .trim()
      .superRefine((value, context) => {
        const message = amountProblem(value, currencyCode);
        if (message !== null) context.addIssue({ code: 'custom', message });
      }),
    instalments: z
      .string()
      .trim()
      .regex(/^[1-9]\d{0,2}$/, 'Enter a whole number, such as 12.'),
    startsOn: z.string(),
  });
export type QuoteFormValues = z.output<ReturnType<typeof quoteFormSchema>>;
