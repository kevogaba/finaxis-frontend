import { beforeEach, describe, expect, it, vi } from 'vitest';
import { statementFixture } from './deposit-account-fixtures';

const getDepositStatement = vi.fn();
vi.mock('./deposit-account-service', () => ({
  getDepositStatement: (...args: unknown[]) => getDepositStatement(...args) as unknown,
}));

const { readWholeStatement } = await import('./statement-actions');
const ACCOUNT = '61200000-0000-4000-8000-000000000001';
const read = () => readWholeStatement('savings', ACCOUNT, '2026-02-01', '2026-02-28');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('readWholeStatement', () => {
  it('joins the pages, from the first opening balance to the last closing one', async () => {
    getDepositStatement
      .mockResolvedValueOnce(statementFixture({ nextCursor: 'next' }))
      .mockResolvedValueOnce(
        statementFixture({ openingBalance: '10500.00', closingBalance: '11000.00' }),
      );
    const whole = await read();
    expect(whole).toMatchObject({
      kind: 'ready',
      statement: { openingBalance: '10000.00', closingBalance: '11000.00', nextCursor: null },
    });
    expect(whole.kind === 'ready' && whole.statement.lines).toHaveLength(2);
    expect(getDepositStatement).toHaveBeenLastCalledWith('savings', ACCOUNT, {
      from: '2026-02-01',
      to: '2026-02-28',
      cursor: 'next',
      size: 100,
    });
  });

  it('prints nothing rather than a part of a long statement', async () => {
    getDepositStatement.mockResolvedValue(statementFixture({ nextCursor: 'more' }));
    expect(await read()).toEqual({ kind: 'too-long' });
    expect(getDepositStatement).toHaveBeenCalledTimes(10);
  });

  it('answers a failed read, and one that failed on a later page', async () => {
    getDepositStatement.mockRejectedValueOnce(new Error('down'));
    expect(await read()).toEqual({ kind: 'unavailable' });
    getDepositStatement
      .mockResolvedValueOnce(statementFixture({ nextCursor: 'next' }))
      .mockRejectedValueOnce(new Error('stale'));
    expect(await read()).toEqual({ kind: 'unavailable' });
  });
  it('reads nothing for what is no family, account or date', async () => {
    const [from, to] = ['2026-02-01', '2026-02-28'];
    const refused = [
      readWholeStatement('constructor' as 'savings', ACCOUNT, from, to),
      readWholeStatement('savings', `${ACCOUNT}/../other`, from, to),
      readWholeStatement('savings', ACCOUNT, '../01', to),
      readWholeStatement('savings', ACCOUNT, from, `${to}&size=1`),
    ];
    for (const answer of await Promise.all(refused))
      expect(answer).toEqual({ kind: 'unavailable' });
    expect(getDepositStatement).not.toHaveBeenCalled();
  });
});
