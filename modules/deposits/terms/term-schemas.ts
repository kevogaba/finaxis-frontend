import { z } from 'zod';
import { isPositiveAmount, sumAmounts } from '@/lib/accounting/money';
import { movingProblem } from '../transfers/transfer-rules';
import { TERM_INSTRUCTIONS } from './term-contract';
import type { TermMode } from './term-rules';

/** The one form of a fixed or call deposit's money. Which fields it shows depends on what it does, so a
 * field that isn't shown is empty. Read by the form and, less strictly, by its Server Action. */

const shape = {
  /** The savings account the money comes from; empty when it is already in this one. */
  from: z.union([z.uuid(), z.literal('')]),
  amount: z.string().trim(),
  months: z.string().trim(),
  instruction: z.union([z.enum(TERM_INSTRUCTIONS), z.literal('')]),
  to: z.union([z.uuid(), z.literal('')]),
  signedBy: z.array(z.uuid()).max(50),
};
export const sentTermSchema = z.object({
  ...shape,
  amount: z
    .string()
    .trim()
    .regex(/^(\d{1,17}(\.\d{1,6})?)?$/, 'Enter an amount, such as 1500.'),
  months: z
    .string()
    .trim()
    .regex(/^\d{0,4}$/, 'Enter a whole number of months.'),
});
export type TermValues = z.output<typeof sentTermSchema>;
export const EMPTY_TERM: TermValues = {
  ...{ from: '', amount: '', months: '', instruction: '', to: '', signedBy: [] },
};

export interface TermLimits {
  mode: TermMode;
  /** Whether it asks for the months and what happens at the end: a call deposit asks for neither when it
   * is placed. */
  fixed: boolean;
  /** `null` where the product's rules can't be read. */
  months: { min: number; max: number } | null;
  /** What the account holds already. */
  balance: string;
  currencyCode: string;
  sources: readonly { id: string; free: string }[];
  /** `null` for an individual, who signs alone. */
  requiredSignatories: number | null;
}

export const asksForEnd = ({ mode, fixed }: Pick<TermLimits, 'mode' | 'fixed'>) =>
  mode !== 'place' || fixed;

/** The money the deposit would start with. */
export const principalOf = (
  balance: string,
  { from, amount }: Pick<TermValues, 'from' | 'amount'>,
) =>
  from !== '' && /^\d+(\.\d+)?$/.test(amount.trim())
    ? sumAmounts([balance, amount.trim()])
    : balance;

export const termFormSchema = (limits: TermLimits) =>
  z.object(shape).superRefine((values, context) => {
    const refuse = (path: keyof typeof shape, message: string) => {
      context.addIssue({ code: 'custom', path: [path], message });
    };
    if (limits.mode === 'place') {
      const source = limits.sources.find(({ id }) => id === values.from);
      if (source) {
        const problem = movingProblem(values.amount, source.free, limits.currencyCode);
        if (problem) refuse('amount', problem);
      } else if (!isPositiveAmount(limits.balance)) {
        refuse('from', 'This account is empty. Choose where the money comes from.');
      }
      if (limits.fixed) {
        const months = /^\d{1,4}$/.test(values.months) ? Number(values.months) : 0;
        const { min, max } = limits.months ?? { min: 1, max: 600 };
        if (months < min || months > max) {
          refuse(
            'months',
            limits.months === null
              ? 'Enter a whole number of months.'
              : min === max
                ? `This product runs for ${String(min)} months.`
                : `Enter from ${String(min)} to ${String(max)} months.`,
          );
        }
      }
    }
    if (!asksForEnd(limits)) return;
    if (values.instruction === '') refuse('instruction', 'Choose what happens at the end.');
    if (values.instruction === 'TRANSFER' && values.to === '') {
      refuse('to', 'Choose the account.');
    }
    const required = limits.requiredSignatories;
    if (
      values.instruction === 'PAY_OUT' &&
      required !== null &&
      values.signedBy.length < required
    ) {
      refuse(
        'signedBy',
        required === 1 ? 'Tick who signed.' : `Tick at least ${String(required)} of them.`,
      );
    }
  });

/** What the platform is told about the end, or `null` when the form didn't ask. */
export const maturityBody = ({ instruction, to, signedBy }: TermValues) =>
  instruction === ''
    ? null
    : {
        instruction,
        transfer_to_savings_account_id: instruction === 'TRANSFER' ? to : null,
        signed_by: instruction === 'PAY_OUT' ? signedBy : [],
      };

export const placeBody = (values: TermValues) => ({
  months: values.months === '' ? null : Number(values.months),
  maturity: maturityBody(values),
  funding:
    values.from === '' ? null : { from_savings_account_id: values.from, amount: values.amount },
});

export const endEarlySchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Say why, in at least 3 characters.')
    .max(500, 'Use at most 500 characters.'),
});
export type EndEarlyValues = z.output<typeof endEarlySchema>;
