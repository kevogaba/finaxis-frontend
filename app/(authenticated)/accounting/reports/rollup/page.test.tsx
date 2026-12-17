import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import type { BackendProfile } from '@/auth/context.types';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import { accountRollupSchema } from '@/modules/accounting/reports/report-contract';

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

const readFunctionalCurrency = vi.fn();
vi.mock('@/modules/accounting/journals/account-options', () => ({
  readFunctionalCurrency: (holder: unknown, index: unknown) =>
    readFunctionalCurrency(holder, index) as unknown,
}));

const getFiscalPeriod = vi.fn();
vi.mock('@/modules/accounting/fiscal/fiscal-service', () => ({
  getFiscalPeriod: (id: string) => getFiscalPeriod(id) as unknown,
}));

const reportReads = vi.hoisted(() => ({
  getAccountRollup: vi.fn(),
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
    usePathname: () => '/accounting/reports/rollup',
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(search.value),
  };
});

const { default: RollupPage } = await import('./page');

const HEAD_OFFICE = '0196c8a2-7d2f-7b1e-8a55-000000000001';
const WESTLANDS = '0196c8a2-7d2f-7b1e-8a55-000000000002';
const ROOT = '0196c8a2-7d2f-7b1e-8a55-0000000000r0';
const ROOT_UUID = '0196c8a2-7d2f-7b1e-8a55-0000000000e1';

function rollup(subtreeSigned = '-134215.000000') {
  return accountRollupSchema.parse({
    items: [
      {
        account_id: ROOT_UUID,
        account_code: '2000',
        account_name: 'Liabilities',
        account_class: 'LIABILITY',
        parent_account_id: null,
        depth: 1,
        own_signed: '0',
        subtree_signed: subtreeSigned,
      },
    ],
  });
}

function resolved(codes: string[], options: { profile?: Partial<BackendProfile> } = {}) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      user_id: 'me-1',
      permissions: codes,
      permission_scopes: permissionScopes(codes, [], [HEAD_OFFICE, WESTLANDS]),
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
  renderWithProviders(await RollupPage({ searchParams: Promise.resolve(searchParams) }));
}

async function redirectTo(query: string): Promise<string> {
  search.value = query;
  const searchParams = Object.fromEntries(new URLSearchParams(query));
  try {
    await RollupPage({ searchParams: Promise.resolve(searchParams) });
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return 'no redirect';
}

const TENANT = ['accounting_report.view'];

describe('account roll-up page', () => {
  beforeEach(() => {
    getCurrentContextProfile.mockReset();
    getBusinessDate.mockReset().mockResolvedValue({ date: '07-09-2026', status: 'OPEN' });
    postedBranchOptions.mockReset().mockResolvedValue([
      { value: HEAD_OFFICE, label: 'Head Office' },
      { value: WESTLANDS, label: 'Westlands' },
    ]);
    readFunctionalCurrency.mockReset().mockResolvedValue(null);
    getFiscalPeriod.mockReset();
    reportReads.getAccountRollup.mockReset().mockResolvedValue(rollup());
  });

  it('sends root_account_id and shows Whole chart, which drops it', async () => {
    resolved(TENANT);
    await show(`from=2026-01-01&to=2026-09-07&root_account_id=${ROOT_UUID}`);

    expect(reportReads.getAccountRollup).toHaveBeenCalledWith(
      { from: '2026-01-01', to: '2026-09-07' },
      null,
      ROOT_UUID,
    );
    expect(screen.getByRole('link', { name: 'Whole chart' })).toHaveAttribute(
      'href',
      '/accounting/reports/rollup?from=2026-01-01&to=2026-09-07',
    );
  });

  it('a junk root_account_id is dropped by redirect', async () => {
    resolved(TENANT);

    expect(await redirectTo(`from=2026-01-01&to=2026-09-07&root_account_id=${ROOT}`)).toBe(
      'REDIRECT:/accounting/reports/rollup?from=2026-01-01&to=2026-09-07',
    );
    expect(reportReads.getAccountRollup).not.toHaveBeenCalled();
  });

  it('404 gl_account_not_found on the root warns with the Whole chart link', async () => {
    resolved(TENANT);
    reportReads.getAccountRollup.mockRejectedValue(
      new BackendApiError(404, { code: 'accounting.gl_account_not_found' }),
    );
    await show(`from=2026-01-01&to=2026-09-07&root_account_id=${ROOT_UUID}`);

    expect(screen.getByText("That account isn't in the chart.")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Whole chart' })).toBeInTheDocument();
  });

  it('reads the functional currency with settings.view and formats with KES', async () => {
    resolved(TENANT);
    readFunctionalCurrency.mockResolvedValue('KES');
    await show('from=2026-01-01&to=2026-09-07');

    expect(readFunctionalCurrency).toHaveBeenCalledWith(expect.anything(), null);
    expect(screen.getAllByText('KES 134,215.00 Cr').length).toBeGreaterThan(0);
  });

  it('says the amounts are in the functional currency when the currency is unknown', async () => {
    resolved(TENANT);
    await show('from=2026-01-01&to=2026-09-07');

    expect(
      screen.getByText("Amounts are in the organisation's functional currency."),
    ).toBeInTheDocument();
  });
});
