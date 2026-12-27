import { z } from 'zod';
import { compareAmounts, convertAmount, subtractAmounts, sumAmounts } from '@/lib/accounting/money';
import { cashLimitProblem } from '../cash-limit';

/**
 * How a till is counted, read by the form and by its Server Action. Where the institution states its
 * notes and coins (`cash_denominations`) each is counted; otherwise only the total is asked for, and
 * sent as one "note" of that value, which the platform takes then.
 */

export const REASON_MAX = 500;
const COUNT = /^\d{1,6}$/;

export interface CountValues {
  counts: { value: string; count: string }[];
  total: string;
  reason: string;
}

/** What `count` pieces of `value` come to; nothing typed, or not a number, is none. */
export const lineAmount = (value: string, count: string, currencyCode: string): string =>
  convertAmount(value, COUNT.test(count.trim()) ? count.trim() : '0', currencyCode);

/** What was counted, or `null` while the total can't be read. */
export function countedTotal(
  { counts, total }: Pick<CountValues, 'counts' | 'total'>,
  currencyCode: string,
): string | null {
  if (counts.length > 0) {
    return sumAmounts(counts.map(({ value, count }) => lineAmount(value, count, currencyCode)));
  }
  const typed = total.trim();
  return typed !== '' && cashLimitProblem(typed, currencyCode) === null ? typed : null;
}

/** `expected` is what the till should hold, `null` where only the platform judges it. */
export const countSchema = (currencyCode: string, expected: string | null) =>
  z
    .object({
      counts: z
        .array(
          z.object({
            value: z.string().regex(/^\d{1,17}(\.\d{1,6})?$/),
            count: z
              .string()
              .trim()
              .regex(/^(\d{1,6})?$/, 'Enter a whole number, or leave it empty.'),
          }),
        )
        .max(50),
      total: z.string().trim(),
      reason: z.string().trim().max(REASON_MAX, `Keep the reason to ${REASON_MAX} characters.`),
    })
    .superRefine((values, context) => {
      if (values.counts.length === 0) {
        const message =
          values.total === ''
            ? 'Enter what you counted. Enter 0 for an empty till.'
            : cashLimitProblem(values.total, currencyCode);
        if (message !== null) {
          context.addIssue({ code: 'custom', path: ['total'], message });
          return;
        }
      }
      const counted = countedTotal(values, currencyCode);
      if (expected === null || counted === null || compareAmounts(counted, expected) === 0) return;
      if (values.reason === '') {
        context.addIssue({
          code: 'custom',
          path: ['reason'],
          message: 'Say why the count is different.',
        });
      }
    });

/** Counted less expected. */
export const differenceOf = (counted: string, expected: string): string =>
  subtractAmounts(counted, expected);

export function countBody({ counts, total, reason }: CountValues) {
  const lines =
    counts.length > 0
      ? counts
          .filter(({ count }) => Number(count || '0') > 0)
          .map(({ value, count }) => ({ value, count: Number(count) }))
      : compareAmounts(total, '0') > 0
        ? [{ value: total, count: 1 }]
        : [];
  return { denominations: lines, variance_reason: reason || null };
}
