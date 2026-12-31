import { describe, expect, it } from 'vitest';
import { sumAmounts } from '@/lib/accounting/money';
import type { HeldTill, MyTill } from '../tills/till-contract';
import { branchRefusal, dayActs, dayFigures } from './my-till-rules';

const TODAY = '2026-09-07';
const held = (session: Record<string, unknown> = {}, till: Record<string, unknown> = {}) =>
  ({
    till: { kind: 'TILL', cashBalance: '100.00', cashLimit: '500.00', overLimit: false, ...till },
    session: { status: 'OPEN', businessDate: TODAY, differenceStatus: null, ...session },
  }) as unknown as HeldTill;
const actsOf = (...args: Parameters<typeof held>) => dayActs(held(...args), TODAY, false);

describe('a role for some branches alone', () => {
  it('works on the till while one of them is selected, never at All branches', () => {
    const codes = ['till.view', 'till_session.operate'];
    const branchPermissions = Object.fromEntries(codes.map((code) => [code, ['hq']]));
    const till = { branchId: 'hq' };
    expect(branchRefusal({ permissions: codes, branchPermissions }, till, 'HQ')).toBeNull();
    const all = branchRefusal({ permissions: [], branchPermissions }, till, 'HQ');
    expect(all).toBe('Select HQ at the top of the page to work on this till.');
  });
});

describe('the next step at a till', () => {
  it('takes cash, sends it and counts while open', () => {
    expect(actsOf()).toEqual({ acts: ['take', 'pay', 'savings', 'send', 'count'] });
    expect(actsOf({}, { cashBalance: '0' }).acts).toEqual(['take', 'count']);
    expect(actsOf({}, { kind: 'VAULT' }).acts).toEqual(['send', 'count']);
    const over = actsOf({}, { overLimit: true });
    expect(over.acts).not.toContain('take');
    expect(over.acts).toContain('pay');
    expect(over.note).toContain('no more cash');
  });

  it('counts first on a day that is over', () => {
    const late = actsOf({ businessDate: '2026-09-04' });
    expect(late.acts).toEqual(['count', 'send']);
    expect(late.note).toContain('This day is over');
  });

  it('waits for a supervisor while a difference is undecided', () => {
    const count = { status: 'BALANCING', differenceStatus: 'PENDING' };
    expect(actsOf(count).acts).toEqual(['resume']);
    expect(actsOf({ ...count, businessDate: '2026-09-04' }).acts).toEqual([]);
  });

  it('empties a counted till before it closes', () => {
    const count = { status: 'BALANCING' };
    expect(actsOf(count).acts).toEqual(['send', 'resume']);
    const waiting = dayActs(held(count), TODAY, true);
    expect(waiting.acts).toEqual(['resume']);
    expect(waiting.note).toContain('on its way');
    expect(actsOf(count, { cashBalance: '0' }).acts).toEqual(['close', 'resume']);
    expect(actsOf({ ...count, differenceStatus: 'APPROVED' }, { cashBalance: '0' }).acts).toEqual([
      'close',
    ]);
  });

  it('closes a vault with its cash in it, and nothing once closed', () => {
    expect(actsOf({ status: 'BALANCING' }, { kind: 'VAULT' }).acts).toEqual(['close', 'resume']);
    expect(actsOf({ status: 'CLOSED' })).toEqual({ acts: [] });
  });
});

describe('the figures of a day', () => {
  const figures = (totals: MyTill['totals'], till = {}) =>
    dayFigures(held({}, till), totals, (amount) => amount, sumAmounts);

  it('takes what was undone off the receipts, and shows what left as a plain amount', () => {
    const [cash, taken, paid] = figures([
      { type: 'RECEIPT', count: 3, amount: '900.00' },
      { type: 'REVERSAL', count: 1, amount: '-100.00' },
      { type: 'PAYOUT', count: 1, amount: '-50.00' },
    ]);
    expect(cash).toMatchObject({ label: 'Cash in the till', caption: 'Limit 500.00' });
    expect(taken?.amount).toMatch(/^800(\.0+)?$/);
    expect(taken?.caption).toBe('3 receipts, 1 undone');
    expect(paid?.amount).toMatch(/^50(\.0+)?$/);
  });

  it('shows a day with nothing as zero, and a vault without a limit', () => {
    const [cash, taken] = figures([], { kind: 'VAULT', cashLimit: null });
    expect(cash).toMatchObject({ label: 'Cash in the vault', caption: 'No limit' });
    expect(taken).toMatchObject({ amount: '0', caption: '0 receipts' });
  });
});
