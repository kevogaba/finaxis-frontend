import { describe, expect, it } from 'vitest';
import { journalTotals, lineFunctionalAmount, type LineAmounts } from './journal-balance';

const kes = (side: string, amount: string): LineAmounts => ({
  side,
  amount,
  currencyCode: 'KES',
});

describe('journalTotals', () => {
  it('two KES lines of 100.00 balance', () => {
    const totals = journalTotals([kes('DEBIT', '100.00'), kes('CREDIT', '100.00')], 'KES');
    expect(totals).toEqual({
      debit: '100.00',
      credit: '100.00',
      difference: '0.00',
      balanced: true,
    });
  });

  it('a debit of 100.00 against 90.00 is unbalanced by 10.00', () => {
    const totals = journalTotals([kes('DEBIT', '100.00'), kes('CREDIT', '90.00')], 'KES');
    expect(totals.difference).toBe('10.00');
    expect(totals.balanced).toBe(false);
  });

  it('a USD line without a rate makes balance null, not false', () => {
    const totals = journalTotals(
      [{ side: 'DEBIT', amount: '100.00', currencyCode: 'USD' }, kes('CREDIT', '12950.00')],
      'KES',
    );
    expect(totals.debit).toBeNull();
    expect(totals.difference).toBeNull();
    expect(totals.balanced).toBeNull();
  });

  it('a USD line counts at its functional amount', () => {
    const totals = journalTotals(
      [
        { side: 'DEBIT', amount: '100.00', currencyCode: 'USD', functionalAmount: '12950.00' },
        kes('CREDIT', '12950.00'),
      ],
      'KES',
    );
    expect(totals).toEqual({
      debit: '12950.00',
      credit: '12950.00',
      difference: '0.00',
      balanced: true,
    });
  });

  it('with an unknown functional currency only lines with a functional amount count', () => {
    const totals = journalTotals(
      [
        { side: 'DEBIT', amount: '5.00', currencyCode: 'KES', functionalAmount: '5.00' },
        { side: 'CREDIT', amount: '5.00', currencyCode: 'KES' },
      ],
      null,
    );
    expect(totals.debit).toBe('5.00');
    expect(totals.credit).toBeNull();
    expect(totals.balanced).toBeNull();
  });

  it('98765432109876543.21 on each side balances exactly', () => {
    const big = '98765432109876543.21';
    const totals = journalTotals([kes('DEBIT', big), kes('CREDIT', big)], 'KES');
    expect(totals.debit).toBe(big);
    expect(totals.difference).toBe('0.00');
    expect(totals.balanced).toBe(true);
  });
});

describe('lineFunctionalAmount', () => {
  it('prefers a given functional amount over the line amount', () => {
    expect(
      lineFunctionalAmount(
        { side: 'DEBIT', amount: '1.00', currencyCode: 'USD', functionalAmount: '129.50' },
        'KES',
      ),
    ).toBe('129.50');
  });

  it('reads a line in the functional currency at its amount', () => {
    expect(lineFunctionalAmount(kes('DEBIT', '7.00'), 'KES')).toBe('7.00');
  });

  it('is unknown for a foreign line with no functional amount', () => {
    expect(
      lineFunctionalAmount({ side: 'DEBIT', amount: '1.00', currencyCode: 'USD' }, 'KES'),
    ).toBeNull();
  });
});
