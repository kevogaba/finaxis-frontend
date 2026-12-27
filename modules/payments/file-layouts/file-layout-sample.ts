import type {
  ColumnMeaning,
  CsvLayout,
  Delimiter,
  Encoding,
  FileKind,
} from './file-layout-contract';
import type { ColumnValues, LayoutFormValues } from './file-layout-form';
import { columnsOf, DATE_PATTERNS, isWritten, REQUIRED_COLUMNS } from './file-layout-rules';

/**
 * Reads a sample file in the browser, as the platform reads the real one (`DelimitedText`,
 * `CsvStatementReader`). A sample is never sent anywhere: it may name people.
 */

export const SAMPLE_MAX_BYTES = 1024 * 1024;
const SAMPLE_TOO_LARGE =
  'This sample is larger than 1 MB. Choose a shorter one: a few lines are enough.';
const SAMPLE_IS_EXCEL = 'This is an Excel file. Save it as CSV in Excel, then choose that file.';
const SAMPLE_EMPTY = 'This file is empty. Choose another one.';
const SAMPLE_UNREADABLE = "This file couldn't be read. Choose it again.";

export interface Sample {
  name: string;
  bytes: ArrayBuffer;
}

/** The chosen file, or what is wrong with it. */
export async function openSample(file: File): Promise<Sample | string> {
  if (file.size > SAMPLE_MAX_BYTES) return SAMPLE_TOO_LARGE;
  if (file.size === 0) return SAMPLE_EMPTY;
  try {
    const bytes = await file.arrayBuffer();
    const start = new TextDecoder('windows-1252').decode(bytes.slice(0, 4));
    // An .xlsx is a zip; an old .xls starts with these two bytes.
    return start.startsWith('PK') || start.startsWith('\u00d0\u00cf')
      ? SAMPLE_IS_EXCEL
      : { name: file.name, bytes };
  } catch {
    return SAMPLE_UNREADABLE;
  }
}

const DELIMITER_CHARACTERS: Record<Delimiter, string> = { COMMA: ',', SEMICOLON: ';', TAB: '\t' };

/** One record and the line of the file it starts on, counted from 1. */
interface SampleRecord {
  line: number;
  cells: string[];
}

/** The text of a sample, or `null` when its characters are not of this set. */
export function decode(bytes: ArrayBuffer, encoding: Encoding): string | null {
  try {
    return new TextDecoder(encoding === 'UTF_8' ? 'utf-8' : 'windows-1252', {
      fatal: true,
    }).decode(bytes);
  } catch {
    return null;
  }
}

/** The file without the lines left out at each end; blank lines at the very end aren't counted. */
function withoutEnds(text: string, skipLines: number, footerLines: number) {
  const lines = text.split(/\r\n|\r|\n/);
  const dropBlank = () => {
    while (lines.length > 0 && lines.at(-1)?.trim() === '') lines.pop();
  };
  dropBlank();
  for (let left = footerLines; left > 0; left -= 1) {
    lines.pop();
    dropBlank();
  }
  return lines.slice(skipLines).join('\n');
}

/** The records of delimited text, or `null` when a quote never closes. */
export function readRecords(
  text: string,
  { delimiter, skipLines, footerLines }: Pick<CsvLayout, 'delimiter' | 'skipLines' | 'footerLines'>,
): SampleRecord[] | null {
  const body = withoutEnds(text, skipLines, footerLines);
  const separator = DELIMITER_CHARACTERS[delimiter];
  const records: SampleRecord[] = [];
  let line = skipLines + 1;
  let at = 0;
  while (at < body.length) {
    const record: SampleRecord = { line, cells: [] };
    for (;;) {
      let cell = '';
      if (body[at] === '"') {
        at += 1;
        for (;;) {
          const close = body.indexOf('"', at);
          if (close === -1) return null;
          cell += body.slice(at, close);
          at = close + 1;
          if (body[at] !== '"') break;
          cell += '"';
          at += 1;
        }
        line += cell.split('\n').length - 1;
        if (at < body.length && body[at] !== separator && body[at] !== '\n') return null;
      } else {
        const start = at;
        while (at < body.length && body[at] !== separator && body[at] !== '\n') at += 1;
        cell = body.slice(start, at);
      }
      record.cells.push(cell);
      const ended = at >= body.length || body[at] === '\n';
      at += 1;
      if (ended) break;
    }
    line += 1;
    if (record.cells.some((cell) => cell.trim() !== '')) records.push(record);
  }
  return records;
}

const MONTHS = 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec';
const DATE_PARTS: Record<string, string> = {
  yyyy: '(?<year>\\d{4})',
  yy: '(?<year>\\d{2})',
  MMM: `(?<month>${MONTHS})`,
  MM: '(?<month>\\d{2})',
  M: '(?<month>\\d{1,2})',
  dd: '(?<day>\\d{2})',
  d: '(?<day>\\d{1,2})',
  HH: '(?:[01]\\d|2[0-3])',
  mm: '[0-5]\\d',
  ss: '[0-5]\\d',
};

/** The day a cell names, as ISO, or `null` when it isn't written as `pattern` says. */
export function readDate(cell: string, pattern: string): string | null {
  const expression = pattern.replace(/'T'|yyyy|yy|MMM|MM|M|dd|d|HH|mm|ss|[./]/g, (token) =>
    token === "'T'" ? 'T' : (DATE_PARTS[token] ?? `\\${token}`),
  );
  const groups = new RegExp(`^${expression}$`).exec(cell)?.groups;
  if (!groups) return null;
  const { year = '', month = '', day = '' } = groups;
  const named = MONTHS.split('|').indexOf(month) + 1;
  const iso = [
    year.length === 2 ? `20${year}` : year,
    (named > 0 ? String(named) : month).padStart(2, '0'),
    day.padStart(2, '0'),
  ].join('-');
  const date = new Date(`${iso}T00:00:00Z`);
  // JavaScript takes 31 February for 3 March: the day has to come back as it went in.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

/** The number in a cell as plain decimal text, or `null` when it isn't one. */
export function readAmount(
  cell: string,
  marks: Pick<CsvLayout, 'decimalSeparator' | 'groupSeparator'>,
): string | null {
  const plain = (marks.groupSeparator === null ? cell : cell.replaceAll(marks.groupSeparator, ''))
    .replace(/\s/g, '')
    .replaceAll(marks.decimalSeparator, '.');
  return /^[+-]?\d{1,17}(\.\d{1,6})?$/.test(plain) ? plain.replace(/^\+/, '') : null;
}

/** What a sample says about how it is written: a start, which the person checks. */
export function guess(
  bytes: ArrayBuffer,
): Partial<
  Pick<
    LayoutFormValues,
    'encoding' | 'delimiter' | 'skipLines' | 'dateFormat' | 'decimalSeparator' | 'groupSeparator'
  >
> {
  const encoding: Encoding = decode(bytes, 'UTF_8') === null ? 'WINDOWS_1252' : 'UTF_8';
  const text = decode(bytes, encoding) ?? '';
  const readings = (['COMMA', 'SEMICOLON', 'TAB'] as const).map((delimiter) => {
    const records = readRecords(text, { delimiter, skipLines: 0, footerLines: 0 }) ?? [];
    return { delimiter, records, width: widthOf(records) };
  });
  const best = readings.reduce((a, b) => (b.width > a.width ? b : a));
  if (best.width < 2) return { encoding };
  const first = best.records.findIndex(({ cells }) => cells.length === best.width);
  const rows = best.records.slice(first + 1).map(({ cells }) => cells);
  const columns = Array.from({ length: best.width }, (_, index) =>
    rows.map((cells) => (cells[index] ?? '').trim()).filter((cell) => cell !== ''),
  );
  // Most of a column, not all of it: a line of totals has no date. A tie goes to the first pattern, day before month.
  const datesRead = (pattern: string) =>
    Math.max(
      ...columns.map((cells) => {
        const read = cells.filter((cell) => readDate(cell, pattern) !== null).length;
        return read * 2 > cells.length ? read : 0;
      }),
    );
  const likeliest = DATE_PATTERNS.reduce((a, b) => (datesRead(b) > datesRead(a) ? b : a));
  const dateFormat = datesRead(likeliest) > 0 ? likeliest : undefined;
  const cells = columns.flat();
  const has = (written: RegExp) => cells.some((cell) => written.test(cell));
  return {
    encoding,
    delimiter: best.delimiter,
    skipLines: String((best.records[first]?.line ?? 1) - 1),
    ...(dateFormat === undefined ? {} : { dateFormat }),
    ...(has(/^-?\d{1,3}(\.\d{3})*,\d{2}$/)
      ? { decimalSeparator: ',' as const, groupSeparator: '.' as const }
      : has(/^-?\d{1,3}(,\d{3})+(\.\d+)?$/)
        ? { decimalSeparator: '.' as const, groupSeparator: ',' as const }
        : {}),
  };
}

/** The number of cells most records have. */
function widthOf(records: readonly SampleRecord[]): number {
  const counts = new Map<number, number>();
  for (const { cells } of records) counts.set(cells.length, (counts.get(cells.length) ?? 0) + 1);
  return [...counts].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0])[0];
}

/** What a layout's settings, before its columns are matched, make of a sample. */
export interface SampleTable {
  /** Each column's heading, '' without a line of headings. */
  headers: string[];
  rows: SampleRecord[];
}

export const NOT_READABLE =
  "The sample can't be read this way. Check what separates the columns, and the lines to skip.";

export type ReadSettings = Pick<
  LayoutFormValues,
  'encoding' | 'delimiter' | 'hasHeader' | 'skipLines' | 'footerLines'
>;

export function sampleTable(sample: Sample, values: ReadSettings): SampleTable | null {
  const text = decode(sample.bytes, values.encoding);
  if (text === null) return null;
  const records = readRecords(text, {
    delimiter: values.delimiter,
    skipLines: Number(values.skipLines),
    footerLines: Number(values.footerLines),
  });
  const first = records?.[0];
  if (!records || !first || first.cells.length < 2) return null;
  return values.hasHeader === 'true'
    ? { headers: first.cells.map((cell) => cell.trim()), rows: records.slice(1) }
    : { headers: first.cells.map(() => ''), rows: records };
}

/** The columns the third step starts from: the sample's, or without one those this kind of file
 * must have. What was chosen before stays, unless this kind of file has no such column. */
export function startColumns(
  kind: FileKind,
  table: SampleTable | null,
  before: readonly ColumnValues[],
): ColumnValues[] {
  const known = before.filter(({ meaning }) => meaning !== '' && columnsOf(kind).includes(meaning));
  if (table) {
    const sampled = table.headers.map((header, index) => {
      const position = String(index + 1);
      const match = known.find((column) =>
        header === '' ? column.position === position : column.header === header,
      );
      return { header, position, meaning: match?.meaning ?? '', text: match?.text ?? '' };
    });
    // A file we write can have columns its sample doesn't: those named by hand stay.
    const added = known.filter(
      ({ header, position }) => position === '' && header !== '' && !table.headers.includes(header),
    );
    return isWritten(kind) ? [...sampled, ...added] : sampled;
  }
  const has = (...meanings: ColumnMeaning[]) =>
    known.some(({ meaning }) => meanings.some((one) => one === meaning));
  const missing: ColumnMeaning[] = REQUIRED_COLUMNS[kind].filter((meaning) => !has(meaning));
  if (kind === 'STATEMENT' && !has('AMOUNT', 'MONEY_IN', 'MONEY_OUT')) {
    missing.push('MONEY_IN', 'MONEY_OUT');
  }
  return [...known, ...missing.map((meaning) => ({ header: '', position: '', meaning, text: '' }))];
}

/** What a column of the sample holds, for the codes that have to be typed as the file writes them. */
export function valuesIn(table: SampleTable, place: number): string[] {
  const values = new Set(table.rows.map(({ cells }) => (cells[place] ?? '').trim()));
  values.delete('');
  return [...values].slice(0, 10);
}

export interface ReadLine {
  line: number;
  /** Each column's value as we would keep it, in the layout's order. */
  values: string[];
  /** Why the line can't be read, which refuses the whole file. */
  problem: string | null;
}
export interface SampleReading {
  meanings: ColumnMeaning[];
  lines: ReadLine[];
  /** Lines without money, or with a status that isn't accepted: passed over. */
  passedOver: number;
}

/** Every line of a sample as the layout reads it. */
export function readSample(table: SampleTable, layout: CsvLayout): SampleReading {
  const places = layout.columns.map(({ meaning, header, position }) => ({
    meaning,
    place: position === null ? table.headers.indexOf(header ?? '') : position - 1,
  }));
  const statement = layout.direction !== null;
  const lines: ReadLine[] = [];
  let passedOver = 0;
  for (const { line, cells } of table.rows) {
    const cellOf = (meaning: ColumnMeaning) => {
      const column = places.find((entry) => entry.meaning === meaning);
      return column ? (cells[column.place] ?? '').trim() : '';
    };
    const problem = places.some(({ place }) => place >= cells.length)
      ? 'It has fewer columns than the layout.'
      : lineProblem(cellOf, layout, statement);
    if (problem === PASSED_OVER) {
      passedOver += 1;
      continue;
    }
    lines.push({
      line,
      values: places.map(({ meaning }) => shown(cellOf(meaning), meaning, layout)),
      problem,
    });
  }
  return { meanings: places.map(({ meaning }) => meaning), lines, passedOver };
}

const PASSED_OVER = 'passed over';
const AMOUNTS: readonly ColumnMeaning[] = ['AMOUNT', 'MONEY_IN', 'MONEY_OUT', 'BALANCE'];

/** A date as ISO and an amount without its thousands marks, so a wrong setting shows. */
function shown(cell: string, meaning: ColumnMeaning, layout: CsvLayout): string {
  if (cell === '') return '';
  if (AMOUNTS.includes(meaning)) return readAmount(cell, layout) ?? cell;
  if (layout.dateFormat !== null && (meaning === 'BOOKED_DATE' || meaning === 'VALUE_DATE')) {
    return readDate(cell, layout.dateFormat) ?? cell;
  }
  return cell;
}

function lineProblem(
  cellOf: (meaning: ColumnMeaning) => string,
  layout: CsvLayout,
  statement: boolean,
): string | null {
  const amount = (meaning: ColumnMeaning) => {
    const cell = cellOf(meaning);
    return cell === '' ? '0' : readAmount(cell, layout);
  };
  if (!statement) {
    if (cellOf('PAYROLL_NUMBER') === '') return 'It has no payroll number.';
    return amount('AMOUNT') === null ? "The amount isn't a number." : null;
  }
  if (
    layout.columns.some(({ meaning }) => meaning === 'STATUS') &&
    !layout.acceptedStatuses.includes(cellOf('STATUS'))
  ) {
    return PASSED_OVER;
  }
  const money = (
    layout.direction === 'TWO_COLUMNS'
      ? (['MONEY_IN', 'MONEY_OUT'] as const)
      : (['AMOUNT'] as const)
  ).map(amount);
  if (money.includes(null)) return "The amount isn't a number.";
  const moved = money.filter((value) => Number(value) !== 0);
  if (moved.length === 0) return PASSED_OVER;
  if (moved.length > 1) return 'It has money in and money out at once.';
  if (layout.direction === 'TWO_COLUMNS' && Number(money[0]) < 0) return 'Money in is below zero.';
  if (layout.direction === 'CODE') {
    if (Number(money[0]) < 0) return 'The amount is below zero.';
    if (![...layout.inCodes, ...layout.outCodes].includes(cellOf('DIRECTION'))) {
      return "It doesn't say whether the money came in or went out.";
    }
  }
  const format = layout.dateFormat ?? '';
  if (readDate(cellOf('BOOKED_DATE'), format) === null) return "The date isn't written this way.";
  const valueDate = cellOf('VALUE_DATE');
  return valueDate !== '' && readDate(valueDate, format) === null
    ? "The value date isn't written this way."
    : null;
}

const EXAMPLES: Partial<Record<ColumnMeaning, string>> = {
  ACCOUNT: '0110200300400',
  REFERENCE: 'PO-000123',
  SEQUENCE: '1',
  BENEFICIARY_NAME: 'Example Member',
  MEMBER_NAME: 'Example Member',
  BANK_CODE: '01',
  BRANCH_CODE: '001',
  PURPOSE: 'Payout PO-000123',
  PAYROLL_NUMBER: 'P-1024',
  EMPLOYER_CODE: 'EMP01',
  PERIOD: '2026-12',
};

/** The first lines of a file we would write with this layout, with made-up values. */
export function exampleFile(layout: CsvLayout): string {
  const separator = DELIMITER_CHARACTERS[layout.delimiter];
  const cell = (value: string) =>
    value.includes(separator) || /["\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  const line = (values: string[]) => values.map(cell).join(separator);
  const values = layout.columns.map(({ meaning, text }) => {
    if (meaning === 'AMOUNT') return `1500${layout.decimalSeparator}00`;
    return meaning === 'FIXED_TEXT' ? (text ?? '') : (EXAMPLES[meaning] ?? '');
  });
  const headings = layout.columns.map(({ header }) => header ?? '');
  return [...(layout.hasHeader ? [headings] : []), values].map(line).join('\n');
}
