import { describe, expect, it } from 'vitest';
import {
  CSV_TOO_LARGE,
  OPENING_CSV_HEADER,
  OPENING_CSV_MAX_LENGTH,
  openingCsvProblem,
  openingCsvRowCount,
} from './opening-csv';

const HEADER =
  'account_code,branch_code,currency,direction,amount,exchange_rate,subledger_item_count';
const ROW = '1000,,KES,DEBIT,1.00,,';

describe('opening CSV checks', () => {
  it('pins the header the platform compares exactly', () => {
    expect(OPENING_CSV_HEADER).toBe(HEADER);
  });

  it('accepts what a spreadsheet writes: a byte-order mark and Windows line ends', () => {
    expect(openingCsvProblem(`\uFEFF${HEADER}\r\n${ROW}\r\n`)).toBeNull();
    // The platform names a missing line; the browser doesn't guess.
    expect(openingCsvProblem(HEADER)).toBeNull();
  });

  it.each([
    ['', /empty/],
    [' \n', /empty/],
    [`${HEADER.replaceAll(',', ';')}\n${ROW}`, /semicolons/],
    [`${HEADER.toUpperCase()}\n${ROW}`, /expected header/],
    [`"${HEADER}"\n${ROW}`, /expected header/],
    [` ${HEADER}\n${ROW}`, /expected header/],
    [`${HEADER}\n${ROW}\uFFFD`, /can't be read/],
  ])('refuses %j', (text, sentence) => {
    expect(openingCsvProblem(text)).toMatch(sentence);
  });

  it('refuses one character too many, and too many bytes', () => {
    const fill = (length: number, character: string) => `${HEADER}\n`.padEnd(length, character);
    expect(openingCsvProblem(fill(OPENING_CSV_MAX_LENGTH, '1'))).toBeNull();
    expect(openingCsvProblem(fill(OPENING_CSV_MAX_LENGTH + 1, '1'))).toBe(CSV_TOO_LARGE);
    expect(openingCsvProblem(fill(OPENING_CSV_MAX_LENGTH, '语'))).toBe(CSV_TOO_LARGE);
  });

  it('counts the rows after the header', () => {
    expect(openingCsvRowCount(HEADER)).toBe(0);
    expect(openingCsvRowCount(`${HEADER}\r\n${ROW}\r\n${ROW}\r\n`)).toBe(2);
  });
});
