import { describe, expect, it } from 'vitest';
import {
  overCapSentence,
  SHARES_CSV_HEADER,
  SHARES_CSV_MAX_LENGTH,
  sharesCsvProblem,
  sharesProblemMessage,
  sharesProblemRows,
} from './opening-shares-csv';
import { memberSharesCsv, memberSharesSchema } from './opening-shares-schemas';

describe('the file of members’ shares', () => {
  it.each([
    ['', /empty/],
    ['a,b\n1,2', /expected header/],
    [SHARES_CSV_HEADER.replaceAll(',', ';'), /semicolons/],
    [`${SHARES_CSV_HEADER}\nGF-1,ORD\uFFFD,1,`, /CSV UTF-8/],
    [`${SHARES_CSV_HEADER}\n${'1'.repeat(SHARES_CSV_MAX_LENGTH)}`, /too large/],
  ])('refuses %j before it is sent', (text, message) => {
    expect(sharesCsvProblem(text)).toMatch(message);
  });

  it('accepts what spreadsheets write: a byte-order mark and Windows line ends', () => {
    expect(sharesCsvProblem(`\uFEFF${SHARES_CSV_HEADER}\r\nGF-1,ORD,1.00,\r\n`)).toBeNull();
  });

  it.each(['\n', '\r\n', '\r'])('finds the header before a line end of %j', (end) => {
    const rows = [SHARES_CSV_HEADER, 'GF-1,ORD,1.00,', ''];
    expect(sharesCsvProblem(rows.join(end))).toBeNull();
    expect(sharesCsvProblem(['a,b', ...rows].join(end))).toMatch(/expected header/);
  });

  it('has words for a problem it does not know', () => {
    expect(sharesProblemMessage('member_unknown')).toMatch(/No admitted member/);
    expect(sharesProblemMessage('toString')).toMatch(/wasn't accepted/);
  });

  it('counts the problems the platform did not list', () => {
    const rows = sharesProblemRows({
      problemCount: 502,
      problems: [{ row: 3, code: 'row_repeated' }],
    } as never);
    expect(rows.more).toBe(501);
    expect(rows.problems[0]).toMatchObject({ row: 3 });
  });

  it('names ten rows above the limit and counts the rest', () => {
    expect(overCapSentence({ overCapCount: 1, overCapRows: [4] })).toMatch(/^Row 4 would/);
    const many = Array.from({ length: 12 }, (_, index) => index + 2);
    expect(overCapSentence({ overCapCount: 600, overCapRows: many })).toMatch(
      /^Rows 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 and 590 more would/,
    );
  });
});

describe('one member as a file', () => {
  const values = { memberNumber: ' GF-1 ', productCode: 'ORD', amount: '20', firstPaidOn: '' };

  it('writes one row, its date as the file has it', () => {
    const stated = memberSharesSchema.parse({ ...values, firstPaidOn: '2019-02-14' });
    expect(memberSharesCsv(stated)).toBe(`${SHARES_CSV_HEADER}\nGF-1,ORD,20,14-02-2019`);
    expect(memberSharesCsv(memberSharesSchema.parse(values))).toMatch(/GF-1,ORD,20,$/);
  });

  it.each([
    [{ memberNumber: 'GF-1,ORD,9,\nGF-2' }, 'memberNumber'],
    [{ productCode: 'O"D' }, 'productCode'],
    [{ amount: '0.00' }, 'amount'],
    [{ amount: '1,500' }, 'amount'],
    [{ firstPaidOn: '14-02-2019' }, 'firstPaidOn'],
  ])('refuses %j, which would break or empty the row', (change, field) => {
    const read = memberSharesSchema.safeParse({ ...values, ...change });
    expect(read.error?.issues[0]?.path).toEqual([field]);
  });
});
