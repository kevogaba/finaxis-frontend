import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import type { BackendProfile } from '@/auth/context.types';
import { incomeStatementSchema } from '@/modules/accounting/reports/report-contract';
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

const getIncomeStatement = vi.fn();
vi.mock('@/modules/accounting/reports/report-service', () => ({
  getIncomeStatement: (scope: unknown, branchId: unknown, comparative: unknown) =>
    getIncomeStatement(scope, branchId, comparative) as unknown,
}));

const getFiscalPeriod = vi.fn();
vi.mock('@/modules/accounting/fiscal/fiscal-service', () => ({
  getFiscalPeriod: (periodId: unknown) => getFiscalPeriod(periodId) as unknown,
}));

const readFunctionalCurrency = vi.fn();
vi.mock('@/modules/accounting/journals/account-options', () => ({
  readFunctionalCurrency: (holder: unknown, index: unknown) =>
    readFunctionalCurrency(holder, index) as unknown,
}));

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

const { search } = vi.hoisted(() => ({ search: { value: '' } }));
vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return {
    ...actual,
    redirect: (url: string) => {
      throw new Error(`REDIRECT:${url}`);
    },
    usePathname: () => '/accounting/reports/income-statement',
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
    useSearchParams: () => new URLSearchParams(search.value),
  };
});

const { default: IncomeStatementPage } = await import('./page');

const HEAD_OFFICE = '0196c8a2-7d2f-7b1e-8a55-000000000001';
const PERIOD = '0196c8a2-7d2f-7b1e-8a55-000000000777';
const INTEREST_ID = '0196c8a2-7d2f-7b1e-8a55-000000000401';
const WINDOW_INVERTED =
  'The end date is before the start date. Change the dates to see the report.';
const WINDOW_TOO_WIDE = 'A report covers at most 366 days. Narrow the dates.';

function statement(overrides: Record<string, unknown> = {}) {
  return incomeStatementSchema.parse({
    branch_id: null,
    fiscal_period_id: null,
    from_date: '01-01-2026',
    to_date: '07-09-2026',
    income: {
      section: 'INCOME',
      total: '134215.000000',
      lines: [
        {
          account_id: INTEREST_ID,
          account_code: '4000-1.2',
          account_name: 'Loan interest income',
          account_class: 'INCOME',
          parent_account_id: null,
          depth: 3,
          signed_amount: '-134215.000000',
          amount: '134215.000000',
        },
      ],
    },
    expenses: { section: 'EXPENSES', total: '0', lines: [] },
    net_income: '134215.000000',
    comparative: null,
    ...overrides,
  });
}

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
    context: { organization: { id: 'org-1', name: 'Greenfield' }, branch: null },
  });
}

async function redirectTo(query: string): Promise<string> {
  search.value = query;
  const searchParams = Object.fromEntries(new URLSearchParams(query));
  try {
    await IncomeStatementPage({ searchParams: Promise.resolve(searchParams) });
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return 'no redirect';
}

async function show(query: string) {
  search.value = query;
  const searchParams = Object.fromEntries(new URLSearchParams(query));
  renderWithProviders(await IncomeStatementPage({ searchParams: Promise.resolve(searchParams) }));
}

describe('income statement page', () => {
  beforeEach(() => {
    getCurrentContextProfile.mockReset();
    getBusinessDate.mockReset().mockResolvedValue({ date: '07-09-2026' });
    postedBranchOptions.mockReset().mockResolvedValue([]);
    getIncomeStatement.mockReset().mockResolvedValue(statement());
    getFiscalPeriod.mockReset().mockResolvedValue({ name: 'August 2026' });
    readFunctionalCurrency.mockReset().mockResolvedValue('KES');
    resolved(['accounting_report.view']);
  });

  it('period mode sends fiscal_period_id only and shows the chip', async () => {
    resolved(['accounting_report.view', 'fiscal_period.view']);
    getIncomeStatement.mockReset().mockResolvedValue(
      statement({
        fiscal_period_id: PERIOD,
        from_date: '01-08-2026',
        to_date: '31-08-2026',
      }),
    );
    await show(`fiscal_period_id=${PERIOD}`);

    expect(getIncomeStatement).toHaveBeenCalledWith({ fiscalPeriodId: PERIOD }, null, false);
    expect(screen.getByText('Fiscal period: August 2026')).toBeInTheDocument();
    expect(screen.queryByLabelText('From')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Use dates instead' })).toHaveAttribute(
      'href',
      '/accounting/reports/income-statement?from=2026-08-01&to=2026-08-31',
    );
  });

  it('a period too wide for one window links Use dates instead with the period dates', async () => {
    resolved(['accounting_report.view', 'fiscal_period.view']);
    getFiscalPeriod.mockResolvedValue({
      name: 'Long period',
      startDate: '01-01-2026',
      endDate: '31-12-2026',
    });
    getIncomeStatement
      .mockReset()
      .mockRejectedValue(new BackendApiError(422, { code: 'accounting.report_range_too_wide' }));
    await show(`fiscal_period_id=${PERIOD}`);

    expect(screen.getByRole('link', { name: 'Use dates instead' })).toHaveAttribute(
      'href',
      '/accounting/reports/income-statement?from=2026-01-01&to=2026-12-31',
    );
  });

  it('comparative=true asks for the year earlier in both modes and survives Use dates instead', async () => {
    getIncomeStatement
      .mockReset()
      .mockResolvedValue(
        statement({ fiscal_period_id: PERIOD, from_date: '01-08-2026', to_date: '31-08-2026' }),
      );
    await show(`fiscal_period_id=${PERIOD}&comparative=true`);

    expect(getIncomeStatement).toHaveBeenCalledWith({ fiscalPeriodId: PERIOD }, null, true);
    expect(screen.getByLabelText('Compare with')).toHaveTextContent('A year earlier');
    expect(screen.getByRole('link', { name: 'Use dates instead' })).toHaveAttribute(
      'href',
      '/accounting/reports/income-statement?from=2026-08-01&to=2026-08-31&comparative=true',
    );

    expect(await redirectTo('from=2026-01-01&to=2026-09-07&comparative=1')).toBe(
      'REDIRECT:/accounting/reports/income-statement?from=2026-01-01&to=2026-09-07',
    );
  });

  it('period mode falls back to the chosen period without fiscal_period.view', async () => {
    getIncomeStatement
      .mockReset()
      .mockResolvedValue(
        statement({ fiscal_period_id: PERIOD, from_date: '01-08-2026', to_date: '31-08-2026' }),
      );
    await show(`fiscal_period_id=${PERIOD}`);

    expect(getFiscalPeriod).not.toHaveBeenCalled();
    expect(screen.getByText('Fiscal period: the chosen period')).toBeInTheDocument();
  });

  it('a fiscal period with dates redirects to the period alone', async () => {
    expect(await redirectTo(`fiscal_period_id=${PERIOD}&from=2026-01-01&to=2026-09-07`)).toBe(
      `REDIRECT:/accounting/reports/income-statement?fiscal_period_id=${PERIOD}`,
    );
  });

  it('window problems send nothing', async () => {
    await show('from=2026-09-07&to=2026-01-01');
    expect(screen.getByText(WINDOW_INVERTED)).toBeInTheDocument();
    expect(getIncomeStatement).not.toHaveBeenCalled();

    await show('from=2025-01-01&to=2026-01-02');
    expect(screen.getByText(WINDOW_TOO_WIDE)).toBeInTheDocument();
    expect(getIncomeStatement).not.toHaveBeenCalled();
  });

  it('ledger links carry the statement from and to', async () => {
    await show('from=2026-01-01&to=2026-09-07');

    expect(getIncomeStatement).toHaveBeenCalledWith(
      { from: '2026-01-01', to: '2026-09-07' },
      null,
      false,
    );
    const table = screen.getByRole('table', { name: 'Income' });
    expect(within(table).getByRole('link', { name: '4000-1.2' })).toHaveAttribute(
      'href',
      `/accounting/reports/ledger/${INTEREST_ID}?from=2026-01-01&to=2026-09-07`,
    );
  });

  it('a read refused as forbidden shows the branch sentence', async () => {
    getIncomeStatement
      .mockReset()
      .mockRejectedValue(new BackendApiError(403, { code: 'forbidden' }));
    await show('from=2026-01-01&to=2026-09-07');

    expect(screen.getByText("You can't read reports for this branch.")).toBeInTheDocument();
  });
});
