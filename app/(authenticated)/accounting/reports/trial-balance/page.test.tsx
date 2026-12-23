import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import type { BackendProfile } from '@/auth/context.types';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import { trialBalanceSchema } from '@/modules/accounting/reports/report-contract';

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

const getFiscalPeriod = vi.fn();
vi.mock('@/modules/accounting/fiscal/fiscal-service', () => ({
  getFiscalPeriod: (id: string) => getFiscalPeriod(id) as unknown,
}));

const reportReads = vi.hoisted(() => ({
  getTrialBalance: vi.fn(),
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

const { router, search } = vi.hoisted(() => {
  const push = vi.fn();
  return { router: { push, replace: vi.fn(), refresh: vi.fn() }, search: { value: '' } };
});
vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return {
    ...actual,
    redirect: (url: string) => {
      throw new Error(`REDIRECT:${url}`);
    },
    usePathname: () => '/accounting/reports/trial-balance',
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(search.value),
  };
});

const { default: TrialBalancePage } = await import('./page');

const HEAD_OFFICE = '0196c8a2-7d2f-7b1e-8a55-000000000001';
const WESTLANDS = '0196c8a2-7d2f-7b1e-8a55-000000000002';
const PERIOD_ID = '0196c8a2-7d2f-7b1e-8a55-0000000000aa';
const UNKNOWN_BRANCH = '0196c8a2-7d2f-7b1e-8a55-0000000000ff';

const NOTE_SCOPED =
  "You can see your branches' figures only. Institution-level postings and other branches aren't included.";
const NOTE_INSTITUTION =
  "Figures for Head Office only. Institution-level postings aren't included.";
const NOTE_DROPPED = "That branch isn't in your branch list, so every branch is shown.";
const NOTE_INVERTED = 'The end date is before the start date. Change the dates to see the report.';
const NOTE_TOO_WIDE = 'A report covers at most 366 days. Narrow the dates.';
const NOTE_PERIOD_TOO_WIDE =
  "This fiscal period is longer than 366 days, so it can't be reported as one window. Use dates instead.";
const NOTE_UNBALANCED =
  "The ledger doesn't balance for this scope, so the report isn't shown. It needs investigating before the figures can be trusted.";

function trialBalance(overrides: Record<string, unknown> = {}) {
  return trialBalanceSchema.parse({
    functional_currency_code: 'KES',
    branch_id: null,
    fiscal_period_id: null,
    from_date: '01-01-2026',
    to_date: '07-09-2026',
    lines: [
      {
        account_id: '0196c8a2-7d2f-7b1e-8a55-0000000000a1',
        account_code: '1000-1.2',
        account_name: 'Savings account',
        account_class: 'ASSET',
        opening_signed: '0',
        debit_movement: '129500.000000',
        credit_movement: '0',
        closing_signed: '129500.000000',
        closing_debit: '129500.000000',
        closing_credit: '0',
        account_currency_code: 'KES',
        account_currency_opening_signed: '0',
        account_currency_debit_movement: '129500.000000',
        account_currency_credit_movement: '0',
        account_currency_closing_signed: '129500.000000',
      },
    ],
    total_debit: '129500.000000',
    total_credit: '129500.000000',
    balanced: true,
    ...overrides,
  });
}

function resolved(
  codes: string[],
  options: { branchOnly?: string[]; profile?: Partial<BackendProfile> } = {},
) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      user_id: 'me-1',
      permissions: codes,
      permission_scopes: permissionScopes(codes, options.branchOnly ?? [], [
        HEAD_OFFICE,
        WESTLANDS,
      ]),
      selected_branch: null,
      branches: [],
      ...options.profile,
    } as BackendProfile,
    context: { organization: { id: 'org-1', name: 'Greenfield' }, branch: null },
  });
}

async function show(query = '') {
  search.value = query;
  const searchParams = Object.fromEntries(new URLSearchParams(query));
  renderWithProviders(await TrialBalancePage({ searchParams: Promise.resolve(searchParams) }));
}

async function redirectTo(query: string): Promise<string> {
  search.value = query;
  const searchParams = Object.fromEntries(new URLSearchParams(query));
  try {
    await TrialBalancePage({ searchParams: Promise.resolve(searchParams) });
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return 'no redirect';
}

const TENANT = ['accounting_report.view'];
const PERIOD_VIEWER = ['accounting_report.view', 'fiscal_period.view'];

describe('trial balance page', () => {
  beforeEach(() => {
    getCurrentContextProfile.mockReset();
    getBusinessDate.mockReset();
    postedBranchOptions.mockReset();
    getFiscalPeriod.mockReset();
    reportReads.getTrialBalance.mockReset();
    getBusinessDate.mockResolvedValue({ date: '07-09-2026', status: 'OPEN' });
    reportReads.getTrialBalance.mockResolvedValue(trialBalance());
    postedBranchOptions.mockImplementation(
      (scope: { tenantWide: boolean; branchIds: readonly string[] }) =>
        Promise.resolve(
          [
            { value: HEAD_OFFICE, label: 'Head Office' },
            { value: WESTLANDS, label: 'Westlands' },
          ].filter((option) => scope.tenantWide || scope.branchIds.includes(option.value)),
        ),
    );
  });

  it('shows the forbidden state, and reads nothing, without the report view', async () => {
    resolved(['gl_account.view']);
    await show('from=2026-01-01&to=2026-09-07');

    expect(screen.getByText('Reports need the report view permission.')).toBeInTheDocument();
    expect(reportReads.getTrialBalance).not.toHaveBeenCalled();
  });

  it('redirects a bare URL to from=2026-01-01&to=2026-09-07', async () => {
    resolved(TENANT);

    expect(await redirectTo('')).toBe(
      'REDIRECT:/accounting/reports/trial-balance?from=2026-01-01&to=2026-09-07',
    );
    expect(reportReads.getTrialBalance).not.toHaveBeenCalled();
  });

  it('fiscal_period_id with dates redirects to the period alone', async () => {
    resolved(TENANT);

    expect(await redirectTo(`fiscal_period_id=${PERIOD_ID}&from=2026-08-01&to=2026-08-31`)).toBe(
      `REDIRECT:/accounting/reports/trial-balance?fiscal_period_id=${PERIOD_ID}`,
    );
  });

  it('period mode shows the chip with the period name, no date fields, and Use dates instead', async () => {
    resolved(PERIOD_VIEWER);
    getFiscalPeriod.mockResolvedValue({ name: 'August 2026' });
    reportReads.getTrialBalance.mockResolvedValue(
      trialBalance({
        fiscal_period_id: PERIOD_ID,
        from_date: '01-08-2026',
        to_date: '31-08-2026',
      }),
    );
    await show(`fiscal_period_id=${PERIOD_ID}`);

    expect(reportReads.getTrialBalance).toHaveBeenCalledWith(
      { fiscalPeriodId: PERIOD_ID },
      null,
      false,
    );
    expect(screen.getByText('Fiscal period: August 2026')).toBeInTheDocument();
    expect(screen.queryByLabelText('From')).toBeNull();
    expect(screen.queryByLabelText('To')).toBeNull();
    expect(screen.getByRole('link', { name: 'Use dates instead' })).toHaveAttribute(
      'href',
      '/accounting/reports/trial-balance?from=2026-08-01&to=2026-08-31',
    );
  });

  it('leaves the closing journals out from the URL, says so, and keeps it on Use dates instead', async () => {
    resolved(TENANT);
    reportReads.getTrialBalance.mockResolvedValue(
      trialBalance({ fiscal_period_id: PERIOD_ID, from_date: '01-12-2026', to_date: '31-12-2026' }),
    );
    await show(`fiscal_period_id=${PERIOD_ID}&exclude_closing_journals=true`);

    expect(reportReads.getTrialBalance).toHaveBeenCalledWith(
      { fiscalPeriodId: PERIOD_ID },
      null,
      true,
    );
    expect(screen.getByText(/closing journals dated in this window are left out/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Use dates instead' })).toHaveAttribute(
      'href',
      '/accounting/reports/trial-balance?from=2026-12-01&to=2026-12-31&exclude_closing_journals=true',
    );
  });

  it('offers the export only to a holder of the export code, for the report on the page', async () => {
    resolved(TENANT);
    await show(`fiscal_period_id=${PERIOD_ID}`);
    expect(screen.queryByRole('button', { name: 'Export CSV' })).toBeNull();
  });

  it('shows Export CSV to a tenant-wide holder', async () => {
    resolved(['accounting_report.view', 'accounting_report.export']);
    await show(`fiscal_period_id=${PERIOD_ID}&exclude_closing_journals=true`);
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeEnabled();
    expect(screen.getByText('The file includes the closing journals.')).toBeInTheDocument();
  });

  it('drops any other value of the closing journals filter from the URL', async () => {
    resolved(TENANT);
    expect(await redirectTo(`fiscal_period_id=${PERIOD_ID}&exclude_closing_journals=yes`)).toBe(
      `REDIRECT:/accounting/reports/trial-balance?fiscal_period_id=${PERIOD_ID}`,
    );
  });

  it('period name falls back without fiscal_period.view', async () => {
    resolved(TENANT);
    reportReads.getTrialBalance.mockResolvedValue(
      trialBalance({ fiscal_period_id: PERIOD_ID, from_date: '01-08-2026', to_date: '31-08-2026' }),
    );
    await show(`fiscal_period_id=${PERIOD_ID}`);

    expect(getFiscalPeriod).not.toHaveBeenCalled();
    expect(screen.getByText('Fiscal period: the chosen period')).toBeInTheDocument();
  });

  it('an inverted window sends no request and says so', async () => {
    resolved(TENANT);
    await show('from=2026-09-07&to=2026-08-01');

    expect(screen.getByText(NOTE_INVERTED)).toBeInTheDocument();
    expect(reportReads.getTrialBalance).not.toHaveBeenCalled();
  });

  it('a 367-day window sends no request and says so', async () => {
    resolved(TENANT);
    await show('from=2025-01-01&to=2026-01-02');

    expect(screen.getByText(NOTE_TOO_WIDE)).toBeInTheDocument();
    expect(reportReads.getTrialBalance).not.toHaveBeenCalled();
  });

  it('422 report_range_too_wide in period mode shows the period sentence', async () => {
    resolved(PERIOD_VIEWER);
    getFiscalPeriod.mockResolvedValue({
      name: 'Long period',
      startDate: '01-01-2026',
      endDate: '31-12-2026',
    });
    reportReads.getTrialBalance.mockRejectedValue(
      new BackendApiError(422, { code: 'accounting.report_range_too_wide' }),
    );
    await show(`fiscal_period_id=${PERIOD_ID}`);

    expect(screen.getByText(NOTE_PERIOD_TOO_WIDE)).toBeInTheDocument();
  });

  it('a period too wide for one window links Use dates instead with the period dates', async () => {
    resolved(PERIOD_VIEWER);
    getFiscalPeriod.mockResolvedValue({
      name: 'Long period',
      startDate: '01-01-2026',
      endDate: '31-12-2026',
    });
    reportReads.getTrialBalance.mockRejectedValue(
      new BackendApiError(422, { code: 'accounting.report_range_too_wide' }),
    );
    await show(`fiscal_period_id=${PERIOD_ID}`);

    expect(screen.getByRole('link', { name: 'Use dates instead' })).toHaveAttribute(
      'href',
      '/accounting/reports/trial-balance?from=2026-01-01&to=2026-12-31',
    );
  });

  it('409 trial_balance_unbalanced shows the warning with the toolbar', async () => {
    resolved(TENANT);
    reportReads.getTrialBalance.mockRejectedValue(
      new BackendApiError(409, { code: 'accounting.trial_balance_unbalanced' }),
    );
    await show('from=2026-01-01&to=2026-09-07');

    expect(screen.getByText(NOTE_UNBALANCED)).toBeInTheDocument();
    expect(screen.getByLabelText('From')).toBeInTheDocument();
  });

  it('a scoped reader is redirected to its branch, and sees the scoped note with no All branches option', async () => {
    resolved(TENANT, {
      branchOnly: TENANT,
      profile: {
        selected_branch: { id: WESTLANDS, name: 'Westlands' } as BackendProfile['selected_branch'],
      },
    });

    expect(await redirectTo('from=2026-01-01&to=2026-09-07')).toBe(
      `REDIRECT:/accounting/reports/trial-balance?from=2026-01-01&to=2026-09-07&branch_id=${WESTLANDS}`,
    );

    await show(`from=2026-01-01&to=2026-09-07&branch_id=${WESTLANDS}`);
    expect(screen.getByText(NOTE_SCOPED)).toBeInTheDocument();
    await userEvent.setup().click(await screen.findByRole('combobox', { name: 'Branch' }));
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Head Office',
      'Westlands',
    ]);
  });

  it('a tenant-wide reader filtering Head Office sees the institution-level note', async () => {
    resolved(TENANT);
    await show(`from=2026-01-01&to=2026-09-07&branch_id=${HEAD_OFFICE}`);

    expect(screen.getByText(NOTE_INSTITUTION)).toBeInTheDocument();
    expect(reportReads.getTrialBalance).toHaveBeenCalledWith(
      { from: '2026-01-01', to: '2026-09-07' },
      HEAD_OFFICE,
      false,
    );
  });

  it("drops a tenant-wide reader's unknown branch_id with its note", async () => {
    resolved(TENANT);
    await show(`from=2026-01-01&to=2026-09-07&branch_id=${UNKNOWN_BRANCH}`);

    expect(screen.getByText(NOTE_DROPPED)).toBeInTheDocument();
    expect(reportReads.getTrialBalance).toHaveBeenCalledWith(expect.anything(), null, false);
  });

  it('renders the trial balance table for the window', async () => {
    resolved(TENANT);
    await show('from=2026-01-01&to=2026-09-07');

    expect(screen.getByRole('heading', { level: 1, name: 'Trial balance' })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Trial balance' });
    expect(within(table).getByRole('link', { name: '1000-1.2' })).toHaveAttribute(
      'href',
      expect.stringContaining('/accounting/reports/ledger/'),
    );
  });

  it('403 renders the forbidden sentence', async () => {
    resolved(TENANT);
    reportReads.getTrialBalance.mockRejectedValue(new BackendApiError(403, { code: 'forbidden' }));
    await show('from=2026-01-01&to=2026-09-07');

    expect(screen.getByText("You can't read reports for this branch.")).toBeInTheDocument();
  });
});
