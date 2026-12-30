import { describe, expect, it } from 'vitest';
import type { MyTill, Till } from '../tills/till-contract';
import { transferActs } from './transfer-rules';

const TODAY = '2026-09-07';
const CODES = [
  ...['till.view', 'till_session.operate', 'cash_transfer.request', 'cash_transfer.approve'],
  ...['journal.view', 'journal.post_inter_branch'],
];
const holding = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });
const till = (id: string, branchId = 'hq') => ({ id, branchId, name: `Till ${id}` }) as Till;
const having = (id: string, session: Record<string, unknown> = {}) =>
  ({
    businessDate: TODAY,
    held: { till: till(id), session: { status: 'OPEN', businessDate: TODAY, ...session } },
  }) as unknown as MyTill;

type Caller = Parameters<typeof transferActs>[1];
const acts = (
  status: Parameters<typeof transferActs>[0]['status'],
  over: Partial<Caller> = {},
  requestedBy = 'other',
) =>
  transferActs(
    { status, requestedBy },
    {
      userId: 'me',
      holder: holding(...CODES),
      selectedBranchId: 'hq',
      from: till('a'),
      to: till('b'),
      toBranchName: 'Head Office',
      secondPerson: 'on',
      mine: null,
      ...over,
    },
  );

describe('what a person can do to a transfer', () => {
  it('lets somebody else decide a request', () => {
    expect(acts('PENDING').acts).toEqual(['approve', 'reject']);
    expect(acts('PENDING', { holder: holding('till.view') })).toEqual({ acts: [] });
    expect(acts('PENDING', { from: undefined })).toEqual({ acts: [] });
  });

  it('leaves who asked to withdraw it, and to approve it only with the second person off', () => {
    const own = acts('PENDING', {}, 'me');
    expect(own.acts).toEqual(['withdraw']);
    expect(own.note).toContain('someone else must approve');
    expect(acts('PENDING', { secondPerson: 'off' }, 'me').acts).toEqual(['approve', 'withdraw']);
    expect(acts('PENDING', { secondPerson: 'unknown' }, 'me').acts).toEqual([
      'approve',
      'withdraw',
    ]);
  });

  it('lets whoever has the other till open today receive the cash', () => {
    expect(acts('APPROVED', { mine: having('b') }).acts).toEqual(['receive', 'cancel']);
    for (const mine of [
      null,
      having('c'),
      having('b', { status: 'BALANCING' }),
      having('b', { businessDate: '2026-09-04' }),
    ]) {
      const read = acts('APPROVED', { mine });
      expect(read.acts).toEqual(['cancel']);
      expect(read.note).toContain('Whoever has Till b open today');
    }
  });

  it('never lets the sender receive it, and says nothing to them of receiving', () => {
    expect(acts('APPROVED', { mine: having('a') })).toEqual({ acts: ['cancel'] });
  });

  it('receives only at the branch the cash arrives in', () => {
    const elsewhere = acts('APPROVED', { mine: having('b'), selectedBranchId: null });
    expect(elsewhere.acts).toEqual(['cancel']);
    expect(elsewhere.note).toContain('Select Head Office');
  });

  it('asks for one more permission between two branches', () => {
    const from = till('a', 'westlands');
    expect(acts('APPROVED', { mine: having('b'), from }).acts).toContain('receive');
    const without = acts('APPROVED', {
      ...{ mine: having('b'), from },
      holder: holding(...CODES.filter((code) => code !== 'journal.post_inter_branch')),
    });
    expect(without.acts).toEqual(['cancel']);
    expect(without.note).toContain('another branch');
  });

  it('leaves a finished transfer alone', () => {
    for (const status of ['RECEIVED', 'REJECTED', 'WITHDRAWN', 'CANCELLED'] as const) {
      expect(acts(status, { mine: having('b') })).toEqual({ acts: [] });
    }
  });
});
