import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type { GlAccount } from '@/modules/accounting/chart/chart-contract';

const auth = vi.hoisted(() => ({ codes: [] as string[] }));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () =>
    Promise.resolve({
      kind: 'resolved',
      profile: {
        user_id: 'me-1',
        permissions: auth.codes,
        permission_scopes: permissionScopes(auth.codes),
      },
      context: { organization: { id: 'org-1', name: 'Greenfield' }, branch: null },
    }),
}));

const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
const ACCOUNT: GlAccount = {
  id: ACCOUNT_ID,
  code: '1000.CASH',
  name: 'Cash on hand',
  accountClass: 'ASSET',
  usage: 'POSTABLE',
  status: 'DRAFT',
  normalBalance: 'DEBIT',
  parentAccountId: null,
  description: null,
  isContraAccount: false,
  manualPostingAllowed: false,
  isControlAccount: false,
  controlSubledgerKind: null,
  currencyCode: 'KES',
  designation: null,
  balanceWatch: null,
  isMonetary: true,
  statusReason: null,
  rowVersion: 1,
  createdBy: { id: 'me-1', displayName: 'Amina Otieno' },
  submittedBy: null,
  approvedBy: null,
};

const reads = vi.hoisted(() => ({ account: null as GlAccount | null }));
vi.mock('@/modules/accounting/chart/chart-service', () => ({
  getGlAccount: () => Promise.resolve(reads.account),
}));
vi.mock('@/modules/accounting/chart/chart-actions', () => ({
  createAccountAction: vi.fn(),
  updateAccountAction: vi.fn(),
}));

const { default: EditAccountPage } = await import('./page');

const render = async () =>
  renderWithProviders(
    await EditAccountPage({ params: Promise.resolve({ accountId: ACCOUNT_ID }) }),
  );

describe('EditAccountPage', () => {
  it('offers the form for a draft the holder may update', async () => {
    auth.codes = ['gl_account.view', 'gl_account.update'];
    reads.account = ACCOUNT;
    await render();

    expect(screen.getByRole('heading', { level: 1, name: 'Edit account' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Name/ })).toHaveValue('Cash on hand');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
  });

  it("refuses someone else's draft, naming who may edit it", async () => {
    auth.codes = ['gl_account.view', 'gl_account.update'];
    reads.account = { ...ACCOUNT, createdBy: { id: 'someone-1', displayName: 'Brian Mwangi' } };
    await render();

    expect(
      screen.getByText('Only the person who created this draft can edit and submit it.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });

  it('refuses an account that is neither a draft nor active, with the reason', async () => {
    auth.codes = ['gl_account.view', 'gl_account.update'];
    reads.account = { ...ACCOUNT, status: 'PENDING_APPROVAL' };
    await render();

    expect(screen.getByText("This account can't be edited")).toBeInTheDocument();
    expect(
      screen.getByText('Only a draft or an active account can be edited.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });
});
