import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type { GlAccount } from '@/modules/accounting/chart/chart-contract';
import type { AccountBalance } from '@/modules/accounting/reports/report-contract';

const auth = vi.hoisted(() => ({
  codes: [] as string[],
  branchOnly: [] as string[],
  selectedBranch: null as { id: string; name: string } | null,
}));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () =>
    Promise.resolve({
      kind: 'resolved',
      profile: {
        permissions: auth.codes,
        permission_scopes: permissionScopes(auth.codes, auth.branchOnly, [HEAD_OFFICE_ID]),
        selected_branch: auth.selectedBranch,
      },
      context: {
        organization: { id: 'org-1', name: 'Greenfield' },
        branch: null,
      },
    }),
}));

// The real `load()` reaches for `next/headers` on a failure; this keeps its contract without it.
vi.mock('@/lib/api/load', async () => {
  const { describeProblem } = await import('@/lib/api/problem');
  return {
    load: async <T,>(promise: Promise<T>) => {
      try {
        return { ok: true as const, value: await promise };
      } catch (error) {
        return { ok: false as const, problem: describeProblem(error) };
      }
    },
  };
});

const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
const HEAD_OFFICE_ID = '0196c8a2-7d2f-7b1e-8a55-000000000001';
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
  balanceWatch: null,
  isMonetary: true,
  statusReason: 'Sent back for a clearer name.',
  rowVersion: 2,
  createdBy: null,
  submittedBy: null,
  approvedBy: null,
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

const balanceReads = vi.hoisted(() => ({
  getAccountBalance: vi.fn(),
}));
vi.mock('@/modules/accounting/reports/report-service', () => ({
  getAccountBalance: (accountId: string, branchId: string | null) =>
    balanceReads.getAccountBalance(accountId, branchId) as unknown,
}));

const { default: AccountRecordPage } = await import('./page');

const render = async () =>
  renderWithProviders(
    await AccountRecordPage({ params: Promise.resolve({ accountId: ACCOUNT_ID }) }),
  );

const BALANCE: AccountBalance = {
  accountId: ACCOUNT_ID,
  branchId: null,
  asOfDate: '07-09-2026',
  functionalCurrencyCode: 'KES',
  balanceSigned: '98765432110249758.21',
  accountCurrencyCode: 'KES',
  accountCurrencyBalanceSigned: '98765432110249758.21',
};

describe('AccountRecordPage', () => {
  beforeEach(() => {
    auth.branchOnly = [];
    auth.selectedBranch = null;
    reads.account = ACCOUNT;
    balanceReads.getAccountBalance.mockReset().mockResolvedValue(BALANCE);
  });

  it('reads the balance without branch_id for a tenant-wide report reader', async () => {
    auth.codes = ['gl_account.view', 'accounting_report.view'];
    await render();

    expect(balanceReads.getAccountBalance).toHaveBeenCalledWith(ACCOUNT_ID, null);
    expect(screen.getByRole('heading', { name: 'Balance' })).toBeInTheDocument();
    expect(screen.getByText(/98,765,432,110,249,758\.21 Dr/)).toBeInTheDocument();
  });

  it('reads it at the selected branch for a scoped reader there', async () => {
    auth.codes = ['gl_account.view', 'accounting_report.view'];
    auth.branchOnly = ['accounting_report.view'];
    auth.selectedBranch = { id: HEAD_OFFICE_ID, name: 'Head Office' };
    balanceReads.getAccountBalance.mockResolvedValue({ ...BALANCE, branchId: HEAD_OFFICE_ID });
    await render();

    expect(balanceReads.getAccountBalance).toHaveBeenCalledWith(ACCOUNT_ID, HEAD_OFFICE_ID);
    expect(screen.getByText('Head Office')).toBeInTheDocument();
  });

  it('no card at All branches for a scoped reader', async () => {
    auth.codes = ['gl_account.view', 'accounting_report.view'];
    auth.branchOnly = ['accounting_report.view'];
    await render();

    expect(balanceReads.getAccountBalance).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Balance' })).toBeNull();
  });

  it('no card for a HEADER account', async () => {
    auth.codes = ['gl_account.view', 'accounting_report.view'];
    reads.account = { ...ACCOUNT, usage: 'HEADER' };
    await render();

    expect(balanceReads.getAccountBalance).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Balance' })).toBeNull();
  });

  it('no card without the report view', async () => {
    auth.codes = ['gl_account.view'];
    await render();

    expect(balanceReads.getAccountBalance).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Balance' })).toBeNull();
  });

  it('the record renders when the balance read fails', async () => {
    auth.codes = ['gl_account.view', 'accounting_report.view'];
    balanceReads.getAccountBalance.mockRejectedValue(
      new BackendApiError(409, { code: 'accounting.business_date_unavailable' }),
    );
    await render();

    expect(screen.getByRole('heading', { level: 1, name: 'Cash on hand' })).toBeInTheDocument();
    expect(
      screen.getByText("The balance can't be read until the organisation's business date is set."),
    ).toBeInTheDocument();
  });

  it('renders the record with its hierarchy, status reason and open actions', async () => {
    auth.codes = ['gl_account.view', 'gl_account.approve', 'gl_account.update'];
    reads.account = ACCOUNT;
    await render();

    expect(screen.getByRole('heading', { level: 1, name: 'Cash on hand' })).toBeInTheDocument();
    expect(screen.getByText('Sent back for a clearer name.')).toBeInTheDocument();
    const hierarchy = screen.getByRole('navigation', { name: 'Account hierarchy' });
    expect(within(hierarchy).getByRole('link', { name: '1000 Assets' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeEnabled();
    // Edit is held, but this account is not a draft: left out.
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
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
