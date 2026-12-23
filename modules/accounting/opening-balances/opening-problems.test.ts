import { describe, expect, it } from 'vitest';
import { ROW_PROBLEM_CODES } from '@/lib/accounting/row-problems';
import { ROW_PROBLEM_MESSAGES, rowProblemSummary, rowProblemViews } from './opening-problems';

describe('row problems in plain words', () => {
  it('has a message for every code, and none shows a code', () => {
    for (const code of ROW_PROBLEM_CODES) {
      expect(ROW_PROBLEM_MESSAGES[code]).toMatch(/\.$/);
      expect(ROW_PROBLEM_MESSAGES[code]).not.toContain('_');
    }
  });

  it('keeps the row numbers', () => {
    expect(rowProblemViews({ rows: [{ row: 4, code: 'branch_unknown' }], more: 0 })).toEqual([
      { row: 4, message: ROW_PROBLEM_MESSAGES.branch_unknown },
    ]);
  });

  it('summarises five lines and counts the rest, the unlisted ones included', () => {
    const rows = Array.from({ length: 7 }, (_, index) => ({
      row: index + 1,
      code: 'account_unknown' as const,
    }));
    const summary = rowProblemSummary({ rows, more: 3 });
    expect(summary).toContain('Line 5: ');
    expect(summary).not.toContain('Line 6: ');
    expect(summary).toMatch(/And 5 more lines\.$/);
  });
});
