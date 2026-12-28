import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { consentBlock } from './consent-access';

const CODES = ['member.view', 'member_consent.record'];
const member = { erasedAt: null as string | null, homeBranchId: 'b-1' };
const wide: PermissionHolder = { permissions: CODES, tenantPermissions: CODES };
const atBranch = (branchId: string, permissions: string[]): PermissionHolder => ({
  permissions,
  tenantPermissions: [],
  branchPermissions: Object.fromEntries(CODES.map((code) => [code, [branchId]])),
});

describe('consentBlock', () => {
  it('needs the code at the member’s home branch, with that branch selected', () => {
    expect(consentBlock(member, wide)).toBeNull();
    expect(consentBlock(member, atBranch('b-1', CODES))).toBeNull();
    expect(consentBlock(member, atBranch('b-1', []))).toBe('select-branch');
    expect(consentBlock(member, atBranch('b-2', CODES))).toBe('no-access');
  });

  it('records nothing more about somebody whose details were erased', () => {
    expect(consentBlock({ ...member, erasedAt: '2026-09-08T09:00:00Z' }, wide)).toBe('erased');
  });
});
