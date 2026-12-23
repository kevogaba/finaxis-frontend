import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';

const { getCurrentContextProfile, getRevaluationPreview, getFiscalPeriod, getBusinessDate } =
  vi.hoisted(() => ({
    getCurrentContextProfile: vi.fn(),
    getRevaluationPreview: vi.fn(),
    getFiscalPeriod: vi.fn(),
    getBusinessDate: vi.fn(),
  }));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));
vi.mock('@/modules/accounting/fx-revaluations/revaluation-service', () => ({
  getRevaluationPreview: (id: unknown) => getRevaluationPreview(id) as unknown,
}));
vi.mock('@/modules/accounting/fx-revaluations/revaluation-actions', () => ({
  runRevaluationAction: vi.fn(),
}));
vi.mock('@/modules/accounting/fiscal/fiscal-service', () => ({
  getFiscalPeriod: (id: unknown) => getFiscalPeriod(id) as unknown,
}));
vi.mock('@/modules/administration/business-date/business-date-service', () => ({
  getBusinessDate: () => getBusinessDate() as unknown,
}));
vi.mock('@/modules/accounting/journals/account-options', () => ({
  journalLineAccountNames: () => Promise.resolve({ accounts: {} }),
}));
vi.mock('@/modules/accounting/journals/journal-service', () => ({
  resolveBranchNames: () => Promise.resolve(new Map()),
}));
vi.mock('@/lib/api/load', () => ({
  load: async (promise: Promise<unknown>) => ({ ok: true as const, value: await promise }),
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/accounting/fx-revaluations',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const { default: PeriodRevaluationPage } = await import('./page');

const PERIOD = '22222222-2222-4222-8222-222222222222';
const RUN = ['fx_revaluation.run', 'fx_revaluation.view', 'gl_account.view', 'journal.view'];

function signIn(codes: string[]) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    context: { organization: { id: 'org-1' }, branch: null },
    profile: { user_id: 'u-1', permissions: codes, permission_scopes: permissionScopes(codes) },
  });
}
const show = async () =>
  renderWithProviders(
    await PeriodRevaluationPage({ params: Promise.resolve({ periodId: PERIOD }) }),
  );

describe('PeriodRevaluationPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRevaluationPreview.mockResolvedValue({
      fiscalPeriodId: PERIOD,
      revaluationDate: '31-08-2026',
      functionalCurrencyCode: 'KES',
      applicable: true,
      missingRateCurrencies: [],
      linesConsidered: 3,
      linesAdjusted: 2,
      lines: [
        {
          accountId: 'e4000000-0000-4000-8000-000000000010',
          accountCode: '1000-3.2',
          branchId: null,
          currencyCode: 'USD',
          foreignBalance: '1000.000000',
          functionalBalance: '129500.000000',
          closingRate: '129.1000000000',
          targetFunctional: '129100.00',
          adjustmentFunctional: '-400.000000',
          journalEntryId: null,
        },
      ],
    });
  });

  it('reads nothing without the view permission', async () => {
    signIn(['journal.view']);
    await show();
    expect(getRevaluationPreview).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Run revaluation' })).toBeNull();
  });

  it('works without the period and business date reads, and leaves those checks to the platform', async () => {
    signIn(RUN);
    await show();
    expect(getFiscalPeriod).not.toHaveBeenCalled();
    expect(getBusinessDate).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Run revaluation' })).toBeEnabled();
    expect(screen.getByText(/2 of 3 balances need adjusting/)).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'No branch (institution level)' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: /^Loss KES\s400\.00$/ })).toBeInTheDocument();
  });

  it('leaves the run out until the business date reaches the last day', async () => {
    signIn([...RUN, 'fiscal_period.view', 'business_date.view']);
    getFiscalPeriod.mockResolvedValue({ name: 'August 2026', status: 'OPEN' });
    getBusinessDate.mockResolvedValue({ date: '30-08-2026' });
    const { unmount } = await show();
    const waits = 'You can run this once the business date reaches the last day of the period.';
    expect(screen.queryByRole('button', { name: 'Run revaluation' })).toBeNull();
    expect(screen.getByText(waits)).toBeInTheDocument();
    unmount();
    getBusinessDate.mockResolvedValue({ date: '31-08-2026' });
    await show();
    expect(screen.getByRole('button', { name: 'Run revaluation' })).toBeEnabled();
    expect(screen.queryByText(waits)).toBeNull();
  });

  it('leaves the run out and says so when there is nothing to adjust', async () => {
    signIn(RUN);
    getRevaluationPreview.mockResolvedValue({
      ...((await getRevaluationPreview()) as object),
      linesAdjusted: 0,
    });
    await show();
    expect(screen.queryByRole('button', { name: 'Run revaluation' })).toBeNull();
    expect(screen.getByText(/There is nothing to adjust\.$/)).toBeInTheDocument();
  });

  it('says that a closed period has to be reopened first', async () => {
    signIn([...RUN, 'fiscal_period.view']);
    getFiscalPeriod.mockResolvedValue({ name: 'August 2026', status: 'CLOSED' });
    await show();
    expect(screen.queryByRole('button', { name: 'Run revaluation' })).toBeNull();
    expect(
      screen.getByText('This period is closed. Reopen it to run a revaluation.'),
    ).toBeInTheDocument();
  });

  it('says nothing about the wait to someone who may not run it', async () => {
    signIn(['fx_revaluation.view', 'fiscal_period.view', 'business_date.view']);
    getFiscalPeriod.mockResolvedValue({ name: 'August 2026', status: 'CLOSED' });
    getBusinessDate.mockResolvedValue({ date: '30-08-2026' });
    await show();
    expect(screen.queryByRole('button', { name: 'Run revaluation' })).toBeNull();
    expect(screen.queryByText(/Reopen it/)).toBeNull();
  });
});
