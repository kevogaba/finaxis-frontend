import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import {
  closuresCountLabel,
  holdsProposeAtBranch,
  proposalScope,
  recordDescription,
  scopeLabel,
} from './business-calendar-rules';

const HEAD = '11111111-1111-4111-8111-111111111111';
const WEST = '22222222-2222-4222-8222-222222222222';

const holder = (over: Partial<PermissionHolder>): PermissionHolder => ({
  permissions: ['business_calendar.view'],
  tenantPermissions: [],
  branchPermissions: {},
  ...over,
});

describe('scopeLabel', () => {
  it('names a whole-institution closure, the branch, or a short id when the name is unknown', () => {
    expect(scopeLabel(null, new Map())).toBe('Whole institution');
    expect(scopeLabel(HEAD, new Map([[HEAD, 'Head Office']]))).toBe('Head Office');
    expect(scopeLabel(WEST, new Map())).toMatch(/^Branch /);
  });
});

describe('closuresCountLabel', () => {
  it('never shows a scoped count as the institution total', () => {
    expect(closuresCountLabel(3, false)).toBe('3 closures');
    expect(closuresCountLabel(1, false)).toBe('1 closure');
    expect(closuresCountLabel(3, true)).toBe('3 closures you can view');
  });
});

describe('proposalScope', () => {
  const index = new Map([
    [HEAD, { name: 'Head office', code: 'HO', parentId: null, status: 'ACTIVE' }],
    [WEST, { name: 'Westlands', code: 'WL', parentId: null, status: 'ACTIVE' }],
  ]);

  it('offers the whole institution and every indexed branch to a tenant-wide proposer', () => {
    const tenant = holder({
      permissions: ['business_calendar.view', 'business_calendar.propose'],
      tenantPermissions: ['business_calendar.view', 'business_calendar.propose'],
    });
    expect(proposalScope(tenant, index, false)).toEqual({
      whole: true,
      branches: [
        { value: HEAD, label: 'Head office' },
        { value: WEST, label: 'Westlands' },
      ],
      capped: false,
    });
  });

  it('offers a branch-scoped proposer only its own branches, never the whole institution', () => {
    const scoped = holder({
      permissions: ['business_calendar.view', 'business_calendar.propose'],
      branchPermissions: {
        'business_calendar.view': [WEST],
        'business_calendar.propose': [WEST],
      },
    });
    expect(proposalScope(scoped, index, false)).toEqual({
      whole: false,
      branches: [{ value: WEST, label: 'Westlands' }],
      capped: false,
    });
  });

  it('offers nothing to a holder of the proposal nowhere', () => {
    expect(proposalScope(holder({}), index, false)).toEqual({
      whole: false,
      branches: [],
      capped: false,
    });
  });

  it('says the index is capped, so the picker can tell it is not the whole institution', () => {
    const tenant = holder({
      permissions: ['business_calendar.view', 'business_calendar.propose'],
      tenantPermissions: ['business_calendar.view', 'business_calendar.propose'],
    });
    expect(proposalScope(tenant, index, true).capped).toBe(true);
  });

  it('suffixes a non-ACTIVE branch with its status, which a tenant-wide proposer may name', () => {
    const tenant = holder({
      permissions: ['business_calendar.view', 'business_calendar.propose'],
      tenantPermissions: ['business_calendar.view', 'business_calendar.propose'],
    });
    const withSuspended = new Map([
      [HEAD, { name: 'Head office', code: 'HO', parentId: null, status: 'ACTIVE' }],
      [WEST, { name: 'Westlands', code: 'WL', parentId: null, status: 'SUSPENDED' }],
    ]);
    expect(proposalScope(tenant, withSuspended, false).branches).toEqual([
      { value: HEAD, label: 'Head office' },
      { value: WEST, label: 'Westlands (suspended)' },
    ]);
  });
});

describe('recordDescription', () => {
  it('says what a closure of each status is, so the record is not the same for all', () => {
    expect(recordDescription('PENDING')).toBe('Waiting for a second person to decide it.');
    expect(recordDescription('APPROVED')).toContain('The day is closed');
    expect(recordDescription('REJECTED')).toContain('closes no day');
    expect(recordDescription('WITHDRAWN')).toContain('closes no day');
    expect(recordDescription('CANCELLED')).toContain('closes no day');
  });
});

describe('holdsProposeAtBranch', () => {
  it('is true for a holder of the proposal at some branch, and false for one holding it nowhere', () => {
    const atBranch = holder({
      permissions: ['business_calendar.view', 'business_calendar.propose'],
      branchPermissions: { 'business_calendar.propose': [WEST] },
    });
    expect(holdsProposeAtBranch(atBranch)).toBe(true);
    expect(holdsProposeAtBranch(holder({}))).toBe(false);
  });
});
