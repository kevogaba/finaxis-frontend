import { describe, expect, it } from 'vitest';
import { comparativeSpanLabel, joinComparativeLines } from './report-comparison';

const CASH = {
  accountId: 'a1',
  accountCode: '1000-1.2',
  accountName: 'Savings at bank',
  amount: '100.00',
};
const LOANS = { accountId: 'a2', accountCode: '1000-2.1', accountName: 'Loans', amount: '50.00' };
const USD = {
  accountId: 'a3',
  accountCode: '1000-3.2',
  accountName: 'USD account',
  amount: '129500.00',
  ownCurrency: { code: 'USD', amount: '1000.00' },
};

describe('joinComparativeLines', () => {
  it('sets an account of both years on one line', () => {
    expect(joinComparativeLines([CASH], [{ ...CASH, amount: '80.00' }])).toEqual([
      { ...CASH, comparativeAmount: '80.00' },
    ]);
  });

  it('an account of one year only is zero in the other, and the lines stay in code order', () => {
    expect(joinComparativeLines([USD, CASH], [LOANS])).toEqual([
      { ...CASH, comparativeAmount: '0' },
      { ...LOANS, amount: '0', comparativeAmount: '50.00' },
      { ...USD, comparativeAmount: '0', ownCurrency: { ...USD.ownCurrency, comparative: '0' } },
    ]);
  });

  it('a foreign account keeps both years of its own currency, also when only the earlier has one', () => {
    const earlier = { ...USD, amount: '90000.00', ownCurrency: { code: 'USD', amount: '900.00' } };
    expect(joinComparativeLines([USD], [earlier])[0]?.ownCurrency).toEqual({
      code: 'USD',
      amount: '1000.00',
      comparative: '900.00',
    });
    expect(joinComparativeLines([], [earlier])[0]?.ownCurrency).toEqual({
      code: 'USD',
      amount: '0',
      comparative: '900.00',
    });
  });
});

describe('comparativeSpanLabel', () => {
  it('names the window', () => {
    expect(comparativeSpanLabel('01-01-2025', '07-09-2025')).toBe('1 Jan 2025 to 7 Sep 2025');
  });

  it('says so when no day of the window has a match a year earlier', () => {
    expect(comparativeSpanLabel('01-03-2027', '28-02-2027')).toBe(
      'A year earlier (no matching day)',
    );
  });
});
