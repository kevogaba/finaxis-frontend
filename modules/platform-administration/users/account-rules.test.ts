import { describe, expect, it } from 'vitest';
import { USER_STATUSES, type UserStatus } from '@/modules/administration/users/user-contract';
import {
  accountActions,
  accountChipLabel,
  accountScopeNote,
  canEditProfile,
  membershipChipLabel,
  PHONE_E164,
  OWN_ACCOUNT,
  type AccountAction,
} from './account-rules';

const ALL = { permissions: ['user.view', 'user.suspend', 'user.activate', 'user.deactivate'] };
const EXPECTED: Record<UserStatus, AccountAction[]> = {
  DRAFT: [],
  PENDING_APPROVAL: [],
  PROVISIONING_IDP: [],
  INVITED: [],
  ACTIVE: ['suspend', 'deactivate'],
  SUSPENDED: ['reactivate'],
  LOCKED: [],
  DEACTIVATING: [],
  DEACTIVATED: [],
  ARCHIVED: [],
};

/** The actions on someone else's account. */
const open = (status: UserStatus, holder: { permissions: string[] }) =>
  accountActions({ status, self: false }, holder);

describe('account rules', () => {
  it.each(USER_STATUSES.map((status) => [status, EXPECTED[status]] as const))(
    'offers each status its actions, and says nothing: %s → %j',
    (status, expected) => {
      expect(open(status, ALL)).toEqual({ actions: expected, note: null });
    },
  );

  it("needs each action's own code and user.view, which it implies (ADR 0030)", () => {
    const holder = (...codes: string[]) => ({ permissions: ['user.view', ...codes] });
    expect(open('ACTIVE', holder('user.suspend')).actions).toEqual(['suspend']);
    expect(open('ACTIVE', holder('user.deactivate')).actions).toEqual(['deactivate']);
    expect(open('ACTIVE', holder('user.activate')).actions).toEqual([]);
    expect(open('SUSPENDED', holder('user.suspend', 'user.deactivate')).actions).toEqual([]);
    expect(open('SUSPENDED', holder('user.activate')).actions).toEqual(['reactivate']);
    expect(open('ACTIVE', holder()).actions).toEqual([]);
    // The mutation without its view.
    expect(open('ACTIVE', { permissions: ['user.suspend'] }).actions).toEqual([]);
  });

  it('closes Suspend and Deactivate on your own account, and says who can', () => {
    const own = { actions: [], note: OWN_ACCOUNT };
    expect(accountActions({ status: 'ACTIVE', self: true }, ALL)).toEqual(own);
    expect(
      accountActions(
        { status: 'ACTIVE', self: true },
        { permissions: ['user.view', 'user.deactivate'] },
      ),
    ).toEqual(own);
  });

  it('says nothing about your own account when no action would be yours anyway', () => {
    expect(
      accountActions({ status: 'ACTIVE', self: true }, { permissions: ['user.view'] }),
    ).toEqual({ actions: [], note: null });
    // Reactivate never needs it: a suspended account can't be signed in.
    expect(accountActions({ status: 'SUSPENDED', self: true }, ALL)).toEqual({
      actions: ['reactivate'],
      note: null,
    });
  });

  it('words the hero chips and the scope notes', () => {
    expect(accountChipLabel('PROVISIONING_IDP')).toBe('Account provisioning identity');
    expect(accountChipLabel('SUSPENDED')).toBe('Account suspended');
    expect(membershipChipLabel('PENDING_APPROVAL')).toBe('Membership pending approval');
    expect(accountScopeNote('institution')).toContain('in every institution they belong to');
    expect(accountScopeNote('institution')).toContain("this institution's own administrators");
    expect(accountScopeNote('platform')).toContain('in every institution they belong to');
    // The platform page has no institution of its own to name.
    expect(accountScopeNote('platform')).not.toContain('this institution');
  });
});

describe('canEditProfile (BG-17)', () => {
  const UPDATE = {
    permissions: ['user.update', 'user.view'],
    tenantPermissions: ['user.update', 'user.view'],
  };

  it.each(USER_STATUSES)('%s: editable unless the account is terminal', (status) => {
    expect(canEditProfile(status, UPDATE)).toBe(status !== 'DEACTIVATED' && status !== 'ARCHIVED');
  });

  it('needs user.update and its view user.view together', () => {
    const holds = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });
    expect(canEditProfile('ACTIVE', holds('user.update'))).toBe(false);
    expect(canEditProfile('ACTIVE', holds('user.view'))).toBe(false);
    expect(canEditProfile('ACTIVE', holds('user.view', 'user.suspend'))).toBe(false);
    expect(canEditProfile('ACTIVE', holds())).toBe(false);
  });

  it('counts only a tenant-wide grant: one held through a branch does not', () => {
    const branchOnly = {
      permissions: ['user.update', 'user.view'],
      tenantPermissions: ['user.view'],
      branchPermissions: { 'user.update': ['b1'] },
    };
    expect(canEditProfile('ACTIVE', branchOnly)).toBe(false);
    expect(canEditProfile('ACTIVE', { permissions: ['user.update', 'user.view'] })).toBe(false);
  });

  it('accepts E.164 phones only: a plus, a non-zero first digit, up to 15 digits', () => {
    for (const phone of ['+254712000140', '+12', '+123456789012345']) {
      expect(PHONE_E164.test(phone), phone).toBe(true);
    }
    for (const phone of ['254712000140', '+0712000140', '+1', '+1234567890123456', '+254 71']) {
      expect(PHONE_E164.test(phone), phone).toBe(false);
    }
  });
});
