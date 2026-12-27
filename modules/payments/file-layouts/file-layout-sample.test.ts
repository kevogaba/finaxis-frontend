import { describe, expect, it } from 'vitest';
import type { ColumnMeaning, CsvLayout } from './file-layout-contract';
import { LAYOUT_DEFAULTS } from './file-layout-form';
import {
  decode,
  exampleFile,
  guess,
  openSample,
  readAmount,
  readDate,
  readRecords,
  readSample,
  SAMPLE_MAX_BYTES,
  sampleTable,
  startColumns,
  type SampleTable,
  valuesIn,
} from './file-layout-sample';

const bytes = (text: string) => new TextEncoder().encode(text).buffer;
const cells = (text: string, over = {}) =>
  readRecords(text, { delimiter: 'COMMA', skipLines: 0, footerLines: 0, ...over })?.map(
    (record) => record.cells,
  ) ?? null;

describe('reading delimited text as the platform does', () => {
  it('reads quotes, doubled quotes and a line break inside them', () => {
    expect(cells('a,"b, ""c"""\r\n"d\r\ne",f\r\n')).toEqual([
      ['a', 'b, "c"'],
      ['d\ne', 'f'],
    ]);
    expect(cells('a,"b')).toBeNull();
    expect(cells('"a"b,c')).toBeNull();
    expect(cells('a,\nb,"c"')).toEqual([
      ['a', ''],
      ['b', 'c'],
    ]);
  });

  it('skips lines at both ends, not counting blank ones under the last', () => {
    expect(cells('Bank\n\na,b\n1,2\nTotal,2\n\n', { skipLines: 2, footerLines: 1 })).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('knows the line each record starts on', () => {
    const records = readRecords('Bank\na,"b\nc"\n\n1,2', {
      delimiter: 'COMMA',
      skipLines: 1,
      footerLines: 0,
    });
    expect(records?.map(({ line }) => line)).toEqual([2, 5]);
  });

  it('refuses characters that aren’t of the set', () => {
    const latin = Uint8Array.from([0x4a, 0xe9]).buffer;
    expect(decode(latin, 'UTF_8')).toBeNull();
    expect(decode(latin, 'WINDOWS_1252')).toBe('Jé');
  });
});

describe('dates and amounts', () => {
  it.each([
    ['28/12/2026', 'dd/MM/yyyy', '2026-12-28'],
    ['1/2/2026', 'd/M/yyyy', '2026-02-01'],
    ['1/2/2026', 'dd/MM/yyyy', null],
    ['12/28/2026', 'MM/dd/yyyy', '2026-12-28'],
    ['31/02/2026', 'dd/MM/yyyy', null],
    ['28-Dec-26', 'dd-MMM-yy', '2026-12-28'],
    ['28 DEC 2026', 'dd MMM yyyy', null],
    ['20261228', 'yyyyMMdd', '2026-12-28'],
    ['28.12.2026', 'dd.MM.yyyy', '2026-12-28'],
    ['28x12x2026', 'dd.MM.yyyy', null],
    ['2026-12-28T13:45:59', "yyyy-MM-dd'T'HH:mm:ss", '2026-12-28'],
    ['28/12/2026 24:00', 'dd/MM/yyyy HH:mm', null],
  ])('reads %s as %s', (cell, pattern, expected) => {
    expect(readDate(cell, pattern)).toBe(expected);
  });

  it.each([
    ['1,500.00', '.', ',', '1500.00'],
    ['1.500,00', ',', '.', '1500.00'],
    ["-1'500", '.', "'", '-1500'],
    ['+5', '.', null, '5'],
    ['1,500.00', '.', null, null],
    ['KES 5', '.', null, null],
  ])('reads %s', (cell, decimalSeparator, groupSeparator, expected) => {
    expect(readAmount(cell, { decimalSeparator, groupSeparator })).toBe(expected);
  });
});

const STATEMENT = [
  'Sample Bank',
  'December 2026',
  'Date;Ref;In;Out',
  '01.12.2026;A1;1.500,00;',
  '02.12.2026;A2;;20,00',
].join('\r\n');

describe('what a sample says', () => {
  it('guesses the separator, the lines above the headings, the dates and the marks', () => {
    expect(guess(bytes(STATEMENT))).toEqual({
      encoding: 'UTF_8',
      delimiter: 'SEMICOLON',
      skipLines: '2',
      dateFormat: 'dd.MM.yyyy',
      decimalSeparator: ',',
      groupSeparator: '.',
    });
    expect(guess(bytes('hello'))).toEqual({ encoding: 'UTF_8' });
    // A line of totals has no date, and one day after the 12th settles which comes first.
    const dates = (...cells: string[]) =>
      guess(bytes(['Date,Sum', ...cells.map((cell) => `${cell},5`)].join('\n'))).dateFormat;
    expect(dates('01/12/2026', '15/12/2026', 'Total')).toBe('dd/MM/yyyy');
    expect(dates('12/01/2026', '12/15/2026', '12/20/2026')).toBe('MM/dd/yyyy');
    expect(dates('01/02/2026')).toBe('dd/MM/yyyy');
    expect(dates('A1', 'A2', '01/12/2026')).toBeUndefined();
  });

  it('refuses an Excel file, an empty one and one that is too large', async () => {
    const open = (content: BlobPart) => openSample(new File([content], 'a.csv'));
    await expect(open('a,b')).resolves.toMatchObject({ name: 'a.csv' });
    await expect(open('PK\u0003\u0004')).resolves.toMatch(/Excel/);
    await expect(open('')).resolves.toMatch(/empty/);
    await expect(open('x'.repeat(SAMPLE_MAX_BYTES + 1))).resolves.toMatch(/larger than 1 MB/);
  });

  it('gives its columns, and nothing when it can’t be read this way', () => {
    const settings = { ...LAYOUT_DEFAULTS, delimiter: 'SEMICOLON' as const, skipLines: '2' };
    const sample = { name: 's.csv', bytes: bytes(STATEMENT) };
    const table = sampleTable(sample, settings);
    expect(table?.headers).toEqual(['Date', 'Ref', 'In', 'Out']);
    expect(table && valuesIn(table, 1)).toEqual(['A1', 'A2']);
    expect(sampleTable(sample, { ...settings, hasHeader: 'false' })?.headers).toEqual(
      Array(4).fill(''),
    );
    expect(sampleTable(sample, { ...settings, delimiter: 'TAB' })).toBeNull();
  });
});

describe('the columns the form starts from', () => {
  const column = (meaning: ColumnMeaning | '', header: string, position = '') => ({
    meaning,
    header,
    position,
    text: '',
  });

  it('keeps what a sample’s column was matched with, unless this file has no such column', () => {
    const table = { headers: ['Ref', 'Date', 'Account'], rows: [] };
    const before = [
      column('BOOKED_DATE', 'Date'),
      column('REFERENCE', 'Ref'),
      column('ACCOUNT', 'Account'),
    ];
    expect(startColumns('STATEMENT', table, before)).toEqual([
      column('REFERENCE', 'Ref', '1'),
      column('BOOKED_DATE', 'Date', '2'),
      column('', 'Account', '3'),
    ]);
  });

  it('keeps a column added beside the sample of a file we write', () => {
    const table = { headers: ['Account'], rows: [] } as unknown as SampleTable;
    const before = [column('AMOUNT', 'Sum'), column('ACCOUNT', 'Account', '1')];
    expect(startColumns('PAYOUT_BATCH', table, before)).toEqual([
      column('ACCOUNT', 'Account', '1'),
      column('AMOUNT', 'Sum'),
    ]);
    expect(startColumns('STATEMENT', table, before)).toHaveLength(1);
  });

  it('starts from the required columns without a sample', () => {
    const meanings = (kind: 'STATEMENT' | 'PAYOUT_BATCH', before = [column('AMOUNT', 'Sum')]) =>
      startColumns(kind, null, before).map(({ meaning }) => meaning);
    expect(meanings('STATEMENT', [])).toEqual([
      'BOOKED_DATE',
      'REFERENCE',
      'MONEY_IN',
      'MONEY_OUT',
    ]);
    expect(meanings('STATEMENT')).toEqual(['AMOUNT', 'BOOKED_DATE', 'REFERENCE']);
    expect(meanings('PAYOUT_BATCH')).toEqual(['AMOUNT', 'ACCOUNT', 'REFERENCE']);
  });
});

const layout = (columns: Record<string, ColumnMeaning>, over: Partial<CsvLayout>): CsvLayout => ({
  columns: Object.entries(columns).map(([header, meaning]) => ({
    meaning,
    header,
    position: null,
    text: null,
  })),
  delimiter: 'COMMA',
  encoding: 'UTF_8',
  hasHeader: true,
  skipLines: 0,
  footerLines: 0,
  dateFormat: 'dd/MM/yyyy',
  decimalSeparator: '.',
  groupSeparator: ',',
  direction: 'TWO_COLUMNS',
  inCodes: [],
  outCodes: [],
  acceptedStatuses: [],
  ...over,
});
const read = (headers: string[], rows: string[][], how: CsvLayout) =>
  readSample({ headers, rows: rows.map((row, index) => ({ line: index + 2, cells: row })) }, how);
const problemsOf = (reading: ReturnType<typeof read>) =>
  reading.lines.map(({ problem }) => problem);

describe('trying the layout on the sample', () => {
  const HEADERS = ['Date', 'Ref', 'In', 'Out'];
  const TWO = layout(
    { Date: 'BOOKED_DATE', Ref: 'REFERENCE', In: 'MONEY_IN', Out: 'MONEY_OUT' },
    {},
  );

  it('shows each value as we would keep it, and passes over a line without money', () => {
    const reading = read(
      HEADERS,
      [
        ['01/12/2026', ' A1 ', '1,500.00', ''],
        ['01/12/2026', 'Opening', '', '0.00'],
      ],
      TWO,
    );
    expect(reading.lines).toEqual([
      { line: 2, values: ['2026-12-01', 'A1', '1500.00', ''], problem: null },
    ]);
    expect(reading.passedOver).toBe(1);
  });

  it('says what is wrong with a line that refuses the file', () => {
    expect(
      problemsOf(
        read(
          HEADERS,
          [
            ['Total', '', '5', ''],
            ['01/12/2026', 'A', '5', '5'],
            ['01/12/2026', 'A', '-5', ''],
            ['01/12/2026', 'A', 'five', ''],
            ['01/12/2026', 'A'],
            ['01/12/2026', 'A', '', '-5'],
          ],
          TWO,
        ),
      ),
    ).toEqual([
      "The date isn't written this way.",
      'It has money in and money out at once.',
      'Money in is below zero.',
      "The amount isn't a number.",
      'It has fewer columns than the layout.',
      null,
    ]);
  });

  it('reads one amount with a mark, and only the lines with an accepted status', () => {
    const marked = layout(
      { Date: 'BOOKED_DATE', Ref: 'REFERENCE', Sum: 'AMOUNT', Way: 'DIRECTION', State: 'STATUS' },
      { direction: 'CODE', inCodes: ['C'], outCodes: ['D'], acceptedStatuses: ['Done'] },
    );
    const reading = read(
      ['Date', 'Ref', 'Sum', 'Way', 'State'],
      [
        ['01/12/2026', 'A', '5', 'C', 'Done'],
        ['01/12/2026', 'A', '5', 'X', 'Done'],
        ['01/12/2026', 'A', '-5', 'D', 'Done'],
        ['never', 'A', '5', 'C', 'Failed'],
      ],
      marked,
    );
    expect(problemsOf(reading)).toEqual([
      null,
      "It doesn't say whether the money came in or went out.",
      'The amount is below zero.',
    ]);
    expect(reading.passedOver).toBe(1);
  });

  it('wants a payroll number on each line from an employer', () => {
    const deductions = layout(
      { No: 'PAYROLL_NUMBER', Sum: 'AMOUNT' },
      { direction: null, dateFormat: null },
    );
    expect(
      problemsOf(
        read(
          ['No', 'Sum'],
          [
            ['P1', '5'],
            ['', '5'],
            ['P2', 'x'],
          ],
          deductions,
        ),
      ),
    ).toEqual([null, 'It has no payroll number.', "The amount isn't a number."]);
  });
});

it('shows an example of a file we write, quoted where the file needs it', () => {
  const how = layout(
    { 'Account, number': 'ACCOUNT', Amount: 'AMOUNT' },
    { decimalSeparator: ',', groupSeparator: null, direction: null, dateFormat: null },
  );
  expect(exampleFile(how)).toBe('"Account, number",Amount\n0110200300400,"1500,00"');
  expect(exampleFile({ ...how, hasHeader: false, delimiter: 'SEMICOLON' })).toBe(
    '0110200300400;1500,00',
  );
});
