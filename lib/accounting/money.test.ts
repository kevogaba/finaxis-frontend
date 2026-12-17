import { describe, expect, it } from 'vitest';

import { compareAmounts, formatAmount, isBalanced, sumAmounts } from './money';

describe('compareAmounts', () => {
  it('treats differing scales of the same value as equal', () => {
    expect(compareAmounts('10.5', '10.50')).toBe(0);
  });

  it('orders values exactly above 2^53', () => {
    expect(compareAmounts('9007199254740993.00', '9007199254740992.99')).toBe(1);
    expect(compareAmounts('9007199254740992.99', '9007199254740993.00')).toBe(-1);
  });

  it('orders negatives below zero', () => {
    expect(compareAmounts('-0.01', '0')).toBe(-1);
    expect(compareAmounts('-5', '-4.99')).toBe(-1);
  });

  it('treats -0.00 as equal to 0.00', () => {
    expect(compareAmounts('-0.00', '0.00')).toBe(0);
  });
});

describe('sumAmounts', () => {
  it('returns 0 for no values', () => {
    expect(sumAmounts([])).toBe('0');
  });

  it('sums exactly above 2^53 at the widest input scale', () => {
    expect(sumAmounts(['9007199254740993.10', '0.90'])).toBe('9007199254740994.00');
  });

  it('keeps the widest scale across mixed inputs', () => {
    expect(sumAmounts(['10.5', '0.125'])).toBe('10.625');
    expect(sumAmounts(['10.5', '2'])).toBe('12.5');
  });

  it('handles negatives', () => {
    expect(sumAmounts(['-1.25', '0.25'])).toBe('-1.00');
  });

  it('renders zero without a sign', () => {
    expect(sumAmounts(['-0.00', '0.00'])).toBe('0.00');
  });
});

describe('isBalanced', () => {
  it('is true when debits equal credits exactly', () => {
    expect(isBalanced(['100.00', '50.5'], ['150.50'])).toBe(true);
  });

  it('is false when they differ by the smallest unit', () => {
    expect(isBalanced(['100.00', '50.5'], ['150.51'])).toBe(false);
  });

  it('is true for two empty sides', () => {
    expect(isBalanced([], [])).toBe(true);
  });

  it('compares large amounts exactly', () => {
    expect(isBalanced(['9007199254740993.00'], ['9007199254740993.00'])).toBe(true);
    expect(isBalanced(['9007199254740993.00'], ['9007199254740992.00'])).toBe(false);
  });
});

describe('formatAmount', () => {
  it('formats a currency amount with grouping and two decimals', () => {
    expect(formatAmount('1234.50', 'KES', 'en-KE')).toContain('1,234.50');
  });

  it('pads a single-decimal input to the widest of its scale and two', () => {
    expect(formatAmount('10.5', 'KES', 'en-KE')).toContain('10.50');
  });

  it('formats values above 2^53 without precision loss', () => {
    expect(formatAmount('9007199254740993.10', 'USD', 'en-US')).toContain(
      '9,007,199,254,740,993.10',
    );
  });

  // The formatter takes the decimal string itself (Intl.NumberFormat v3), not a JavaScript number,
  // so digits past the 17th significant place survive. A runtime that coerced the string would
  // print 0.12345678901234568 here.
  it('formats a string beyond double precision digit for digit', () => {
    expect(formatAmount('0.1234567890123456789', 'USD', 'en-US')).toBe('$0.1234567890123456789');
  });

  it('renders negative zero as zero', () => {
    const formatted = formatAmount('-0.00', 'USD', 'en-US');
    expect(formatted).toContain('0.00');
    expect(formatted).not.toContain('-');
  });

  it('throws RangeError for malformed amounts', () => {
    expect(() => formatAmount('1,000', 'KES', 'en-KE')).toThrow(RangeError);
    expect(() => formatAmount('', 'KES', 'en-KE')).toThrow(RangeError);
    expect(() => formatAmount('1e3', 'KES', 'en-KE')).toThrow(RangeError);
  });
});

describe('amount validation', () => {
  it('throws RangeError for malformed input in every helper', () => {
    expect(() => compareAmounts('abc', '1')).toThrow(RangeError);
    expect(() => compareAmounts('1', '.5')).toThrow(RangeError);
    expect(() => compareAmounts('+1', '1')).toThrow(RangeError);
    expect(() => sumAmounts(['1', 'x'])).toThrow(RangeError);
    expect(() => isBalanced(['1.'], ['1'])).toThrow(RangeError);
  });
});
