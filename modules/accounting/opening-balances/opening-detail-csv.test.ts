import { describe, expect, it } from 'vitest';
import { DETAIL_CSV_MAX_LENGTH, detailCsvProblem, detailProblemRows } from './opening-detail-csv';

const HEADER = 'member_number,product_code,amount,first_paid_on';

describe('a file of members’ balances', () => {
  it.each([
    ['', /empty/],
    ['a,b\n1,2', /expected header/],
    [HEADER.replaceAll(',', ';'), /semicolons/],
    [`${HEADER}\nGF-1,ORD\uFFFD,1,`, /CSV UTF-8/],
    [`${HEADER}\n${'1'.repeat(DETAIL_CSV_MAX_LENGTH)}`, /too large/],
  ])('refuses %j before it is sent', (text, message) => {
    expect(detailCsvProblem(text, HEADER)).toMatch(message);
  });

  it('accepts what spreadsheets write: a byte-order mark and Windows line ends', () => {
    expect(detailCsvProblem(`\uFEFF${HEADER}\r\nGF-1,ORD,1.00,\r\n`, HEADER)).toBeNull();
  });

  it.each(['\n', '\r\n', '\r'])('finds the header before a line end of %j', (end) => {
    const rows = [HEADER, 'GF-1,ORD,1.00,', ''];
    expect(detailCsvProblem(rows.join(end), HEADER)).toBeNull();
    expect(detailCsvProblem(['a,b', ...rows].join(end), HEADER)).toMatch(/expected header/);
  });

  it('counts the problems the platform did not list', () => {
    const rows = detailProblemRows(
      {
        rowCount: 600,
        problemCount: 502,
        problems: [{ row: 3, code: 'row_repeated' }],
      },
      () => 'Words',
    );
    expect(rows.more).toBe(501);
    expect(rows.problems[0]).toEqual({ row: 3, message: 'Words' });
  });
});
