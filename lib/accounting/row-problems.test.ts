import { describe, expect, it } from 'vitest';
import { parseRowProblems } from './row-problems';

describe('parseRowProblems', () => {
  it('reads one row, and several', () => {
    expect(parseRowProblems('Row 3: account_unknown.')).toEqual({
      rows: [{ row: 3, code: 'account_unknown' }],
      more: 0,
    });
    expect(parseRowProblems('Row 4: account_unknown. Row 9: rate_invalid.')).toEqual({
      rows: [
        { row: 4, code: 'account_unknown' },
        { row: 9, code: 'rate_invalid' },
      ],
      more: 0,
    });
  });

  it('reads how many more rows there are', () => {
    const twenty = Array.from({ length: 20 }, (_, i) => `Row ${String(i + 2)}: column_count.`);
    const parsed = parseRowProblems(`${twenty.join(' ')} and 5 more.`);
    expect(parsed?.rows).toHaveLength(20);
    expect(parsed?.more).toBe(5);
  });

  it.each([
    ['an unknown code', 'Row 4: cell_is_haunted.'],
    ['a known row beside an unknown one', 'Row 4: account_unknown. Row 5: cell_is_haunted.'],
    ['text around the rows', 'Sorry. Row 4: account_unknown.'],
    ['text after the rows', 'Row 4: account_unknown. SELECT 1'],
    ['another sentence', 'The lines are not valid.'],
    ['an empty text', ''],
    ['no text', null],
    ['something else', { row: 4 }],
    ['an over-long text', 'Row 4: account_unknown. '.repeat(200).trim()],
  ])('refuses %s', (_name, detail) => {
    expect(parseRowProblems(detail)).toBeNull();
  });
});
