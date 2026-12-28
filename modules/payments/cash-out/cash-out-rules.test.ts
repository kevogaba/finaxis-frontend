import { describe, expect, it } from 'vitest';
import type { Payout } from '../payouts/payout-contract';
import type { HeldTill } from '../tills/till-contract';
import { allowsPayout } from '../teller-approvals/teller-approval-rules';
import { payCashPath, payingRefusal, payoutRefusal } from './cash-out-rules';

const TODAY = '2026-09-07';
const holding = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });
const TELLER = holding('till.view', 'till_session.operate', 'payout.view');
const held = (till = {}, session = {}) =>
  ({
    till: { kind: 'TILL', branchId: 'hq', cashBalance: '900', currencyCode: 'KES', ...till },
    session: { status: 'OPEN', businessDate: TODAY, ...session },
  }) as unknown as HeldTill;

describe('a till that pays members', () => {
  it('is a teller’s own, open today', () => {
    const refusal = (...args: Parameters<typeof held>) =>
      payingRefusal(held(...args), TODAY, TELLER);
    expect(refusal()).toBeNull();
    // One above its limit pays: that is how it gets below.
    expect(refusal({ overLimit: true })).toBeNull();
    expect(payingRefusal(null, TODAY, TELLER)).toContain('no till open');
    expect(refusal({ kind: 'VAULT' })).toContain('vault');
    expect(refusal({}, { status: 'BALANCING' })).toContain('Count again');
    expect(refusal({}, { businessDate: '2026-09-04' })).toContain('earlier day');
    expect(payingRefusal(held(), TODAY, holding('till.view', 'payout.view'))).toContain('role');
    expect(payingRefusal(held(), TODAY, holding('till.view', 'till_session.operate'))).toContain(
      'role',
    );
  });
});

describe('a payout paid at a till', () => {
  const payout = (over: Partial<Payout> = {}) => ({
    ...{ channel: 'CASH' as const, status: 'APPROVED' as const, amount: '900.00' },
    ...{ currencyCode: 'KES', branchId: 'hq', tellerDecides: false, ...over },
  });
  const refusal = (over: Partial<Payout> = {}, holder = TELLER) =>
    payoutRefusal(payout(over), held(), holder);

  it('is approved, in cash, and no more than the till holds', () => {
    expect(refusal()).toBeNull();
    expect(refusal({ amount: '900.01' })).toContain('holds less');
    expect(refusal({ channel: 'BANK' })).toContain('cash');
    expect(refusal({ status: 'PENDING' })).toContain('second person');
    expect(refusal({ status: 'CONFIRMED' })).toContain('already');
    expect(refusal({ status: 'CANCELLED' })).toContain('any more');
    expect(refusal({ currencyCode: 'USD' })).toContain('currency');
  });

  it('of savings needs no approval of its own, and is paid once', () => {
    const savings = { tellerDecides: true, status: 'PENDING' as const };
    expect(refusal(savings)).toBeNull();
    expect(refusal({ ...savings, amount: '900.01' })).toContain('holds less');
    expect(refusal({ ...savings, channel: 'BANK' })).toContain('cash');
    expect(refusal({ ...savings, status: 'CONFIRMED' })).toContain('already');
  });

  it('belongs to another branch only for who may post between them', () => {
    expect(refusal({ branchId: 'west' })).toContain('another branch');
    const both = holding(...TELLER.permissions, 'journal.post_inter_branch', 'journal.view');
    expect(refusal({ branchId: 'west' }, both)).toBeNull();
  });

  it('uses an approval for that payout at that session alone', () => {
    const approval = {
      ...{ status: 'APPROVED' as const, operation: 'PAYOUT' as const },
      ...{ tillSessionId: 's1', payoutId: 'p1' },
    };
    const cash = { sessionId: 's1', payoutId: 'p1' };
    expect(allowsPayout(approval, cash)).toBe(true);
    expect(allowsPayout(approval, { ...cash, payoutId: 'p2' })).toBe(false);
    expect(allowsPayout(approval, { ...cash, sessionId: 's2' })).toBe(false);
    expect(allowsPayout({ ...approval, status: 'USED' }, cash)).toBe(false);
    expect(payCashPath('p1', 'a1')).toBe('/payments/till/pay/p1?approval=a1');
  });
});
