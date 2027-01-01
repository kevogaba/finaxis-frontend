import { z } from 'zod';
import { businessDateSchema, uuidSchema } from '@/lib/api/wire';
import { quotedChargeSchema } from '../products/loan-product-contract';

/** What paying an agreed loan out would do today (platform #610, ADR 0069 N13). Nothing is stored. */
export const payoutOutlookSchema = z
  .object({
    currency_code: z.string(),
    amount: z.string(),
    available: z.string(),
    parts_allowed: z.boolean(),
    charges: z.array(quotedChargeSchema),
    added_principal: z.string(),
    clears_loan_id: uuidSchema.nullable(),
    cleared: z.string(),
    net: z.string(),
    /** Those that passed too. */
    instalments: z.array(z.object({ due_on: businessDateSchema })),
    payer_bar: z.enum(['APPROVED_LAST', 'INTERESTED']).nullable(),
  })
  .transform((outlook) => ({
    currencyCode: outlook.currency_code,
    amount: outlook.amount,
    /** All that is left of the approved amount. */
    available: outlook.available,
    partsAllowed: outlook.parts_allowed,
    /** Only those this payout takes: the first one takes them all. */
    charges: outlook.charges,
    /** What the member owes more from today. */
    addedPrincipal: outlook.added_principal,
    clearsLoanId: outlook.clears_loan_id,
    cleared: outlook.cleared,
    net: outlook.net,
    /** When each payment falls due after it, those that passed too. */
    dueOn: outlook.instalments.map((line) => line.due_on),
    /** Why the reader may not pay this loan out. No setting changes it. */
    payerBar: outlook.payer_bar,
  }));
export type PayoutOutlook = z.output<typeof payoutOutlookSchema>;

/** What paying out answers: where the loan is now. */
export const paidOutSchema = z.object({ loan_id: uuidSchema });
