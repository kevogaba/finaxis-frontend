import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { viewableBranchOptions, withAppliedBranch } from './branch-options';

const HEAD = '11111111-1111-4111-8111-111111111111';
const WEST = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const VIEW = 'member.view';

const holder = (over: Partial<PermissionHolder>): PermissionHolder => ({
  permissions: [VIEW],
  tenantPermissions: [],
  branchPermissions: {},
  ...over,
});

describe('viewableBranchOptions', () => {
  const index = new Map([
    [WEST, { name: 'Westlands', code: 'W', parentId: null, status: 'ACTIVE' }],
    [HEAD, { name: 'Head Office', code: 'H', parentId: null, status: 'ACTIVE' }],
  ]);

  it('offers every indexed branch to a tenant-wide holder, by name', () => {
    expect(viewableBranchOptions(holder({ tenantPermissions: [VIEW] }), VIEW, index)).toEqual([
      { value: HEAD, label: 'Head Office' },
      { value: WEST, label: 'Westlands' },
    ]);
  });

  it('offers only the branches the code is granted at, never the whole index', () => {
    const scoped = holder({
      branchPermissions: { [VIEW]: [WEST], 'business_calendar.view': [HEAD] },
    });
    expect(viewableBranchOptions(scoped, VIEW, index)).toEqual([
      { value: WEST, label: 'Westlands' },
    ]);
  });

  it('names a granted branch the index lacks by its short id', () => {
    const scoped = holder({ branchPermissions: { [VIEW]: [OTHER] } });
    expect(viewableBranchOptions(scoped, VIEW, new Map())).toEqual([
      { value: OTHER, label: 'Branch 33333333' },
    ]);
  });
});

describe('withAppliedBranch', () => {
  const options = [{ value: WEST, label: 'Westlands' }];

  it('leaves the options alone when no branch is applied, or the applied one is listed', () => {
    expect(withAppliedBranch(options, null)).toBe(options);
    expect(withAppliedBranch(options, WEST)).toBe(options);
  });

  it('adds an applied branch the options do not list, labelled with its short id', () => {
    expect(withAppliedBranch(options, OTHER)).toEqual([
      { value: WEST, label: 'Westlands' },
      { value: OTHER, label: 'Branch 33333333' },
    ]);
  });

  it('offers an applied branch when there are no other options at all', () => {
    expect(withAppliedBranch([], OTHER)).toEqual([{ value: OTHER, label: 'Branch 33333333' }]);
  });
});
