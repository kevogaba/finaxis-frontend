import { describe, expect, it } from 'vitest';
import type { ManualJournal } from './journal-contract';
import {
  formValuesFromJournal,
  journalFormSchemaFor,
  journalFromForm,
  type JournalFormValues,
  type JournalLineFormValues,
} from './journal-form-schema';

const CASH = '0c000000-0000-4000-8000-000000000001';
const REVENUE = '0c000000-0000-4000-8000-000000000002';

const kesLine = (side: 'DEBIT' | 'CREDIT', amount: string): JournalLineFormValues => ({
  accountId: side === 'DEBIT' ? CASH : REVENUE,
  side,
  amount,
  currencyCode: 'KES',
  narrative: '',
  rate: '',
  functionalAmount: '',
});

const valid = (lines: JournalLineFormValues[]): JournalFormValues => ({
  title: 'Accrue rent',
  narrative: 'Accrue September rent',
  externalReference: '',
  transactionDate: '',
  valueDate: '',
  postingDate: '',
  lines,
});

const balanced = [kesLine('DEBIT', '100.00'), kesLine('CREDIT', '100.00')];

const issuePaths = (result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  result.success
    ? []
    : (result.error?.issues ?? []).map((issue) => issue.path.map(String).join('.'));

describe('journalFormSchemaFor', () => {
  const schema = journalFormSchemaFor('KES');

  it('accepts a balanced KES journal', () => {
    expect(schema.safeParse(valid(balanced)).success).toBe(true);
  });

  it('a one-line journal fails on lines', () => {
    const result = schema.safeParse(valid([kesLine('DEBIT', '100.00')]));
    expect(issuePaths(result)).toEqual(['lines']);
    if (result.success) throw new Error('expected a failure');
    expect(result.error.issues[0]?.message).toBe('A journal needs at least 2 lines.');
  });

  it('201 lines fail', () => {
    const many = Array.from({ length: 201 }, (_, index) =>
      kesLine(index % 2 === 0 ? 'DEBIT' : 'CREDIT', '1.00'),
    );
    const result = schema.safeParse(valid(many));
    expect(result.success).toBe(false);
    if (result.success) throw new Error('expected a failure');
    expect(
      result.error.issues.some(
        (issue) => issue.message === 'A journal can have at most 200 lines.',
      ),
    ).toBe(true);
  });

  it('an amount of 0.00 fails', () => {
    const result = schema.safeParse(valid([kesLine('DEBIT', '0.00'), kesLine('CREDIT', '0.00')]));
    expect(issuePaths(result)).toContain('lines.0.amount');
  });

  it('an amount of 1.005 KES fails on its decimal places', () => {
    const result = schema.safeParse(valid([kesLine('DEBIT', '1.005'), kesLine('CREDIT', '1.005')]));
    expect(issuePaths(result)).toContain('lines.0.amount');
    if (result.success) throw new Error('expected a failure');
    expect(result.error.issues[0]?.message).toBe('KES amounts have at most 2 decimal places.');
  });

  it('a rate without a functional amount fails on both-or-neither', () => {
    const lines = [
      { ...kesLine('DEBIT', '100.00'), currencyCode: 'USD', rate: '129.5', functionalAmount: '' },
      kesLine('CREDIT', '100.00'),
    ];
    const result = schema.safeParse(valid(lines));
    expect(issuePaths(result)).toContain('lines.0.rate');
  });

  it('an unbalanced KES journal fails on lines with the difference', () => {
    const result = schema.safeParse(
      valid([kesLine('DEBIT', '100.00'), kesLine('CREDIT', '90.00')]),
    );
    expect(result.success).toBe(false);
    if (result.success) throw new Error('expected a failure');
    const issue = result.error.issues.find((entry) => entry.path.join('.') === 'lines');
    expect(issue?.message).toBe('Debits and credits differ by 10.00.');
  });

  it('a journal with an unconverted USD line passes (balance unknown)', () => {
    const lines = [
      { ...kesLine('DEBIT', '100.00'), currencyCode: 'USD' },
      kesLine('CREDIT', '12950.00'),
    ];
    expect(schema.safeParse(valid(lines)).success).toBe(true);
  });

  it('a 98765432109876543.21 amount is accepted and balances exactly', () => {
    const big = '98765432109876543.21';
    expect(schema.safeParse(valid([kesLine('DEBIT', big), kesLine('CREDIT', big)])).success).toBe(
      true,
    );
  });
});

describe('journalFromForm', () => {
  it('parses the lines JSON string into the lines field', () => {
    const lines = balanced;
    const entries = journalFromForm({
      title: 'Accrue rent',
      linesJson: JSON.stringify(lines),
    });
    expect(entries.title).toBe('Accrue rent');
    expect(entries.lines).toEqual(lines);
    expect(entries).not.toHaveProperty('linesJson');
  });

  it('a malformed lines JSON reads as no lines', () => {
    expect(journalFromForm({ linesJson: '{not json' }).lines).toEqual([]);
  });
});

describe('stored-scale amounts (platform sends 6 decimals)', () => {
  const schema = journalFormSchemaFor('KES');
  it('accepts a KES line written at storage scale with only zeros past the minor unit', () => {
    const result = schema.safeParse(
      valid([kesLine('DEBIT', '1000.000000'), kesLine('CREDIT', '1000.000000')]),
    );
    expect(issuePaths(result)).toEqual([]);
  });
  it('still refuses a real third decimal on KES', () => {
    const result = schema.safeParse(
      valid([kesLine('DEBIT', '1000.001000'), kesLine('CREDIT', '1000.001000')]),
    );
    expect(issuePaths(result)).toContain('lines.0.amount');
  });
  it('gives the amount message, and does not throw, on blank, text and a bare point', () => {
    for (const amount of ['', 'abc', '1.']) {
      const result = schema.safeParse(valid([kesLine('DEBIT', amount), kesLine('CREDIT', '1.00')]));
      expect(issuePaths(result)).toContain('lines.0.amount');
    }
  });
  it('does not throw on a malformed functional amount', () => {
    const line = {
      ...kesLine('DEBIT', '1.00'),
      currencyCode: 'USD',
      rate: '1',
      functionalAmount: 'x',
    };
    const result = schema.safeParse(valid([line, kesLine('CREDIT', '1.00')]));
    expect(issuePaths(result)).toContain('lines.0.functionalAmount');
  });
});

describe('formValuesFromJournal', () => {
  const journal = {
    title: 'Accrue rent',
    narrative: 'Accrue September rent',
    externalReference: null,
    transactionDate: '07-09-2026',
    valueDate: null,
    postingDate: '07-09-2026',
    lines: [
      {
        accountId: CASH,
        side: 'DEBIT',
        amount: '100.00',
        currencyCode: 'KES',
        narrative: null,
        functionalPerUnitRate: '1',
        functionalAmount: '100.00',
      },
      {
        accountId: REVENUE,
        side: 'CREDIT',
        amount: '1.00',
        currencyCode: 'USD',
        narrative: 'USD leg',
        functionalPerUnitRate: '129.5',
        functionalAmount: '129.50',
        settlesAtCarrying: true,
      },
    ],
  } as unknown as Pick<
    ManualJournal,
    | 'title'
    | 'narrative'
    | 'externalReference'
    | 'transactionDate'
    | 'valueDate'
    | 'postingDate'
    | 'lines'
  >;

  it('trims stored-scale zeros so an unchanged draft passes its own schema', () => {
    const stored = {
      ...journal,
      lines: [
        { ...journal.lines[0], amount: '100.000000', functionalAmount: '100.000000' },
        { ...journal.lines[1], amount: '1.000000', functionalAmount: '129.500000' },
      ],
    } as typeof journal;
    const values = formValuesFromJournal(stored, 'KES');
    expect(values.lines[0]?.amount).toBe('100.00');
    expect(values.lines[1]).toMatchObject({ amount: '1.00', functionalAmount: '129.50' });
  });

  it('drops rate 1 on a KES line, keeps a USD line pair, and turns dates into ISO', () => {
    const values = formValuesFromJournal(journal, 'KES');
    expect(values.transactionDate).toBe('2026-09-07');
    expect(values.valueDate).toBe('');
    expect(values.externalReference).toBe('');
    expect(values.lines[0]).toMatchObject({ rate: '', functionalAmount: '' });
    expect(values.lines[1]).toMatchObject({
      rate: '129.5',
      functionalAmount: '129.50',
      narrative: 'USD leg',
      settlesAtCarrying: true,
    });
  });
});
