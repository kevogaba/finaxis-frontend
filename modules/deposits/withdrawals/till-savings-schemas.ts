import { z } from 'zod';
import { payCashSchema } from '@/modules/payments/cash-out/cash-out-form';
import { tillSavingsProblem, type TillAccount } from './till-savings-rules';
import { amountField, requireSigners, signedByField } from './withdrawal-schemas';

/** Savings taken out and paid at a till, as the form asks them. The identity is a reminder to the teller
 * alone: nothing keeps it. */
export const tillSavingsSchema = (accounts: readonly TillAccount[], cashInTill: string) =>
  z
    .object({
      accountId: z.string().min(1, 'Choose the account.'),
      amount: z.string().trim(),
      signedBy: signedByField,
      ...payCashSchema.shape,
    })
    .superRefine((values, context) => {
      const account = accounts.find(({ id }) => id === values.accountId);
      if (!account) return;
      const message = tillSavingsProblem(values.amount, account.outlook, cashInTill);
      if (message) context.addIssue({ code: 'custom', path: ['amount'], message });
      requireSigners(values, account.outlook.requiredSignatories, context);
    });
export type TillSavingsValues = z.output<ReturnType<typeof tillSavingsSchema>>;

/** What the Server Action checks again: the platform knows the limits. */
export const sentTillSavingsSchema = z.object({
  accountId: z.uuid('Choose the account.'),
  amount: amountField,
  signedBy: signedByField,
  ...payCashSchema.shape,
});
