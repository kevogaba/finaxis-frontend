import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loanStatementFixture } from './loan-fixtures';

const getLoanStatement = vi.fn();
vi.mock('./loan-service', () => ({
  getLoanStatement: (...args: unknown[]) => getLoanStatement(...args) as unknown,
}));

const { readWholeLoanStatement } = await import('./statement-actions');
const LOAN = '64100000-0000-4000-8000-000000000001';
const read = () => readWholeLoanStatement(LOAN, '2026-02-01', '2026-02-28');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('readWholeLoanStatement', () => {
  it('joins the pages, from the first opening balance to the last closing one', async () => {
    getLoanStatement
      .mockResolvedValueOnce(loanStatementFixture({ nextCursor: 'next' }))
      .mockResolvedValueOnce(
        loanStatementFixture({ openingBalance: '115383.75', closingBalance: '110721.33' }),
      );
    const whole = await read();
    expect(whole).toMatchObject({
      kind: 'ready',
      statement: { openingBalance: '120000.00', closingBalance: '110721.33', nextCursor: null },
    });
    expect(whole.kind === 'ready' && whole.statement.lines).toHaveLength(2);
    expect(getLoanStatement).toHaveBeenLastCalledWith(LOAN, {
      from: '2026-02-01',
      to: '2026-02-28',
      cursor: 'next',
      size: 100,
    });
  });

  it('prints nothing rather than a part of a long statement', async () => {
    getLoanStatement.mockResolvedValue(loanStatementFixture({ nextCursor: 'more' }));
    expect(await read()).toEqual({ kind: 'too-long' });
    expect(getLoanStatement).toHaveBeenCalledTimes(10);
  });

  it('answers a failed read, and one that failed on a later page', async () => {
    getLoanStatement.mockRejectedValueOnce(new Error('down'));
    expect(await read()).toEqual({ kind: 'unavailable' });
    getLoanStatement
      .mockResolvedValueOnce(loanStatementFixture({ nextCursor: 'next' }))
      .mockRejectedValueOnce(new Error('stale'));
    expect(await read()).toEqual({ kind: 'unavailable' });
  });
  it('reads nothing for what is no loan or date', async () => {
    const [from, to] = ['2026-02-01', '2026-02-28'];
    const refused = [
      readWholeLoanStatement(`${LOAN}/../other`, from, to),
      readWholeLoanStatement(LOAN, '../01', to),
      readWholeLoanStatement(LOAN, from, `${to}&size=1`),
    ];
    for (const answer of await Promise.all(refused))
      expect(answer).toEqual({ kind: 'unavailable' });
    expect(getLoanStatement).not.toHaveBeenCalled();
  });
});
