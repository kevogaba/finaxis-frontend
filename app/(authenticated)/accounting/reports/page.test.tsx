import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import type { BackendProfile } from '@/auth/context.types';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';

const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));

vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('Africa/Nairobi'),
  getBranchIndex: () => Promise.resolve(new Map()),
}));

const getBusinessDate = vi.fn();
vi.mock('@/modules/administration/business-date/business-date-service', () => ({
  getBusinessDate: () => getBusinessDate() as unknown,
}));

const postedBranchOptions = vi.fn();
vi.mock('@/modules/accounting/posted-journals/posted-service', () => ({
  postedBranchOptions: (scope: unknown, profile: unknown) =>
    postedBranchOptions(scope, profile) as unknown,
}));

// The hub makes no report read: any call to a report service is a failure of this page.
const reportReads = vi.hoisted(() => ({
  getTrialBalance: vi.fn(),
  getAccountRollup: vi.fn(),
  getIncomeStatement: vi.fn(),
  getBalanceSheet: vi.fn(),
  getCashFlow: vi.fn(),
  getChangesInEquity: vi.fn(),
  getAccountLedger: vi.fn(),
  getAccountBalance: vi.fn(),
}));
vi.mock('@/modules/accounting/reports/report-service', () => reportReads);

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

const { default: ReportsHubPage } = await import('./page');

const HEAD_OFFICE = '0196c8a2-7d2f-7b1e-8a55-000000000001';
const SCOPED_NOTE =
  "You can see your branches' figures only. Institution-level postings and other branches aren't included.";

function resolved(codes: string[], branchOnly: string[] = []) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      user_id: 'me-1',
      permissions: codes,
      permission_scopes: permissionScopes(codes, branchOnly, [HEAD_OFFICE]),
      selected_branch: null,
      branches: [],
    } as unknown as BackendProfile,
  });
}

async function renderHub() {
  return renderWithProviders(await ReportsHubPage());
}

describe('Reports hub page', () => {
  beforeEach(() => {
    getCurrentContextProfile.mockReset();
    getBusinessDate.mockReset().mockResolvedValue({ date: '07-09-2026' });
    postedBranchOptions.mockReset().mockResolvedValue([]);
    for (const read of Object.values(reportReads)) read.mockReset();
  });

  it('one h1 Reports and a link to each report', async () => {
    resolved(['accounting_report.view']);
    await renderHub();

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Reports' })).toBeInTheDocument();
    for (const name of [
      'Open trial balance',
      'Open balance sheet',
      'Open income statement',
      'Open cash flow statement',
      'Open changes in equity',
      'Open account roll-up',
    ]) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
  });

  it('the chart link only with gl_account.view tenant-wide', async () => {
    resolved(['accounting_report.view']);
    const first = await renderHub();
    expect(screen.queryByRole('link', { name: 'Chart of accounts' })).not.toBeInTheDocument();
    first.unmount();

    resolved(['accounting_report.view', 'gl_account.view']);
    await renderHub();
    expect(screen.getByRole('link', { name: 'Chart of accounts' })).toHaveAttribute(
      'href',
      '/accounting/accounts',
    );
  });

  it('shows the scoped note to a branch-only reader', async () => {
    resolved(['accounting_report.view'], ['accounting_report.view']);
    await renderHub();
    expect(screen.getByRole('note')).toHaveTextContent(SCOPED_NOTE);
  });

  it('forbidden without the view', async () => {
    resolved(['journal.view']);
    await renderHub();

    expect(screen.getByRole('heading', { level: 1, name: 'Reports' })).toBeInTheDocument();
    expect(screen.getByText('Reports need the report view permission.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open trial balance' })).not.toBeInTheDocument();
  });

  it('makes no report read', async () => {
    resolved(['accounting_report.view']);
    await renderHub();

    for (const read of Object.values(reportReads)) expect(read).not.toHaveBeenCalled();
  });
});
