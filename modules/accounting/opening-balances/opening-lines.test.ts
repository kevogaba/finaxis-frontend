import { describe, expect, it } from 'vitest';
import { CASH, EQUITY, openingLine, USD_BANK } from './opening-fixtures';
import {
  blankLine,
  editorLinesFrom,
  editorProblems,
  editorTotals,
  lineFunctionalAmount,
  lineInputs,
  type EditorLine,
} from './opening-lines';

const line = (overrides: Partial<EditorLine>): EditorLine => ({
  ...blankLine(overrides.key ?? 'a'),
  accountId: CASH,
  currency: 'KES',
  amount: '100.00',
  ...overrides,
});
const usd = (overrides: Partial<EditorLine> = {}) =>
  line({
    key: 'u',
    accountId: USD_BANK,
    currency: 'USD',
    amount: '0.05',
    rate: '128.5',
    ...overrides,
  });

describe('opening line arithmetic', () => {
  it('converts a foreign line half to even', () => {
    // 6.425 rounds to the even 6.42.
    expect(lineFunctionalAmount(usd(), 'KES')).toBe('6.42');
    expect(lineFunctionalAmount(usd({ rate: '' }), 'KES')).toBeNull();
  });

  it('totals each side exactly, past what a float can hold', () => {
    const totals = editorTotals(
      [
        line({ key: 'a', amount: '90071992547409.93' }),
        line({ key: 'b', amount: '0.01' }),
        line({ key: 'c', side: 'CREDIT', amount: '90071992547409.93' }),
      ],
      'KES',
    );
    expect(totals).toMatchObject({ difference: '0.01', larger: 'DEBIT', incomplete: 0 });
  });

  it('counts the lines it leaves out', () => {
    expect(editorTotals([blankLine('a'), line({ amount: '1,000' })], 'KES')).toMatchObject({
      debit: '0',
      incomplete: 2,
      larger: null,
    });
  });
});

describe('opening line checks', () => {
  it('names what is missing, and only on lines with a problem', () => {
    const problems = editorProblems(
      [
        blankLine('a'),
        line({ key: 'b', accountId: EQUITY }),
        line({ key: 'c', amount: '1.001' }),
        line({ key: 'd', accountId: EQUITY }),
        usd({ rate: '0' }),
      ],
      'KES',
    );
    expect(problems.get('a')).toEqual({
      account: 'Choose an account.',
      amount: 'Enter an amount.',
    });
    expect(problems.has('b')).toBe(false);
    expect(problems.get('c')?.amount).toBe('KES takes at most 2 decimal places.');
    expect(problems.get('d')?.account).toContain('Line 2 already has this account and branch');
    expect(problems.get('u')).toEqual({ rate: 'The rate must be above zero.' });
  });
});

describe('opening line input', () => {
  it('sends the rate only for a foreign line, and keeps the item count', () => {
    const read = editorLinesFrom(
      [
        openingLine({ subledgerItemCount: 12 }),
        openingLine({ lineNumber: 2, accountId: USD_BANK, currency: 'USD', exchangeRate: '129.5' }),
      ],
      'KES',
    );
    expect(lineInputs(read, 'KES')).toEqual([
      {
        account_id: CASH,
        currency: 'KES',
        side: 'DEBIT',
        amount: '100.00',
        subledger_item_count: 12,
      },
      {
        account_id: USD_BANK,
        currency: 'USD',
        side: 'DEBIT',
        amount: '100.00',
        exchange_rate: '129.5',
      },
    ]);
  });
});
