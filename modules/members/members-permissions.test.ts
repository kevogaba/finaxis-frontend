import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { holdsMembersAccess } from './members-permissions';

const holder = (over: Partial<PermissionHolder>): PermissionHolder => ({
  permissions: [],
  tenantPermissions: [],
  branchPermissions: {},
  ...over,
});

describe('holdsMembersAccess', () => {
  it('counts member.view held tenant-wide, or at any one branch (BG-03)', () => {
    expect(
      holdsMembersAccess(
        holder({ permissions: ['member.view'], tenantPermissions: ['member.view'] }),
      ),
    ).toBe(true);
    expect(holdsMembersAccess(holder({ branchPermissions: { 'member.view': ['branch-1'] } }))).toBe(
      true,
    );
  });

  it('counts employer.view too, which opens the Employers list', () => {
    expect(
      holdsMembersAccess(holder({ branchPermissions: { 'employer.view': ['branch-1'] } })),
    ).toBe(true);
  });

  it('counts the data requests’ view, held tenant-wide only', () => {
    const code = 'data_subject_request.view';
    expect(holdsMembersAccess(holder({ permissions: [code], tenantPermissions: [code] }))).toBe(
      true,
    );
    expect(holdsMembersAccess(holder({ branchPermissions: { [code]: ['branch-1'] } }))).toBe(false);
  });

  it('does not count a staff membership code, or capturing without the view', () => {
    expect(
      holdsMembersAccess(
        holder({
          permissions: ['membership.view', 'member.capture'],
          tenantPermissions: ['membership.view', 'member.capture'],
        }),
      ),
    ).toBe(false);
  });
});
