import { describe, expect, it } from 'vitest';
import type { HeldTill } from '../tills/till-contract';
import type { MemberObligations } from './receipt-contract';
import {
  branchesPaid,
  cashRefusal,
  counterReference,
  explainObligations,
  obligationRows,
  partName,
  reachesBranches,
  recordsReceipts,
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
    expect(typedReference('CHEQUE:01:000184:1e000000-0000-4000-8000-000000000004')).toBe(
      'Cheque 000184',
    );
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

  it('lists what a member can pay, and where it is kept when that is elsewhere', () => {
    const one = { type: 'SHARES', due: '3000', dueSince: null, accepts: null, name: 'Shares' };
    const read = {
      obligations: [
        { ...one, reference: 'a', branchId: 'hq', dueSince: '01-08-2026' },
        { ...one, reference: 'b', branchId: 'west' },
      ],
      plan: { parts: [{ type: 'SHARES', reference: 'b', amount: '10' }], held: '0' },
    } as unknown as MemberObligations;
    const notes = obligationRows(read, 'hq', (id) => id.toUpperCase()).map(({ note }) => note);
    expect(notes).toEqual([expect.stringMatching(/^Due since .*Aug/), 'Kept at WEST']);
    expect(branchesPaid(read)).toEqual(['west']);
    expect(branchesPaid({ ...read, plan: null })).toEqual([]);
  });

  it('records money in accounts only for who can choose one', () => {
    const codes = ['receipt.view', 'receipt.record', 'settlement_account.view'];
    const everywhere = (held: string[]) => ({ permissions: held, tenantPermissions: held });
    expect(recordsReceipts(everywhere(codes))).toBe(true);
    for (const code of codes) {
      expect(recordsReceipts(everywhere(codes.filter((held) => held !== code)))).toBe(false);
    }
  });

  it('says that a member who left pays nothing', () => {
    const problem = { code: 'payments.receipt_member_left', title: 'x', message: 'y' };
    const view = (code: string) =>
      explainObligations({ ...problem, code } as Parameters<typeof explainObligations>[0]);
    expect(view(problem.code).title).toContain('has left');
    expect(view('other').title).toBe('x');
  });
});
