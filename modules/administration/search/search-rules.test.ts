import { describe, expect, it } from 'vitest';
import { searchResultSchema } from './search-contract';
import { searchOptions, searchText } from './search-rules';

describe('searchText', () => {
  it('trims, needs two characters and keeps at most 64', () => {
    expect(searchText('  g ')).toBeNull();
    expect(searchText(' gr ')).toBe('gr');
    expect(searchText('x'.repeat(70))).toHaveLength(64);
  });
});

describe('searchResultSchema and searchOptions', () => {
  const wire = {
    users: [{ id: 'u1', label: 'Grace Hopper', status: 'ACTIVE', email: 'grace@example.test' }],
    memberships: [
      { id: 'm1', label: 'Grace Hopper', status: 'ACTIVE', membership_type: 'STAFF_MEMBER' },
    ],
    branches: [{ id: 'b1', label: 'Gracefield', status: 'ACTIVE', branch_code: 'GF' }],
    roles: [{ id: 'r1', label: 'Grace role', status: 'ACTIVE', role_code: 'GRACE' }],
  };

  it('orders People, Members, Branches, Roles and links each to its record', () => {
    const options = searchOptions(searchResultSchema.parse(wire), { canOpenMembers: true });
    expect(options.map((o) => [o.group, o.href, o.secondary])).toEqual([
      ['People', '/admin/users/u1', 'grace@example.test'],
      ['Members', '/admin/users/by-membership/m1', 'Staff member'],
      ['Branches', '/admin/branches/b1', 'GF'],
      ['Roles', '/admin/roles/r1', 'GRACE'],
    ]);
  });

  it('lists a member without a link when the caller cannot open users', () => {
    const [, member] = searchOptions(searchResultSchema.parse(wire), { canOpenMembers: false });
    expect(member).toMatchObject({
      group: 'Members',
      href: null,
      secondary: 'Staff member · needs user access',
    });
  });

  it('leaves out a group the platform left out', () => {
    const options = searchOptions(searchResultSchema.parse({ roles: wire.roles }), {
      canOpenMembers: true,
    });
    expect(options.map((o) => o.group)).toEqual(['Roles']);
    expect(searchResultSchema.parse({ users: [] }).users).toEqual([]);
  });
});
