import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { MyTill } from '../tills/till-contract';
import { parseTellerApprovalQuery, tellerApprovalListApiPath } from './teller-approval-query';
import { allowsCash, tellerApprovalActs, usableNow } from './teller-approval-rules';

const ME = 'me';
const BRANCH = 'branch';
const holding = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
});
const APPROVER = holding('till.view', 'till_session.operate', 'teller_transaction.approve');
const TELLER = holding('till.view', 'till_session.operate');
const waiting = (requestedBy: string) => ({ status: 'PENDING' as const, requestedBy });
const caller = {
  ...{ userId: ME, branchId: BRANCH, secondPerson: 'on' as const },
  holder: APPROVER,
};

describe('what somebody can do to a request', () => {
  it('lets a colleague decide, and nobody without the permission', () => {
    expect(tellerApprovalActs(waiting('teller'), caller)).toEqual({ acts: ['approve', 'reject'] });
    expect(tellerApprovalActs(waiting('teller'), { ...caller, holder: TELLER }).acts).toEqual([]);
  });

  it('lets the teller take it back, and never reject it', () => {
    const { acts, note } = tellerApprovalActs(waiting(ME), caller);
    expect(acts).toEqual(['withdraw']);
    expect(note).toMatch(/a colleague whose limit covers it must approve/);
  });

  it.each(['off', 'unknown'] as const)(
    'lets the teller approve their own while the setting is %s',
    (secondPerson) => {
      const { acts, note } = tellerApprovalActs(waiting(ME), { ...caller, secondPerson });
      expect(acts).toEqual(['approve', 'withdraw']);
      expect(note).toMatch(/high-severity/);
      expect(
        tellerApprovalActs(waiting(ME), { ...caller, secondPerson, holder: TELLER }).acts,
      ).toEqual(['withdraw']);
    },
  );

  it('offers nothing once it is decided, or where the till can’t be read', () => {
    expect(tellerApprovalActs({ ...waiting('teller'), status: 'USED' }, caller).acts).toEqual([]);
    expect(tellerApprovalActs(waiting('teller'), { ...caller, branchId: null }).acts).toEqual([]);
  });
});

const mine = (session: object) =>
  ({
    held: { session: { id: 's1', status: 'OPEN', businessDate: '2026-09-07', ...session } },
    businessDate: '2026-09-07',
  }) as MyTill;

describe('using an approval', () => {
  const approved = { status: 'APPROVED' as const, tillSessionId: 's1' };

  it('is good at the same session while it is open today', () => {
    expect(usableNow(approved, mine({}))).toBe(true);
    expect(usableNow({ ...approved, status: 'USED' }, mine({}))).toBe(false);
    expect(usableNow(approved, mine({ id: 's2' }))).toBe(false);
    expect(usableNow(approved, mine({ status: 'COUNTED' }))).toBe(false);
    expect(usableNow(approved, mine({ businessDate: '2026-09-06' }))).toBe(false);
    expect(usableNow(approved, null)).toBe(false);
  });

  it('allows exactly one member and amount', () => {
    const approval = {
      ...approved,
      ...{ operation: 'RECEIPT' as const, memberId: 'm1', amount: '600000.00' },
    };
    const cash = { sessionId: 's1', memberId: 'm1', amount: '600000' };
    expect(allowsCash(approval, cash)).toBe(true);
    expect(allowsCash(approval, { ...cash, amount: '600000.01' })).toBe(false);
    expect(allowsCash(approval, { ...cash, memberId: 'm2' })).toBe(false);
    expect(allowsCash({ ...approval, operation: 'PAYOUT' }, cash)).toBe(false);
    expect(allowsCash({ ...approval, status: 'EXPIRED' }, cash)).toBe(false);
  });
});

describe('the list’s address', () => {
  it('sends a status the platform knows and drops any other', () => {
    const path = (search: string) =>
      tellerApprovalListApiPath(parseTellerApprovalQuery(new URLSearchParams(search)));
    expect(path('status=APPROVED&page=1')).toBe(
      '/api/v1/teller-approvals?status=APPROVED&page=1&size=20',
    );
    expect(path('status=nope')).toBe('/api/v1/teller-approvals?page=0&size=20');
  });
});
