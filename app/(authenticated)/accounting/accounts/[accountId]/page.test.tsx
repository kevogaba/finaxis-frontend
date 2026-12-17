import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type { GlAccount } from '@/modules/accounting/chart/chart-contract';

const auth = vi.hoisted(() => ({ codes: [] as string[] }));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () =>
    Promise.resolve({
      kind: 'resolved',
      profile: { permissions: auth.codes, permission_scopes: permissionScopes(auth.codes) },
      context: {
        organization: { id: 'org-1', name: 'Greenfield' },
        branch: null,
      },
    }),
}));

const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
const PARENT_ID = '33333333-3333-4333-8333-333333333333';
const ACCOUNT: GlAccount = {
  id: ACCOUNT_ID,
  code: '1000.CASH',
  name: 'Cash on hand',
  accountClass: 'ASSET',
  usage: 'POSTABLE',
  status: 'PENDING_APPROVAL',
  normalBalance: 'DEBIT',
  parentAccountId: PARENT_ID,
  description: null,
  isContraAccount: false,
  manualPostingAllowed: true,
  isControlAccount: false,
  controlSubledgerKind: null,
  currencyCode: 'KES',
  designation: null,
  isMonetary: true,
  statusReason: 'Sent back for a clearer name.',
  rowVersion: 2,
};
const PARENT: GlAccount = {
  ...ACCOUNT,
  id: PARENT_ID,
  code: '1000',
  name: 'Assets',
  usage: 'HEADER',
  parentAccountId: null,
};

const reads = vi.hoisted(() => ({
  account: null as GlAccount | null,
}));
vi.mock('@/modules/accounting/chart/chart-service', () => ({
  getGlAccount: () => Promise.resolve(reads.account),
  getAncestry: () => Promise.resolve([PARENT]),
}));
vi.mock('@/modules/accounting/chart/chart-actions', () => ({
  transitionAccountAction: vi.fn(),
}));

const { default: AccountRecordPage } = await import('./page');

const render = async () =>
  renderWithProviders(
    await AccountRecordPage({ params: Promise.resolve({ accountId: ACCOUNT_ID }) }),
  );

describe('AccountRecordPage', () => {
  it('renders the record with its hierarchy, status reason and enabled actions', async () => {
    auth.codes = ['gl_account.view', 'gl_account.approve', 'gl_account.update'];
    reads.account = ACCOUNT;
    await render();

    expect(screen.getByRole('heading', { level: 1, name: 'Cash on hand' })).toBeInTheDocument();
    expect(screen.getByText('Sent back for a clearer name.')).toBeInTheDocument();
    const hierarchy = screen.getByRole('navigation', { name: 'Account hierarchy' });
    expect(within(hierarchy).getByRole('link', { name: '1000 Assets' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeEnabled();
    // Edit is held, but this account is not a draft: shown disabled with its reason.
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled();
  });

  it('links Add child account to the create form, with this account as the parent', async () => {
    auth.codes = ['gl_account.view', 'gl_account.create'];
    reads.account = { ...ACCOUNT, status: 'ACTIVE' };
    await render();

    expect(screen.getByRole('link', { name: 'Add child account' })).toHaveAttribute(
      'href',
      `/accounting/accounts/new?parent=${ACCOUNT_ID}`,
    );
  });

  it('offers no Add child account link to a holder who cannot create', async () => {
    auth.codes = ['gl_account.view'];
    reads.account = { ...ACCOUNT, status: 'ACTIVE' };
    await render();
    expect(screen.queryByRole('link', { name: 'Add child account' })).toBeNull();
  });

  it('offers no Add child account link for an account that is not active', async () => {
    auth.codes = ['gl_account.view', 'gl_account.create'];
    reads.account = ACCOUNT;
    await render();
    expect(screen.queryByRole('link', { name: 'Add child account' })).toBeNull();
  });

  it('shows the forbidden state when the holder cannot view the chart', async () => {
    auth.codes = [];
    reads.account = ACCOUNT;
    await render();

    expect(screen.getByText("You don't have permission")).toBeInTheDocument();
    expect(screen.queryByText('Cash on hand')).toBeNull();
  });
});
