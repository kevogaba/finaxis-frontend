import {
  currencyFractionDigits,
  fractionDigitsOf,
  trimTrailingZeros,
} from '@/lib/accounting/money';

/** An amount as somebody types it, before its currency judges the decimals. */
export const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;

/** What is wrong with an optional limit somebody typed. The decimals are judged where the currency is
 * known. */
export function cashLimitProblem(value: string, currencyCode: string | null): string | null {
  if (value === '') return null;
  if (!AMOUNT.test(value)) return 'Enter an amount, such as 50000.';
  if (currencyCode === null) return null;
  const digits = currencyFractionDigits(currencyCode);
  if (fractionDigitsOf(trimTrailingZeros(value)) <= digits) return null;
  return digits === 0
    ? `${currencyCode} has no decimals. Enter a whole amount.`
    : `Use at most ${digits} decimals for ${currencyCode}.`;
}
