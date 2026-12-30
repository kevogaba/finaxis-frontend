import { describe, expect, it } from 'vitest';
import { overCapSentence, SHARES_CSV_HEADER, sharesProblemMessage } from './opening-shares-csv';
import { memberSharesCsv, memberSharesSchema } from './opening-shares-schemas';

describe('the file of members’ shares', () => {
  it('has words for a problem it does not know', () => {
    expect(sharesProblemMessage('member_unknown')).toMatch(/No admitted member/);
    expect(sharesProblemMessage('toString')).toMatch(/wasn't accepted/);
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
