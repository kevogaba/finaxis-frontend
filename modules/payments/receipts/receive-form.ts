import { z } from 'zod';
import { UUID_PATTERN } from '@/lib/api/wire';
import { cashAmount } from '../transfers/transfer-form';

/** What recording money that is already in an account asks first, read by the form and by its Server
 * Action. */

/** Stands for today where the business date can't be read: the platform then judges the day. */
export const LAST_DAY = '9999-12-31';

export const PAYER_CHOICES = {
  member: 'A member',
  employer: 'An employer, for its staff',
  unknown: 'Not known yet',
} as const;

/** `payerKnown` when the page opened for one member. */
export const startReceivingSchema = (currencyCode: string, payerKnown = false) =>
  z
    .object({
      accountId: z.string().regex(UUID_PATTERN, 'Choose where the money is.'),
      amount: cashAmount(currencyCode),
      from: z.enum(['member', 'employer', 'unknown'], { error: 'Choose who it is from.' }),
      memberNumber: z.string().trim().max(100, 'Keep this to 100 characters.'),
      employerId: z.string(),
    })
    .superRefine(({ from, memberNumber, employerId }, context) => {
      if (!payerKnown && from === 'member' && memberNumber === '') {
        context.addIssue({
          code: 'custom',
          path: ['memberNumber'],
          message: "Enter the member's number.",
        });
      }
      if (from === 'employer' && !UUID_PATTERN.test(employerId)) {
        context.addIssue({
          code: 'custom',
          path: ['employerId'],
          message: 'Choose the employer.',
        });
      }
    });
export type StartReceivingValues = z.output<ReturnType<typeof startReceivingSchema>>;
