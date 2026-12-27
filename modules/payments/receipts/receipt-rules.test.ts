import { describe, expect, it } from 'vitest';
import type { HeldTill } from '../tills/till-contract';
import {
  cashRefusal,
  counterReference,
  partName,
  reachesBranches,
  takeCashPath,
  typedReference,
} from './receipt-rules';

const TODAY = '07-09-2026';
const teller = (...codes: string[]) => {
  const held = ['receipt.record', 'receipt.view', 'till_session.operate', 'till.view', ...codes];
  return {
    permissions: held,
    branchPermissions: Object.fromEntries(held.map((code) => [code, ['hq']])),
  };
};
const held = (till = {}, session = {}) =>
  ({
    till: { kind: 'TILL', branchId: 'hq', overLimit: false, ...till },
    session: { status: 'OPEN', businessDate: TODAY, ...session },
  }) as unknown as HeldTill;

describe('receipt rules', () => {
  it('names what a part paid', () => {
    expect(partName('SHARES', 'x', 'Ordinary shares')).toBe('Ordinary shares');
    expect(partName('SHARES', 'x')).toBe('Shares');
    expect(partName('FEE', 'cheque:1')).toBe('Bounced cheque fee');
    expect(partName('FEE', 'entrance-fee:1', null)).toBe('Entrance fee');
    expect(partName('FEE', 'other')).toBe('Fee');
    expect(partName('HELD', 'x')).toBe('Held for the member');
  });

  it('makes the same reference for a second try, and never shows it as typed', () => {
    const made = counterReference('0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b');
    expect(made).toBe('COUNTER-0B6F2F3A1C2D');
    expect(typedReference(made)).toBeNull();
    expect(typedReference('SLIP-4471')).toBe('SLIP-4471');
  });

  it('puts only the id and the amount in the address', () => {
    expect(takeCashPath('id')).toBe('/payments/till/take?member=id');
    expect(takeCashPath('id', '12.50')).toBe('/payments/till/take?member=id&amount=12.50');
  });

  it('takes cash at an open till of today only', () => {
    const refusal = (...args: Parameters<typeof held>) =>
      cashRefusal(held(...args), TODAY, teller());
    expect(refusal()).toBeNull();
    expect(cashRefusal(null, TODAY, teller())).toContain('no till open');
    expect(refusal({ kind: 'VAULT' })).toContain('vault');
    expect(refusal({}, { status: 'BALANCING' })).toContain('Count again');
    expect(refusal({}, { businessDate: '04-09-2026' })).toContain('earlier day');
    expect(refusal({ overLimit: true })).toContain('more than it may');
    expect(refusal({ branchId: 'west' })).toContain('role');
  });

  it('passes money to another branch only for who may at both', () => {
    expect(reachesBranches(teller(), 'hq', ['hq'])).toBe(true);
    expect(reachesBranches(teller(), 'hq', ['hq', 'west'])).toBe(false);
    const codes = ['journal.post_inter_branch', 'journal.view'];
    expect(reachesBranches(teller(...codes), 'hq', ['west'])).toBe(false);
    expect(reachesBranches({ permissions: codes, tenantPermissions: codes }, 'hq', ['west'])).toBe(
      true,
    );
  });
});
