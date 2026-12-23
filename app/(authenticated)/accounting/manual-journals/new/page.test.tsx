import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';

const auth = vi.hoisted(() => ({ codes: [] as string[] }));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () =>
    Promise.resolve({
      kind: 'resolved',
      profile: { permissions: auth.codes, permission_scopes: permissionScopes(auth.codes) },
      context: { organization: { id: 'org-1', name: 'Greenfield' }, branch: null },
    }),
}));

// The real `load()` reaches for `next/headers`; this keeps its contract without the request scope.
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

const chart = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/modules/accounting/journals/account-options', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/modules/accounting/journals/account-options')>();
  return { ...actual, getChartIndex: () => chart.read() as unknown };
});
vi.mock('@/modules/accounting/journals/journal-actions', () => ({
  createManualJournalAction: vi.fn(),
  amendManualJournalAction: vi.fn(),
  journalTransitionAction: vi.fn(),
}));

const { default: NewManualJournalPage } = await import('./page');

const CASH = '0c000000-0000-4000-8000-000000000001';

const CHART = {
  accounts: new Map([
    [
      CASH,
      {
        id: CASH,
        code: '1000',
        name: 'Cash on hand',
        accountClass: 'ASSET',
        usage: 'POSTABLE',
        status: 'ACTIVE',
        normalBalance: 'DEBIT',
        parentAccountId: null,
        description: null,
        isContraAccount: false,
        manualPostingAllowed: true,
        isControlAccount: false,
        controlSubledgerKind: null,
        currencyCode: 'KES',
        designation: null,
        balanceWatch: null,
        isMonetary: true,
        statusReason: null,
        rowVersion: 1,
      },
    ],
  ]),
  truncated: false,
};

describe('NewManualJournalPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    chart.read.mockResolvedValue(CHART);
  });

  it('shows the forbidden state without journal.create_manual, and reads no chart', async () => {
    auth.codes = ['journal.view', 'gl_account.view'];
    renderWithProviders(await NewManualJournalPage());

    expect(screen.getByRole('heading', { level: 1, name: 'New journal' })).toBeInTheDocument();
    expect(screen.getByText("You don't have permission")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(chart.read).not.toHaveBeenCalled();
  });

  it("shows R7's reason without gl_account.view, and reads no chart", async () => {
    auth.codes = ['journal.view', 'journal.create_manual'];
    renderWithProviders(await NewManualJournalPage());

    expect(
      screen.getByText('Writing journal lines needs read access to the chart of accounts.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(chart.read).not.toHaveBeenCalled();
  });

  it('offers the wizard to a holder of journal.create_manual and gl_account.view', async () => {
    auth.codes = ['journal.view', 'journal.create_manual', 'gl_account.view'];
    renderWithProviders(await NewManualJournalPage());

    expect(screen.getByRole('heading', { level: 2, name: 'Header' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument();
    expect(screen.getByText('Branch: All branches (institution level)')).toBeInTheDocument();
    expect(chart.read).toHaveBeenCalledTimes(1);
  });
});
