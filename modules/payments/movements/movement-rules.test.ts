import { describe, expect, it } from 'vitest';
import type { MyTill } from '../tills/till-contract';
import { LAST_DAY } from '../receipts/receive-form';
import { asksMovements, daysOverdue, movementActs, type Place } from './movement-rules';

const TODAY = '2026-09-07';
const CODES = [
  ...['till.view', 'cash_transfer.request', 'cash_transfer.approve', 'settlement_account.view'],
  ...['journal.view', 'journal.reverse', 'journal.post_inter_branch'],
];
const holding = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });
const without = (code: string) => holding(...CODES.filter((one) => one !== code));
const place = (kind: Place['kind'], id: string, branchId: string | null = 'hq'): Place => ({
  ...{ kind, id, branchId },
  name: `${kind} ${id}`,
});
const having = (id: string, session: Record<string, unknown> = {}) =>
  ({
    businessDate: TODAY,
    held: { till: { id }, session: { status: 'OPEN', businessDate: TODAY, ...session } },
  }) as unknown as MyTill;

const vault = place('VAULT', 'v');
const bank = place('ACCOUNT', 'b');
const float = place('ACCOUNT', 'f');

type Caller = Parameters<typeof movementActs>[1];
const acts = (
  status: Parameters<typeof movementActs>[0]['status'],
  over: Partial<Caller> = {},
  requestedBy = 'other',
) =>
  movementActs(
    { status, requestedBy },
    {
      ...{ userId: 'me', holder: holding(...CODES), selectedBranchId: 'hq', from: bank, to: float },
      ...{ branchName: () => 'Head Office', secondPerson: 'on', mine: null, shown: null, ...over },
    },
  );

describe('what a person can do to a movement', () => {
  it('lets somebody else decide a request, and who asked withdraw it', () => {
    expect(acts('PENDING').acts).toEqual(['approve', 'reject']);
    expect(acts('PENDING', {}, 'me').acts).toEqual(['withdraw']);
    expect(acts('PENDING', { secondPerson: 'off' }, 'me').acts).toEqual(['approve', 'withdraw']);
    expect(acts('PENDING', { from: place('ACCOUNT', 'b', null) }).acts).toEqual([]);
  });

  it('sends from an account at its branch', () => {
    expect(acts('APPROVED').acts).toEqual(['send', 'cancel']);
    const elsewhere = acts('APPROVED', { selectedBranchId: null });
    expect(elsewhere.acts).toEqual(['cancel']);
    expect(elsewhere.note).toContain('Select Head Office');
  });

  it('sends from a vault only for whoever holds it today', () => {
    expect(acts('APPROVED', { from: vault, mine: having('v') }).acts).toEqual(['send', 'cancel']);
    for (const mine of [
      null,
      having('w'),
      having('v', { status: 'BALANCING' }),
      having('v', { businessDate: '2026-09-04' }),
    ]) {
      const read = acts('APPROVED', { from: vault, mine });
      expect(read.acts).toEqual(['cancel']);
      expect(read.note).toContain('Whoever has VAULT v open today');
    }
  });

  it('confirms money on an account only from its statement', () => {
    expect(acts('SENT', { shown: true }).acts).toEqual(['receive', 'cancel']);
    expect(acts('SENT', { shown: false }).note).toContain('Import the statement');
    expect(acts('SENT', { shown: 'unread' }).note).toContain('Reload the page');
    expect(acts('SENT', { shown: null }).note).toContain('Somebody who can read the statements');
  });

  it('counts cash into a vault', () => {
    expect(acts('SENT', { to: vault, mine: having('v') }).acts).toEqual(['receive', 'cancel']);
    expect(acts('SENT', { to: vault }).note).toContain('counts the cash');
  });

  it('asks for one more permission between two branches', () => {
    const to = place('ACCOUNT', 'f', 'westlands');
    const over = { to, shown: true, selectedBranchId: 'westlands' };
    expect(acts('SENT', over).acts).toEqual(['receive']);
    const read = acts('SENT', { ...over, holder: without('journal.post_inter_branch') });
    expect(read.acts).toEqual([]);
    expect(read.note).toContain('another branch');
  });

  it('calls off what was sent only for who may reverse a journal, where it left', () => {
    expect(acts('SENT', { holder: without('journal.reverse') }).acts).toEqual([]);
    expect(acts('SENT', { selectedBranchId: 'westlands' }).acts).toEqual([]);
    expect(acts('APPROVED', { holder: without('journal.reverse') }).acts).toContain('cancel');
  });

  it('leaves a finished movement alone', () => {
    for (const status of ['RECEIVED', 'REJECTED', 'WITHDRAWN', 'CANCELLED'] as const) {
      expect(acts(status)).toEqual({ acts: [] });
    }
  });
});

describe('money on its way', () => {
  it('is late from the day after it was expected', () => {
    const days = (expectedOn: string, status: 'SENT' | 'APPROVED' = 'SENT', today = TODAY) =>
      daysOverdue({ status, expectedOn }, today);
    expect(days('04-09-2026')).toBe(3);
    expect(days('07-09-2026')).toBe(0);
    expect(days('04-09-2026', 'APPROVED')).toBe(0);
    expect(days('04-09-2026', 'SENT', LAST_DAY)).toBe(0);
  });

  it('is asked for by who may move cash and see the accounts', () => {
    expect(asksMovements(holding(...CODES))).toBe(true);
    for (const code of ['till.view', 'cash_transfer.request', 'settlement_account.view']) {
      expect(asksMovements(without(code))).toBe(false);
    }
  });
});
