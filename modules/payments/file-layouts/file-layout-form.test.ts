import { describe, expect, it } from 'vitest';
import type { ColumnMeaning } from './file-layout-contract';
import {
  LAYOUT_DEFAULTS,
  layoutBody,
  layoutFormSchema,
  splitCodes,
  type ColumnValues,
  type LayoutFormValues,
} from './file-layout-form';

const column = (
  meaning: ColumnMeaning | '',
  header: string,
  over: Partial<ColumnValues> = {},
): ColumnValues => ({ meaning, header, position: '', text: '', ...over });

const STATEMENT: LayoutFormValues = {
  ...LAYOUT_DEFAULTS,
  kind: 'STATEMENT',
  name: ' Sample Bank ',
  code: 'sample_bank',
  dateFormat: 'dd/MM/yyyy',
  groupSeparator: ',',
  skipLines: '2',
  columns: [
    column('BOOKED_DATE', ' Date '),
    column('REFERENCE', 'Ref'),
    column('MONEY_IN', 'Credit'),
    column('MONEY_OUT', 'Debit'),
  ],
};
const PAYOUTS: LayoutFormValues = {
  ...LAYOUT_DEFAULTS,
  kind: 'PAYOUT_BATCH',
  name: 'Payments',
  code: 'PAYMENTS',
  columns: [
    column('ACCOUNT', 'Account'),
    column('AMOUNT', 'Amount'),
    column('REFERENCE', 'Reference'),
    column('FIXED_TEXT', 'Type', { text: 'EFT' }),
  ],
};

const problems = (values: LayoutFormValues) => {
  const parsed = layoutFormSchema.safeParse(values);
  return parsed.success
    ? {}
    : Object.fromEntries(parsed.error.issues.map(({ path, message }) => [path.join('.'), message]));
};
const body = (values: LayoutFormValues) => layoutBody(layoutFormSchema.parse(values));
const amountColumns = (...others: ColumnValues[]) => [
  ...STATEMENT.columns.slice(0, 2),
  column('AMOUNT', 'Amount'),
  ...others,
];

describe('what the platform is sent', () => {
  it('describes a statement with a column for each side', () => {
    expect(body(STATEMENT)).toEqual({
      code: 'SAMPLE_BANK',
      name: 'Sample Bank',
      kind: 'STATEMENT',
      format: 'CSV',
      layout: {
        columns: [
          { meaning: 'BOOKED_DATE', header: 'Date', position: null, text: null },
          { meaning: 'REFERENCE', header: 'Ref', position: null, text: null },
          { meaning: 'MONEY_IN', header: 'Credit', position: null, text: null },
          { meaning: 'MONEY_OUT', header: 'Debit', position: null, text: null },
        ],
        delimiter: 'COMMA',
        encoding: 'UTF_8',
        has_header: true,
        skip_lines: 2,
        footer_lines: 0,
        date_format: 'dd/MM/yyyy',
        decimal_separator: '.',
        group_separator: ',',
        direction: 'TWO_COLUMNS',
        in_codes: [],
        out_codes: [],
        accepted_statuses: [],
      },
    });
  });

  it('works out the direction from the columns', () => {
    expect(body({ ...STATEMENT, columns: amountColumns() }).layout?.direction).toBe('SIGNED');
    expect(
      body({
        ...STATEMENT,
        columns: amountColumns(column('DIRECTION', 'D/C'), column('STATUS', 'State')),
        inCodes: 'C, CR',
        outCodes: 'D',
        acceptedStatuses: 'Completed',
      }).layout,
    ).toMatchObject({
      direction: 'CODE',
      in_codes: ['C', 'CR'],
      out_codes: ['D'],
      accepted_statuses: ['Completed'],
    });
  });

  it('drops the sample’s columns that aren’t used, and codes typed for a column taken off', () => {
    const sent = body({
      ...STATEMENT,
      fromSample: true,
      columns: [...STATEMENT.columns, column('', 'Branch')],
      inCodes: 'C',
      acceptedStatuses: 'Completed',
    });
    expect(sent.layout?.columns).toHaveLength(4);
    expect(sent.layout).toMatchObject({ in_codes: [], accepted_statuses: [] });
  });

  it('sends places instead of headings where the file has none', () => {
    const columns = STATEMENT.columns.map((entry, index) => ({
      ...entry,
      position: String(index + 1),
    }));
    expect(body({ ...STATEMENT, hasHeader: 'false', columns }).layout?.columns[1]).toEqual({
      meaning: 'REFERENCE',
      header: null,
      position: 2,
      text: null,
    });
  });

  it('leaves out of a file we write what only a file we read has', () => {
    const { layout } = body({
      ...PAYOUTS,
      hasHeader: 'false',
      skipLines: '3',
      groupSeparator: ',',
      dateFormat: 'dd/MM/yyyy',
    });
    expect(layout).toMatchObject({
      skip_lines: 0,
      footer_lines: 0,
      group_separator: null,
      date_format: null,
      direction: null,
    });
    expect(layout?.columns[3]).toEqual({
      meaning: 'FIXED_TEXT',
      header: null,
      position: null,
      text: 'EFT',
    });
  });

  it('sends no layout for a bank standard, and takes one for a statement only', () => {
    expect(body({ ...STATEMENT, format: 'MT940' }).layout).toBeNull();
    expect(problems({ ...PAYOUTS, format: 'MT940' })).toHaveProperty('format');
  });
});

describe('what the form refuses', () => {
  it('names the required columns that are missing', () => {
    expect(problems({ ...STATEMENT, columns: STATEMENT.columns.slice(2) }).columns).toBe(
      'Choose the column for: Date booked, Reference.',
    );
  });

  it.each([
    ['no money', STATEMENT.columns.slice(0, 2)],
    ['one side only', STATEMENT.columns.slice(0, 3)],
    ['an amount beside a side', amountColumns(column('MONEY_IN', 'Credit'))],
    ['a mark without an amount', [...STATEMENT.columns, column('DIRECTION', 'D/C')]],
  ])('says which money columns to choose: %s', (_name, columns) => {
    expect(problems({ ...STATEMENT, columns, inCodes: 'C', outCodes: 'D' })).toHaveProperty(
      'columns',
    );
  });

  it('points at the column that is wrong', () => {
    const columns = [
      ...STATEMENT.columns,
      column('REFERENCE', 'Ref 2'),
      column('ACCOUNT', 'Account'),
      column('DETAILS', 'Ref'),
      column('', 'Other'),
      column('BALANCE', ' '),
    ];
    const found = problems({ ...STATEMENT, columns });
    expect(found['columns.1.meaning']).toBe('Only one column can be Reference.');
    expect(found['columns.5.meaning']).toBe("This kind of file doesn't have this column.");
    expect(found['columns.6.header']).toMatch(/Two columns have this heading/);
    expect(found['columns.7.meaning']).toBe('Choose what this column is.');
    expect(found['columns.8.header']).toMatch(/Enter the heading/);
  });

  it('wants every column of a file we write, even from a sample', () => {
    const columns = [...PAYOUTS.columns, column('', 'Branch')];
    expect(problems({ ...PAYOUTS, fromSample: true, columns })).toEqual({
      'columns.4.meaning': 'Choose what this column is.',
    });
    expect(
      problems({ ...PAYOUTS, columns: [...PAYOUTS.columns, column('FIXED_TEXT', 'Currency')] }),
    ).toHaveProperty(['columns.4.text']);
  });

  it('wants a place of its own for each column without headings', () => {
    const places = ['1', '1', '0', '201'];
    const columns = STATEMENT.columns.map((entry, index) => ({
      ...entry,
      position: places[index] ?? '',
    }));
    const found = problems({ ...STATEMENT, hasHeader: 'false', columns });
    expect(Object.keys(found)).toEqual([0, 1, 2, 3].map((at) => `columns.${String(at)}.position`));
  });

  it('checks the marks, the date, the lines skipped and the codes', () => {
    expect(
      problems({ ...STATEMENT, groupSeparator: '.', dateFormat: '', footerLines: '101' }),
    ).toEqual({
      groupSeparator: 'Choose another mark than the decimal one.',
      dateFormat: 'Choose how the file writes a date.',
      footerLines: 'Enter a number from 0 to 100.',
    });
    const columns = amountColumns(column('DIRECTION', 'D/C'), column('STATUS', 'State'));
    expect(problems({ ...STATEMENT, columns, inCodes: 'C', outCodes: 'C' })).toEqual({
      outCodes: 'Money in and money out need different marks.',
      acceptedStatuses: 'Enter the status of the lines to read.',
    });
  });

  it('refuses more text, and more columns, than the platform keeps', () => {
    const withTexts = (count: number, text: string) =>
      problems({
        ...PAYOUTS,
        columns: [
          ...PAYOUTS.columns,
          ...Array.from({ length: count }, (_, index) =>
            column('FIXED_TEXT', `H${String(index)}`, { text }),
          ),
        ],
      }).columns;
    expect(withTexts(55, 'x'.repeat(100))).toMatch(/too long/);
    expect(withTexts(57, 'x')).toBe('Use at most 60 columns.');
  });
});

it('reads codes typed with commas', () => {
  expect(splitCodes(' CR, C ,,')).toEqual(['CR', 'C']);
});
