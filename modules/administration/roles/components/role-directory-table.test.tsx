import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { RoleSummary } from '../role-contract';
import { RoleDirectoryTable } from './role-directory-table';

const TELLER = '09000000-0000-4000-8000-000000000007';
const LONG =
  'Compliance, risk and internal audit reviewer for member savings and credit operations';
const ROLES: RoleSummary[] = [
  {
    id: TELLER,
    roleCode: 'TELLER',
    roleName: 'Teller',
    systemRole: false,
    status: 'DISABLED',
    missingViewPermissions: [],
    permissionCount: 5,
    activeUserCount: 2,
  },
  {
    id: '66666666-6666-4666-8666-666666666666',
    roleCode: 'TENANT_ADMIN',
    roleName: LONG,
    systemRole: true,
    status: 'ACTIVE',
    missingViewPermissions: [],
    permissionCount: 5,
    activeUserCount: 2,
  },
];

describe('RoleDirectoryTable', () => {
  it('links each role, marks the sorted column, and leaves Type unsortable', () => {
    renderWithProviders(
      <RoleDirectoryTable
        roles={ROLES}
        sort={{ by: 'roleCode', dir: 'DESC' }}
        sortHref={(field) => `/sort/${field}`}
      />,
    );

    expect(screen.getByRole('columnheader', { name: 'Code' })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    expect(screen.getByRole('columnheader', { name: 'Role' })).not.toHaveAttribute('aria-sort');
    for (const [label, field] of [
      ['Role', 'roleName'],
      ['Code', 'roleCode'],
      ['Status', 'status'],
    ]) {
      expect(screen.getByRole('link', { name: label })).toHaveAttribute('href', `/sort/${field}`);
    }
    expect(
      within(screen.getByRole('columnheader', { name: 'Type' })).queryByRole('link'),
    ).toBeNull();
    expect(screen.getByRole('link', { name: 'Teller' })).toHaveAttribute(
      'href',
      `/admin/roles/${TELLER}`,
    );
    expect(screen.getByRole('link', { name: LONG })).toHaveAttribute('title', LONG);
    expect(screen.getByText('System role')).toBeInTheDocument();
    expect(screen.getByText('Custom role')).toBeInTheDocument();
    expect(screen.getByText('Disabled')).toBeInTheDocument();
  });

  it('shows both counts right-aligned, and a withheld user count as a named dash (BG-15)', () => {
    const [teller, admin] = ROLES as [RoleSummary, RoleSummary];
    const withheld = { ...teller, permissionCount: 0, activeUserCount: null };
    renderWithProviders(
      <RoleDirectoryTable
        roles={[withheld, admin]}
        sort={{ by: 'roleName', dir: 'ASC' }}
        sortHref={() => '/'}
      />,
    );

    for (const name of ['Permissions', 'People']) {
      const header = screen.getByRole('columnheader', { name });
      expect(header).toHaveClass('MuiTableCell-alignRight');
      expect(within(header).queryByRole('link')).toBeNull();
    }
    const tellerRow = screen.getByRole('row', { name: /Teller/ });
    const adminRow = screen.getByRole('row', { name: /Compliance/ });
    // A zero is a count; only null is withheld.
    expect(within(tellerRow).getByText('0')).toBeInTheDocument();
    expect(
      within(tellerRow).getByRole('img', {
        name: 'Needs permission to view role assignments across the institution',
      }),
    ).toHaveTextContent('—');
    expect(within(adminRow).getByText('5')).toBeInTheDocument();
    expect(within(adminRow).getByText('2')).toBeInTheDocument();
    expect(within(adminRow).queryByRole('img')).toBeNull();
  });
});
