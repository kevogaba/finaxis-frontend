import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { Payout } from './payout-contract';
import { payoutActs, payoutNote, payoutSource, paysHeldMoneyBack } from './payout-rules';

const BRANCH = '5f000000-0000-4000-8000-0000000000b1';
const CODES = [
  ...['payout.view', 'payout.prepare', 'payout.approve', 'journal.view', 'journal.reverse'],
  ...['member.view', 'gl_account.view'],
];
const holding = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
  branchPermissions: {},
});
const all = holding(...CODES);
const caller = { userId: 'me', holder: all, secondPerson: 'on' as const };
type Given = Parameters<typeof payoutNote>[0];
const payout = (over: Partial<Given> = {}): Given => ({
  ...{ status: 'PENDING', channel: 'CASH', batchId: null, branchId: BRANCH },
  ...{ requestedBy: 'colleague', failureCode: null, tellerDecides: false },
  ...over,
});

describe('what a person can do to a payout', () => {
  it.each<[string, Partial<Payout>, string[]]>([
    ['cash that waits', {}, ['approve', 'channel', 'cancel']],
    ['savings in cash, which a teller pays', { tellerDecides: true }, ['channel', 'cancel']],
    [
      'savings by cheque',
      { tellerDecides: true, channel: 'CHEQUE' },
      ['approve', 'channel', 'cancel'],
    ],
    ['a cheque that waits', { channel: 'CHEQUE' }, ['approve', 'channel', 'cancel']],
    ['a transfer, which a file pays', { channel: 'BANK' }, ['channel', 'cancel']],
    ['their own release', { requestedBy: 'me' }, ['channel']],
    ['one in a file', { channel: 'BANK', batchId: 'file' }, []],
    ['approved cash', { status: 'APPROVED' }, ['cancel']],
    ['one that was sent', { status: 'ISSUED', channel: 'BANK' }, ['confirm', 'fail']],
    ['a cheque that was written', { status: 'ISSUED', channel: 'CHEQUE' }, []],
    ['one that was paid', { status: 'CONFIRMED' }, []],
    ['one that failed', { status: 'FAILED' }, []],
  ])('%s', (_what, over, acts) => {
    expect(payoutActs(payout(over), caller)).toEqual(acts);
  });

  it.each(['off', 'unknown'] as const)(
    'lets who released the money approve where the check is %s, never cancel',
    (secondPerson) => {
      expect(payoutActs(payout({ requestedBy: 'me' }), { ...caller, secondPerson })).toEqual([
        'approve',
        'channel',
      ]);
    },
  );

  it('offers nothing without the permissions', () => {
    const holder = holding('payout.view');
    expect(payoutActs(payout(), { ...caller, holder })).toEqual([]);
    expect(payoutActs(payout({ status: 'ISSUED' }), { ...caller, holder })).toEqual([]);
  });

  it('takes nothing back without the permission to reverse journals', () => {
    const holder = holding('payout.view', 'payout.prepare', 'payout.approve');
    expect(payoutActs(payout(), { ...caller, holder })).toEqual(['approve', 'channel']);
    expect(
      payoutActs(payout({ status: 'ISSUED', channel: 'BANK' }), { ...caller, holder }),
    ).toEqual(['confirm']);
  });
});

describe('where a payout stands', () => {
  it.each<[Partial<Given>, boolean | null, RegExp | undefined]>([
    [{ batchId: 'file', channel: 'BANK' }, null, /waits for a second person/],
    [{ channel: 'BANK' }, true, /next payment file/],
    [{ channel: 'BANK' }, null, /next payment file/],
    [{ channel: 'BANK' }, false, /no approved bank account/],
    [{ channel: 'MOBILE_MONEY' }, false, /no approved mobile money number/],
    [{}, null, /once a second person approves/],
    [{ tellerDecides: true }, null, /from their till, within their own limit/],
    [{ tellerDecides: true, channel: 'CHEQUE' }, null, /once a second person approves/],
    [{ requestedBy: 'me' }, null, /a colleague must approve/],
    [{ status: 'APPROVED' }, null, /teller can now pay/],
    [{ status: 'APPROVED', channel: 'CHEQUE' }, null, /cheque can now be written/],
    [{ status: 'APPROVED', batchId: 'file' }, null, /with its payment file/],
    [{ status: 'ISSUED', channel: 'BANK' }, null, /bank statement/],
    [{ status: 'ISSUED', channel: 'CHEQUE' }, null, /cheque was written/],
    [{ status: 'FAILED', failureCode: 'RETURNED' }, null, /came back.*owed the money again/],
    [{ status: 'CANCELLED' }, null, /cancelled/],
    [{ status: 'CONFIRMED' }, null, undefined],
  ])('%o', (over, hasAccount, note) => {
    const said = payoutNote(payout(over), caller, hasAccount);
    if (note === undefined) expect(said).toBeUndefined();
    else expect(said).toMatch(note);
  });

  it('warns whoever may approve their own', () => {
    const own = payout({ requestedBy: 'me' });
    expect(payoutNote(own, { ...caller, secondPerson: 'off' }, null)).toMatch(/high-severity/);
  });
});

it('names what the money is for', () => {
  expect(['shares', 'payments', 'deposits', 'loans'].map(payoutSource)).toEqual([
    'Dividend',
    'Money held',
    'Savings',
    'Other money owed',
  ]);
});

it('pays held money back only at a branch where the person prepares payouts', () => {
  expect(paysHeldMoneyBack(all, BRANCH)).toBe(true);
  expect(paysHeldMoneyBack(holding('payout.view'), BRANCH)).toBe(false);
});
