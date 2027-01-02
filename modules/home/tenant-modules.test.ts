import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { membersNavigationItems } from '@/modules/members/members-navigation';
import { landingPath } from './landing';
import { homeModules, openableModules, TENANT_MODULES } from './tenant-modules';

const tenantWide = (...permissions: string[]): PermissionHolder => ({
  permissions,
  tenantPermissions: permissions,
});
const atOneBranch = (...codes: string[]): PermissionHolder => ({
  permissions: [],
  branchPermissions: Object.fromEntries(codes.map((code) => [code, ['b-1']])),
});
const ids = (holder: PermissionHolder) => homeModules(holder).map(({ id }) => id);
const labels = (holder: PermissionHolder) =>
  homeModules(holder)[0]?.links.map(({ label }) => label);

const EVERYTHING = tenantWide(
  ...TENANT_MODULES.flatMap(({ navigation }) =>
    navigation.flatMap(({ requiresAny }) => requiresAny ?? []),
  ),
);

describe('homeModules', () => {
  it('lists the modules in one order for everyone, and none without permissions', () => {
    expect(ids(EVERYTHING)).toEqual([
      'members',
      'shares',
      'deposits',
      'loans',
      'payments',
      'accounting',
      'administration',
    ]);
    expect(ids(tenantWide('auth.select_branch', 'iam.profile.read'))).toEqual([]);
  });

  it('counts a branch grant while All branches is selected', () => {
    expect(ids(atOneBranch('member.view'))).toEqual(['members']);
    expect(ids(atOneBranch('journal.view'))).toEqual(['accounting']);
  });

  it('gives no Administration card for background pages beside another module', () => {
    const operator = tenantWide(
      'member.view',
      'branch.view',
      'business_date.view',
      'business_calendar.view',
    );
    expect(ids(operator)).toEqual(['members']);
    expect(openableModules(operator)).toEqual(['members', 'administration']);
    expect(ids(tenantWide('member.view', 'branch.view', 'user.view'))).toEqual([
      'members',
      'administration',
    ]);
  });

  it('gives it when there is no other module, so nobody with a page is told they have none', () => {
    expect(ids(tenantWide('branch.view'))).toEqual(['administration']);
  });

  it("opens Members at the first list the holder can read, and the others' overview", () => {
    expect(homeModules(EVERYTHING).map(({ href }) => href)).toEqual([
      '/members',
      '/shares/accounts',
      '/deposits/accounts',
      '/loans/applications',
      // Whoever looks after everybody's tills starts there.
      '/payments/tills',
      '/accounting',
      '/admin',
    ]);
    expect(homeModules(tenantWide('employer.view'))[0]?.href).toBe('/members/employers');
  });

  it('lists up to five quick links, or four and how many pages there are', () => {
    const [members, shares, , , , accounting, administration] = homeModules(EVERYTHING);
    expect(shares).toMatchObject({
      href: '/shares/accounts',
      links: [
        { href: '/shares/accounts', label: 'Accounts' },
        { href: '/shares/requests', label: 'Requests' },
        { href: '/shares/behind', label: 'Behind on shares' },
        { href: '/shares/dividends', label: 'Dividends' },
        { href: '/shares/products', label: 'Products' },
      ],
    });
    expect(members?.links.map(({ label }) => label)).toEqual([
      'Register',
      'Applications',
      'Changes',
      'Find a member',
    ]);
    expect(members?.pageCount).toBe(membersNavigationItems.length);
    expect(accounting?.links.map(({ label }) => label)).toEqual([
      'Manual journals',
      'Posted journals',
      'Reports',
      'Approvals',
    ]);
    expect(accounting?.pageCount).toBe(12);
    expect(administration?.links.map(({ label }) => label)).toEqual([
      'Users & access',
      'Branches',
      'Roles & permissions',
      'Settings',
    ]);
    expect(administration?.pageCount).toBe(13);
  });

  it("replaces a link the holder can't open with the menu's next page", () => {
    expect(labels(tenantWide('accounting_report.view', 'gl_account.view'))).toEqual([
      'Reports',
      'Chart of accounts',
    ]);
  });

  it('has no quick links where the module has no page of its own to list', () => {
    expect(labels(tenantWide('reconciliation.view'))).toEqual([]);
  });
});

describe('TENANT_MODULES', () => {
  it('prefers only pages that exist', () => {
    for (const { navigation, preferred } of TENANT_MODULES) {
      expect(navigation.map(({ href }) => href)).toEqual(expect.arrayContaining([...preferred]));
    }
  });
});

describe('landingPath', () => {
  const members = { href: '/members' };
  const accounting = { href: '/accounting' };
  it.each([
    ['one module', [members], false, '/members'],
    ['one module and platform access', [members], true, '/home'],
    ['two modules', [members, accounting], false, '/home'],
    ['no module', [], false, '/home'],
    ['platform access alone', [], true, '/home'],
  ])('sends a person with %s to the right place', (_label, modules, platformAccess, path) => {
    expect(landingPath(modules, platformAccess)).toBe(path);
  });
});
