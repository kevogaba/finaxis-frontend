import { describe, expect, it } from 'vitest';

import {
  basisPointsAsPercent,
  absoluteAmount,
  compareAmounts,
  convertAmount,
  currencyFractionDigits,
  divideAmounts,
  formatAmount,
  formatDecimal,
  formatSignedAmount,
  fractionDigitsOf,
  signedSide,
  trimToFractionDigits,
  trimToMinorUnit,
  trimTrailingZeros,
  isBalanced,
  isPositiveAmount,
  subtractAmounts,
  sumAmounts,
} from './money';

describe('divideAmounts', () => {
  it('says how many times an amount goes in, and what is left', () => {
    expect(divideAmounts('16250.00', '100')).toEqual({ times: '162', rest: '50.00' });
    expect(divideAmounts('100', '0.30')).toEqual({ times: '333', rest: '0.10' });
    expect(divideAmounts('99.99', '100.00')).toEqual({ times: '0', rest: '99.99' });
  });
});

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

describe('convertAmount', () => {
  it('multiplies exactly and rounds half-even to the functional currency', () => {
    expect(convertAmount('100.00', '129.5000000000', 'KES')).toBe('12950.00');
    expect(convertAmount('1.00', '0.125', 'KES')).toBe('0.12');
    expect(convertAmount('1.00', '0.135', 'KES')).toBe('0.14');
    expect(convertAmount('1', '1', 'UGX')).toBe('1');
  });

  it('keeps 17 integer digits exact', () => {
    expect(convertAmount('98765432109876543.21', '1', 'KES')).toBe('98765432109876543.21');
  });
});

describe('currencyFractionDigits', () => {
  it('is 2 for KES and USD, 0 for UGX', () => {
    expect(currencyFractionDigits('KES')).toBe(2);
    expect(currencyFractionDigits('USD')).toBe(2);
    expect(currencyFractionDigits('UGX')).toBe(0);
  });

  it('is 0 for a zero-decimal currency (JPY), 2 for KES, 3 for a three-decimal one (KWD)', () => {
    expect(currencyFractionDigits('JPY')).toBe(0);
    expect(currencyFractionDigits('KES')).toBe(2);
    expect(currencyFractionDigits('KWD')).toBe(3);
  });
});

describe('trimToMinorUnit by currency digits', () => {
  it('keeps the minor unit of a 0, 2 or 3 digit currency and never rounds', () => {
    expect(trimToMinorUnit('1000.000000', 'JPY')).toBe('1000');
    expect(trimToMinorUnit('1000.500000', 'JPY')).toBe('1000.5');
    expect(trimToMinorUnit('129.500000', 'KES')).toBe('129.50');
    expect(trimToMinorUnit('1.000000', 'KWD')).toBe('1.000');
    expect(trimToMinorUnit('1.125000', 'KWD')).toBe('1.125');
  });
});

describe('formatAmount currency display', () => {
  it('prints the ISO code when asked, in every locale', () => {
    const text = formatAmount('1000.00', 'USD', 'en-GB', 'code').replace(/\u00a0/g, ' ');
    expect(text).toBe('USD 1,000.00');
    expect(formatSignedAmount('1000.00', 'USD').replace(/\u00a0/g, ' ')).toBe('USD 1,000.00 Dr');
  });
});

describe('trimTrailingZeros', () => {
  it('drops zeros after the point and the point itself, never a whole digit', () => {
    expect(trimTrailingZeros('129.5000000000')).toBe('129.5');
    expect(trimTrailingZeros('1.0000000000')).toBe('1');
    expect(trimTrailingZeros('100')).toBe('100');
    expect(trimTrailingZeros('0.000100')).toBe('0.0001');
  });
});

describe('trimToMinorUnit', () => {
  it('drops trailing zeros beyond the currency minor unit and never rounds', () => {
    expect(trimToMinorUnit('1000.000000', 'KES')).toBe('1000.00');
    expect(trimToMinorUnit('1000.000000', 'UGX')).toBe('1000');
    expect(trimToMinorUnit('129.500000', 'KES')).toBe('129.50');
    expect(trimToMinorUnit('1.125000', 'KES')).toBe('1.125');
    expect(trimToMinorUnit('10', 'KES')).toBe('10');
    expect(trimToMinorUnit('10.5', 'KES')).toBe('10.5');
  });
});

describe('fractionDigitsOf', () => {
  it('counts the digits after the decimal point, as written', () => {
    expect(fractionDigitsOf('10')).toBe(0);
    expect(fractionDigitsOf('10.5')).toBe(1);
    expect(fractionDigitsOf('-0.125000')).toBe(6);
  });
});

describe('isPositiveAmount', () => {
  it('refuses zero and negatives', () => {
    expect(isPositiveAmount('0.01')).toBe(true);
    expect(isPositiveAmount('0')).toBe(false);
    expect(isPositiveAmount('0.000')).toBe(false);
    expect(isPositiveAmount('-1')).toBe(false);
  });
});

describe('subtractAmounts', () => {
  it('subtracts exactly across scales', () => {
    expect(subtractAmounts('10.5', '0.25')).toBe('10.25');
    expect(subtractAmounts('0.25', '10.5')).toBe('-10.25');
    expect(subtractAmounts('5.00', '5')).toBe('0.00');
  });
});

describe('trimToFractionDigits', () => {
  it('drops only zeros beyond the given minimum and never rounds', () => {
    expect(trimToFractionDigits('1000.000000', 2)).toBe('1000.00');
    expect(trimToFractionDigits('0.125000', 2)).toBe('0.125');
    expect(trimToFractionDigits('0', 2)).toBe('0');
    expect(trimToFractionDigits('98765432110379258.210000', 2)).toBe('98765432110379258.21');
  });

  it('agrees with trimToMinorUnit for the currency minor unit', () => {
    expect(trimToMinorUnit('1000.000000', 'UGX')).toBe(trimToFractionDigits('1000.000000', 0));
    expect(trimToMinorUnit('129.500000', 'KES')).toBe(trimToFractionDigits('129.500000', 2));
  });
});

describe('signedSide and absoluteAmount', () => {
  it('reads a positive as DEBIT, a negative as CREDIT and zero as no side', () => {
    expect(signedSide('1000.00')).toBe('DEBIT');
    expect(signedSide('-134215.00')).toBe('CREDIT');
    expect(signedSide('0')).toBeNull();
    expect(signedSide('0.000000')).toBeNull();
  });

  it('treats -0.00 as no side and strips only the sign for the magnitude', () => {
    expect(signedSide('-0.00')).toBeNull();
    expect(absoluteAmount('-0.00')).toBe('0.00');
    expect(absoluteAmount('0.00')).toBe('0.00');
    expect(absoluteAmount('-134215.00')).toBe('134215.00');
  });
});

describe('formatDecimal', () => {
  it('keeps every digit of a 17-integer-digit value and groups it', () => {
    expect(formatDecimal('98765432110379258.21', 'en-US')).toBe('98,765,432,110,379,258.21');
  });

  it('shows at least two fraction digits and never rounds beyond the amount scale', () => {
    expect(formatDecimal('0', 'en-US')).toBe('0.00');
    expect(formatDecimal('10', 'en-US')).toBe('10.00');
    expect(formatDecimal('10.5', 'en-US')).toBe('10.50');
    expect(formatDecimal('0.125000', 'en-US')).toBe('0.125000');
  });

  it('never renders negative zero with a sign', () => {
    expect(formatDecimal('-0.00', 'en-US')).toBe('0.00');
  });
});

describe('formatSignedAmount', () => {
  // Intl separates the code and the figure with a no-break space (U+00A0).
  it('reads a positive as Dr and a negative as Cr, with the currency', () => {
    expect(formatSignedAmount('1000.00', 'KES', 'en-GB')).toBe('KES\u00a01,000.00 Dr');
    expect(formatSignedAmount('-134215.00', 'KES', 'en-GB')).toBe('KES\u00a0134,215.00 Cr');
  });

  it('shows zero with no suffix', () => {
    expect(formatSignedAmount('0', 'KES', 'en-GB')).toBe('KES\u00a00.00');
    expect(formatSignedAmount('-0.00', 'KES', 'en-GB')).toBe('KES\u00a00.00');
  });

  it('formats without a currency when none is known', () => {
    expect(formatSignedAmount('-41000.00', null)).toBe('41,000.00 Cr');
  });

  it('keeps a credit closing as a Cr figure, never a minus', () => {
    expect(formatSignedAmount('-98765432110379258.21', 'KES', 'en-GB')).not.toContain('-');
    expect(formatSignedAmount('-98765432110379258.21', 'KES', 'en-GB')).toContain(' Cr');
  });
});

describe('basisPointsAsPercent', () => {
  it.each([
    ['0', '0'],
    ['1', '0.01'],
    ['50', '0.5'],
    ['100', '1'],
    ['125', '1.25'],
    ['10000', '100'],
  ])('%s basis points is %s%%', (basisPoints, percent) => {
    expect(basisPointsAsPercent(basisPoints)).toBe(percent);
  });
});
