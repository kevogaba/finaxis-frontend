import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { AppLoading } from './app-loading';

const { usePathname } = vi.hoisted(() => ({ usePathname: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => usePathname() as string }));

describe('AppLoading', () => {
  it.each([
    ['/home', 'overview'],
    ['/start', 'overview'],
    ['/platform-admin', 'overview'],
    ['/admin/users', 'list'],
    ['/accounting/journals/17', 'record'],
    ['/platform-admin/tenants/new', 'form'],
    ['/profile/roles', 'record'],
    // The Members workspace opens on its register, not an overview.
    ['/members', 'list'],
    ['/members/find', 'form'],
    ['/shares/accounts', 'list'],
    ['/shares/accounts/1', 'record'],
    ['/shares/accounts/pay', 'form'],
    ['/shares/accounts/1/transfer', 'form'],
    ['/shares/requests', 'list'],
    ['/shares/requests/reversals', 'list'],
    ['/shares/requests/transfers/1', 'record'],
    ['/shares/behind', 'list'],
    ['/deposits/accounts/member-deposits', 'list'],
    ['/deposits/accounts/savings/1', 'record'],
    ['/deposits/accounts/savings/1/statement', 'record'],
    ['/deposits/accounts/savings/1/withdraw', 'form'],
    ['/deposits/accounts/savings/1/move', 'form'],
    ['/deposits/accounts/savings/1/pay-owed', 'form'],
    ['/deposits/products/member-deposits', 'list'],
    ['/deposits/products/savings/1', 'record'],
    ['/deposits/withdrawals/notices', 'list'],
    ['/deposits/withdrawals/1', 'record'],
    ['/deposits/approvals', 'list'],
    ['/deposits/behind', 'list'],
    ['/deposits/interest/leaving-rates', 'list'],
    ['/deposits/interest/1', 'record'],
    ['/deposits/interest/1/members', 'record'],
    ['/deposits/interest/1/minute', 'form'],
    ['/deposits/interest/leaving-rates/new', 'form'],
    ['/deposits/products/savings/1/daily-interest', 'record'],
    ['/deposits/unclaimed', 'list'],
    ['/deposits/unclaimed/1', 'record'],
    ['/deposits/unclaimed/1/minute', 'form'],
    ['/deposits/refunds', 'list'],
    ['/deposits/refunds/offsets', 'list'],
    ['/deposits/refunds/offsets/savings/1', 'record'],
    ['/deposits/requests/savings/1', 'record'],
    ['/deposits/accounts/savings/1/holds', 'record'],
    ['/deposits/accounts/savings/1/terms', 'record'],
    ['/deposits/accounts/savings/1/instructions', 'record'],
    ['/deposits/accounts/savings/1/instructions/new', 'form'],
    ['/deposits/accounts/savings/1/place', 'form'],
    ['/deposits/accounts/savings/1/term-end', 'form'],
    ['/deposits/accounts/savings/1/end-early', 'form'],
    ['/deposits/products/savings/1/rules/new', 'form'],
    ['/loans/products', 'list'],
    ['/loans/products/new', 'form'],
    ['/loans/products/1', 'record'],
    ['/loans/products/1/rules/new', 'form'],
    ['/payments/tills', 'list'],
    ['/payments/cash-transfers', 'list'],
    ['/payments/cash-transfers/1', 'record'],
    ['/payments/cash-transfers/new', 'form'],
    ['/payments/tills/1/days/2', 'record'],
    ['/payments/till', 'record'],
    ['/payments/till/count', 'form'],
    ['/payments/tills/1', 'record'],
    ['/payments/tills/1/edit', 'form'],
    ['/payments/tills/new', 'form'],
    ['/payments/bank-movements', 'list'],
    ['/payments/bank-movements/1', 'record'],
    ['/payments/bank-movements/new', 'form'],
    ['/payments/unidentified', 'list'],
    ['/payments/unidentified/1', 'record'],
    ['/payments/check-off', 'list'],
    ['/payments/check-off/1', 'record'],
    ['/payments/check-off/new', 'form'],
    ['/payments/statements', 'list'],
    ['/payments/statements/1', 'record'],
    ['/payments/statements/new', 'form'],
    ['/payments/differences', 'list'],
    ['/payments/differences/1', 'record'],
    ['/payments/accounts', 'list'],
    ['/payments/accounts/1', 'record'],
    ['/payments/accounts/1/edit', 'form'],
    ['/payments/file-layouts', 'list'],
    ['/payments/file-layouts/1', 'record'],
    ['/payments/file-layouts/new', 'form'],
    ['/shares/products', 'list'],
    ['/shares/products/new', 'form'],
    ['/members/applications', 'list'],
    ['/members/applications/to-verify', 'list'],
    ['/members/changes', 'list'],
    ['/members/changes/status', 'list'],
    ['/members/kyc-reviews', 'list'],
    ['/members/data-requests', 'list'],
    ['/members/applications/new', 'form'],
    ['/members/1e000000-0000-4000-8000-000000000001/edit/personal', 'form'],
    ['/members/1e000000-0000-4000-8000-000000000001', 'record'],
    ['/members/1e000000-0000-4000-8000-000000000001/identity', 'record'],
  ])('shows the shape of the signed-in page at %s: %s', (pathname, shape) => {
    usePathname.mockReturnValue(pathname);
    renderWithProviders(<AppLoading />);

    expect(screen.getByRole('status', { name: 'Loading page' })).toHaveAttribute(
      'data-skeleton',
      shape,
    );
  });

  it.each(['/', '/login', '/select-context'])('shows a spinner with no shell at %s', (pathname) => {
    usePathname.mockReturnValue(pathname);
    renderWithProviders(<AppLoading />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByRole('status', { name: 'Loading page' })).toBeNull();
  });
});
