import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import type { BackendProfile } from '@/auth/context.types';
import {
  cashFlowSchema,
  changesInEquitySchema,
} from '@/modules/accounting/reports/classified-contract';
import { cashFlowWire, equityWire } from '@/test/classified-statement-fixtures';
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

const getCashFlow = vi.fn();
const getChangesInEquity = vi.fn();
vi.mock('@/modules/accounting/reports/report-service', () => ({
  getCashFlow: (...args: unknown[]) => getCashFlow(...args) as unknown,
  getChangesInEquity: (...args: unknown[]) => getChangesInEquity(...args) as unknown,
}));

const templateLanguages = vi.fn();
vi.mock('@/modules/accounting/chart-templates/template-service', () => ({
  templateLanguages: (holder: unknown) => templateLanguages(holder) as unknown,
}));

const getFiscalPeriod = vi.fn();
vi.mock('@/modules/accounting/fiscal/fiscal-service', () => ({
  getFiscalPeriod: (periodId: unknown) => getFiscalPeriod(periodId) as unknown,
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
    usePathname: () => '/accounting/reports/cash-flow',
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
    useSearchParams: () => new URLSearchParams(search.value),
  };
});

const { default: CashFlowPage } = await import('./page');
const { default: ChangesInEquityPage } = await import('../changes-in-equity/page');

const HEAD_OFFICE = '0196c8a2-7d2f-7b1e-8a55-000000000001';
const PERIOD = '0196c8a2-7d2f-7b1e-8a55-000000000777';
const WINDOW = 'from=2027-01-01&to=2027-09-07';
const ENGLISH = { codes: ['en'], defaultCode: 'en', complete: false };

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

type Page = typeof CashFlowPage;
const call = (page: Page, query: string) => {
  search.value = query;
  return page({ searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(query))) });
};
const show = async (query: string, page: Page = CashFlowPage) =>
  renderWithProviders(await call(page, query));

const refused = (code: string) => new BackendApiError(422, { code });

describe('classified statement pages', () => {
  beforeEach(() => {
    resolved(['accounting_report.view']);
    getBusinessDate.mockReset().mockResolvedValue({ date: '07-09-2027' });
    postedBranchOptions.mockReset().mockResolvedValue([]);
    getCashFlow.mockReset().mockResolvedValue(cashFlowSchema.parse(cashFlowWire()));
    getChangesInEquity.mockReset().mockResolvedValue(changesInEquitySchema.parse(equityWire()));
    getFiscalPeriod.mockReset().mockResolvedValue({ name: 'August 2027' });
    templateLanguages.mockReset().mockResolvedValue(ENGLISH);
  });

  it('reads the window and leaves the language to the platform when the pack is unreadable', async () => {
    await show(WINDOW);
    expect(getCashFlow).toHaveBeenCalledWith({ from: '2027-01-01', to: '2027-09-07' }, null, {
      comparative: false,
      languageCode: null,
    });
    expect(screen.getByRole('table', { name: 'Change in cash' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Language')).not.toBeInTheDocument();
  });

  it('completes the window in the URL and drops a language the pack does not have', async () => {
    await expect(call(CashFlowPage, '')).rejects.toThrow(
      `REDIRECT:/accounting/reports/cash-flow?${WINDOW}`,
    );
    await expect(call(CashFlowPage, `${WINDOW}&language=fr`)).rejects.toThrow(
      `REDIRECT:/accounting/reports/cash-flow?${WINDOW}`,
    );
  });

  it('offers and sends a language of the pack', async () => {
    templateLanguages.mockResolvedValue({
      codes: ['en', 'sw'],
      defaultCode: 'en',
      complete: true,
    });
    await show(`${WINDOW}&language=sw&comparative=true`);
    expect(getCashFlow).toHaveBeenCalledWith(expect.anything(), null, {
      comparative: true,
      languageCode: 'sw',
    });
    expect(screen.getByLabelText('Language')).toBeInTheDocument();
  });

  it('a period is sent alone and keeps the choices when changed to dates', async () => {
    resolved(['accounting_report.view', 'fiscal_period.view']);
    await show(`fiscal_period_id=${PERIOD}&comparative=true`);
    expect(getCashFlow).toHaveBeenCalledWith({ fiscalPeriodId: PERIOD }, null, {
      comparative: true,
      languageCode: null,
    });
    expect(screen.getByRole('link', { name: 'Use dates instead' })).toHaveAttribute(
      'href',
      `/accounting/reports/cash-flow?${WINDOW}&comparative=true`,
    );
  });

  it('sends nothing for a window the platform would refuse', async () => {
    await show('from=2027-09-07&to=2027-01-01');
    expect(getCashFlow).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/end date is before the start date/);
  });

  it('links to the unclassified accounts for a reader of the chart only', async () => {
    getCashFlow.mockRejectedValue(refused('accounting.statement_accounts_unclassified'));
    const first = await show(WINDOW);
    expect(screen.getByRole('alert')).toHaveTextContent(/Some accounts have no line/);
    expect(screen.queryByRole('link', { name: 'See the accounts' })).not.toBeInTheDocument();
    first.unmount();

    resolved(['accounting_report.view', 'gl_account.view']);
    getChangesInEquity.mockRejectedValue(refused('accounting.statement_accounts_unclassified'));
    await show(WINDOW, ChangesInEquityPage);
    expect(screen.getByRole('link', { name: 'See the accounts' })).toHaveAttribute(
      'href',
      '/accounting/accounts/unclassified?scheme=EQUITY_COMPONENT',
    );
  });

  it('changes in equity shows its own statement', async () => {
    await show(WINDOW, ChangesInEquityPage);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Changes in equity' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Changes in equity' })).toBeInTheDocument();
  });

  it('needs the report view', async () => {
    resolved(['journal.view']);
    await show(WINDOW);
    expect(getCashFlow).not.toHaveBeenCalled();
    expect(screen.getByText('Reports need the report view permission.')).toBeInTheDocument();
  });
});
