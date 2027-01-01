import { describe, expect, it } from 'vitest';
import { loanQuoteSchema, type LoanQuote } from './loan-product-contract';
import { RULES, versionFixture } from './loan-product-fixtures';
import {
  amountBounds,
  chargeRows,
  eachTime,
  exampleLoan,
  instalmentBounds,
  paymentRows,
  questionOf,
  quoteFigures,
  quoteProblem,
} from './loan-quote-rules';
import { quoteFormSchema } from './loan-quote-schema';

/** `formatAmount` puts a no-break space after the currency. */
const spaced = (text: string | null) => text?.replaceAll('\u00a0', ' ');
const line = (number: number, total: string) => ({
  instalment_number: number,
  due_on: '05-10-2026',
  ...{ principal_due: '900.00', interest_due: '100.00', charges_due: '0.00' },
  ...{ total_due: total, principal_after: '0.00' },
});
const quoteOf = (...totals: string[]): LoanQuote =>
  loanQuoteSchema.parse({
    currency_code: 'KES',
    amount: '100000.00',
    deducted_charges: '1500.00',
    capitalised_charges: '0.00',
    net_payout: '98500.00',
    principal: '100000.00',
    total_interest: '6624.00',
    total_instalment_charges: '0.00',
    total_payable: '106624.00',
    effective_annual_rate: '15.90',
    charges: [
      {
        ...{ code: 'PROCESSING', name: 'Processing fee', timing: 'DEDUCTED', role: 'FEES' },
        amount: '1000.00',
      },
    ],
    schedule: totals.map((total, index) => line(index + 1, total)),
  });

describe('the calculator', () => {
  it('reads its question from the address, and nothing else', () => {
    const ask = (query: string) => questionOf(new URLSearchParams(query));
    expect(ask('amount=100000&instalments=12')).toEqual({
      ...{ amount: '100000', instalments: 12, startsOn: null },
    });
    expect(ask('amount=1000.50&instalments=3&starts_on=2026-10-01')?.startsOn).toBe('2026-10-01');
    expect(ask('amount=1000.0000&instalments=3')?.amount).toBe('1000.0000');
    for (const query of [
      '',
      'amount=1',
      'amount=-5&instalments=12',
      'amount=1e5&instalments=12',
      'amount=5&instalments=12&starts_on=tomorrow',
    ]) {
      expect(ask(query), query).toBeNull();
    }
  });

  it('says what is paid each time, without the last, which takes the rest', () => {
    expect(spaced(eachTime(quoteOf('8885.00', '8885.00', '8882.41')))).toBe('KES 8,885.00');
    expect(spaced(eachTime(quoteOf('1000.00', '9000.00', '9000.00', '12.00')))).toBe(
      'KES 1,000.00 to KES 9,000.00',
    );
    expect(spaced(eachTime(quoteOf('5000.00')))).toBe('KES 5,000.00');
  });

  it('gives the five figures, the charges and the payments', () => {
    const quote = quoteOf('8885.00', '8882.41');
    expect(
      quoteFigures(quote, 'MONTHLY').map(({ label, value }) => [label, spaced(value)]),
    ).toEqual([
      ['Each month', 'KES 8,885.00'],
      ['Member gets', 'KES 98,500.00'],
      ['Interest in all', 'KES 6,624.00'],
      ['Pays back in all', 'KES 106,624.00'],
      ['Yearly cost, with charges', '15.9%'],
    ]);
    expect(chargeRows(quote)[0]).toMatchObject({ paid: 'Kept back from the payout' });
    expect(paymentRows(quote)[1]).toMatchObject({ number: 2, dueOn: '5 Oct 2026' });
  });

  it('says what the product lends when it has no such loan', () => {
    const version = versionFixture();
    expect(spaced(amountBounds(RULES, 'KES'))).toBe('From KES 5,000.00 to KES 500,000.00.');
    expect(instalmentBounds({ ...RULES, instalmentsMin: 36 })).toBe('Always 36.');
    expect(quoteProblem('instalments', version)).toContain('From 3 to 36.');
    expect(spaced(quoteProblem('amount', version))).toContain('From KES 5,000.00');
    expect(quoteProblem('starts_on', version)).toContain('within a year');
    expect(quoteProblem(undefined, version)).toBeNull();
  });

  it('picks an example that both versions allow', () => {
    expect(exampleLoan([RULES])).toEqual({ amount: '100000', instalments: 12 });
    const small = { ...RULES, amountMax: '50000.00', instalmentsMin: 1, instalmentsMax: 6 };
    expect(exampleLoan([RULES, small])).toEqual({ amount: '50000.00', instalments: 6 });
    expect(exampleLoan([RULES, { ...RULES, amountMin: '600000.00' }])).toBeNull();
    expect(exampleLoan([RULES, { ...RULES, instalmentsMin: 48 }])).toBeNull();
  });

  it('checks the shape of its fields only', () => {
    const check = (over: Record<string, string>) =>
      quoteFormSchema('KES')
        .safeParse({
          ...{ product: 'p', amount: '100000', instalments: '12', startsOn: '' },
          ...over,
        })
        .error?.issues.map(({ path }) => path[0]);
    expect(check({})).toBeUndefined();
    expect(check({ product: '', amount: '1,000', instalments: '0' })).toEqual([
      'product',
      'amount',
      'instalments',
    ]);
  });
});
