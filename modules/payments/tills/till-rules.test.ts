import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { TillSession } from './till-contract';
import {
  dayState,
  differenceText,
  isLive,
  managesTills,
  managesTillsAt,
  tillActs,
  tillState,
} from './till-rules';

const BRANCH = 'branch-1';
const ALL = ['till.view', 'till.manage', 'till_session.supervise'];
const tenantWide = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
});
const till = { status: 'ACTIVE', branchId: BRANCH, cashBalance: '0.000000' } as const;
const day = (over: Partial<TillSession> = {}) =>
  ({
    tellerId: 'teller',
    businessDate: '2026-09-07',
    status: 'OPEN',
    differenceStatus: null,
    ...over,
  }) as TillSession;
const PENDING = day({ status: 'BALANCING', differenceStatus: 'PENDING' });
const CLOSED = day({ status: 'CLOSED' });
const caller = {
  userId: 'supervisor',
  holder: tenantWide(...ALL),
  selectedBranchId: BRANCH,
  branchName: 'Head Office',
  secondPerson: 'on',
  openDate: '2026-09-07',
} as const;

describe('what a till is doing', () => {
  it('says so in words, the most pressing first', () => {
    const at = (session: TillSession | null | undefined, overLimit = false) =>
      tillState({ status: 'ACTIVE', overLimit }, session).label;
    expect(at(null)).toBe('Not open');
    expect(at(CLOSED, true)).toBe('Not open');
    expect(at(undefined)).toBe('Not known');
    expect(at(day())).toBe('Open');
    expect(at(day(), true)).toBe('Must send cash');
    expect(at(day({ status: 'BALANCING' }))).toBe('Counted');
    expect(at(PENDING, true)).toBe('Difference to decide');
    expect(tillState({ status: 'CLOSED', overLimit: false }, null).label).toBe('Closed for good');
    expect(dayState(CLOSED).label).toBe('Closed');
    expect(dayState(PENDING).label).toBe('Difference to decide');
    expect(isLive(PENDING)).toBe(true);
    expect(isLive(CLOSED)).toBe(false);
  });

  it('gives a difference its side', () => {
    expect(differenceText(null, 'KES')).toBeNull();
    expect(differenceText('0.000000', 'KES')).toBe('None');
    expect(differenceText('-100.000000', 'KES')).toMatch(/^Short by KES\s100\.00$/);
    expect(differenceText('5.5', 'KES')).toMatch(/^Over by KES\s5\.50$/);
  });
});

describe('who manages tills', () => {
  it('counts a grant at one branch, there alone', () => {
    const holder = {
      permissions: ['till.manage', 'till.view'],
      branchPermissions: { 'till.manage': [BRANCH], 'till.view': [BRANCH] },
    };
    expect(managesTills(holder)).toBe(true);
    expect(managesTillsAt(holder, BRANCH)).toBe(true);
    expect(managesTillsAt(holder, 'branch-2')).toBe(false);
    expect(managesTills(tenantWide('till.view'))).toBe(false);
  });
});

describe('what a person can do to a till', () => {
  it('lets a supervisor decide a difference from its own branch', () => {
    expect(tillActs(till, PENDING, caller)).toMatchObject({ acts: ['approve', 'edit'] });
    const elsewhere = tillActs(till, PENDING, { ...caller, selectedBranchId: null });
    expect(elsewhere.acts).toEqual(['edit']);
    expect(elsewhere.note).toContain('Select Head Office');
  });

  it('keeps the holder from deciding their own, unless the second person is off', () => {
    const own = { ...caller, userId: 'teller' };
    expect(tillActs(till, PENDING, own).acts).not.toContain('approve');
    expect(tillActs(till, PENDING, own).note).toContain('someone else');
    const off = tillActs(till, PENDING, { ...own, secondPerson: 'off' });
    expect(off.acts).toContain('approve');
    expect(off.note).toContain('high-severity');
  });

  it("opens a day again on its own date only, and never the holder's own", () => {
    expect(tillActs(till, CLOSED, caller).acts).toEqual(['reopen', 'edit', 'close']);
    const acts = (over: object) => tillActs(till, CLOSED, { ...caller, ...over }).acts;
    expect(acts({ openDate: '2026-09-08' })).not.toContain('reopen');
    expect(acts({ openDate: null })).not.toContain('reopen');
    expect(acts({ openDate: undefined })).toContain('reopen');
    expect(acts({ userId: 'teller' })).not.toContain('reopen');
  });

  it('closes one for good only when it is empty and nobody holds it', () => {
    expect(tillActs(till, null, caller).acts).toEqual(['edit', 'close']);
    expect(tillActs(till, day(), caller).acts).toEqual(['edit']);
    expect(tillActs(till, undefined, caller).acts).toEqual(['edit']);
    expect(tillActs({ ...till, cashBalance: '0.05' }, null, caller).acts).toEqual(['edit']);
    expect(tillActs({ ...till, status: 'CLOSED' }, null, caller).acts).toEqual([]);
  });

  it('offers a reader nothing', () => {
    const reader = { ...caller, holder: tenantWide('till.view') };
    expect(tillActs(till, PENDING, reader)).toEqual({ acts: [] });
  });
});
