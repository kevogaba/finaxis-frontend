import { z } from 'zod';
import { ANOTHER_MEMBER, BY_ORDER, movingProblem, OWED } from './transfer-rules';

/** The forms that move savings inside the society, read by the forms and by their Server Actions. */

const amountOf = (most: string, currencyCode: string) =>
  z
    .string()
    .trim()
    .superRefine((amount, context) => {
      const problem = movingProblem(amount, most, currencyCode);
      if (problem) context.addIssue({ code: 'custom', message: problem });
    });

export const moveMoneySchema = (limits: {
  most: string;
  currencyCode: string;
  /** `null` for an individual, who signs alone. */
  requiredSignatories: number | null;
}) =>
  z
    .object({
      to: z.string().min(1, 'Choose where the money goes.'),
      number: z.string().trim().max(100),
      amount: amountOf(limits.most, limits.currencyCode),
      signedBy: z.array(z.uuid()).max(50),
    })
    .superRefine(({ to, number, signedBy }, context) => {
      if (to !== ANOTHER_MEMBER) return;
      if (number === '') {
        context.addIssue({
          code: 'custom',
          path: ['number'],
          message: 'Enter the number of the savings account.',
        });
      }
      const required = limits.requiredSignatories;
      if (required !== null && signedBy.length < required) {
        context.addIssue({
          code: 'custom',
          path: ['signedBy'],
          message:
            required === 1 ? 'Tick who signed.' : `Tick at least ${String(required)} of them.`,
        });
      }
    });
export type MoveMoneyValues = z.output<ReturnType<typeof moveMoneySchema>>;

export const payOwedSchema = (most: string, currencyCode: string) =>
  z.object({
    obligation: z.enum([BY_ORDER, ...OWED], 'Choose what to pay.'),
    amount: amountOf(most, currencyCode),
  });
export type PayOwedValues = z.output<ReturnType<typeof payOwedSchema>>;

/** What the Server Actions check again: the platform knows the limits. */
const sentAmount = z
  .string()
  .trim()
  .regex(/^\d{1,17}(\.\d{1,6})?$/, 'Enter an amount, such as 1500.');
export const sentMoveSchema = z.object({
  amount: sentAmount,
  signedBy: z.array(z.uuid()).max(50),
});
export const sentPayOwedSchema = z.object({
  obligation: z.enum([BY_ORDER, ...OWED]),
  amount: sentAmount,
});
