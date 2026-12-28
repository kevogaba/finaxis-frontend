import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import type { BackendProfile } from '@/auth/context.types';
import { balanceSheetSchema } from '@/modules/accounting/reports/report-contract';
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

const getBalanceSheet = vi.fn();
vi.mock('@/modules/accounting/reports/report-service', () => ({
  getBalanceSheet: (asOf: unknown, branchId: unknown, comparative: unknown) =>
    getBalanceSheet(asOf, branchId, comparative) as unknown,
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
    usePathname: () => '/accounting/reports/balance-sheet',
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
    useSearchParams: () => new URLSearchParams(search.value),
  };
});

const { default: BalanceSheetPage } = await import('./page');

const HEAD_OFFICE = '0196c8a2-7d2f-7b1e-8a55-000000000001';
const SCOPED_NOTE =
  "You can see your branches' figures only. Institution-level postings and other branches aren't included.";
const UNBALANCED =
  "The ledger doesn't balance for this scope, so the report isn't shown. It needs investigating before the figures can be trusted.";

const sheet = balanceSheetSchema.parse({
  functional_currency_code: 'KES',
  branch_id: null,
  books_opened_on: null,
  as_of_date: '07-09-2026',
  assets: { section: 'ASSETS', total: '0', lines: [] },
  liabilities: { section: 'LIABILITIES', total: '0', lines: [] },
  equity: { section: 'EQUITY', total: '0', lines: [] },
  current_earnings: '0',
  total_assets: '0',
  total_liabilities_and_equity: '0',
  balanced: true,
  comparative: null,
});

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
    await BalanceSheetPage({ searchParams: Promise.resolve(searchParams) });
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return 'no redirect';
}

async function show(query: string) {
  search.value = query;
  const searchParams = Object.fromEntries(new URLSearchParams(query));
  renderWithProviders(await BalanceSheetPage({ searchParams: Promise.resolve(searchParams) }));
}

describe('balance sheet page', () => {
  beforeEach(() => {
    getCurrentContextProfile.mockReset();
    getBusinessDate.mockReset().mockResolvedValue({ date: '07-09-2026' });
    postedBranchOptions.mockReset().mockResolvedValue([]);
    getBalanceSheet.mockReset().mockResolvedValue(sheet);
    resolved(['accounting_report.view']);
  });

  it('redirects a bare URL to as_of=2026-09-07', async () => {
    expect(await redirectTo('')).toBe(
      'REDIRECT:/accounting/reports/balance-sheet?as_of=2026-09-07',
    );
  });

  it('as_of=2026-02-30 redirects to the business date', async () => {
    expect(await redirectTo('as_of=2026-02-30')).toBe(
      'REDIRECT:/accounting/reports/balance-sheet?as_of=2026-09-07',
    );
  });

  it('sends as_of as 07-09-2026', async () => {
    await show('as_of=2026-09-07');

    expect(getBalanceSheet).toHaveBeenCalledWith('2026-09-07', null, false);
    expect(screen.getByRole('heading', { level: 1, name: 'Balance sheet' })).toBeInTheDocument();
  });

  it('comparative=true asks for the year earlier; any other value is dropped', async () => {
    await show('as_of=2026-09-07&comparative=true');
    expect(getBalanceSheet).toHaveBeenCalledWith('2026-09-07', null, true);
    expect(screen.getByLabelText('Compare with')).toHaveTextContent('A year earlier');

    expect(await redirectTo('as_of=2026-09-07&comparative=yes')).toBe(
      'REDIRECT:/accounting/reports/balance-sheet?as_of=2026-09-07',
    );
  });

  it('409 balance_sheet_unbalanced warns with the toolbar', async () => {
    getBalanceSheet
      .mockReset()
      .mockRejectedValue(new BackendApiError(409, { code: 'accounting.balance_sheet_unbalanced' }));
    await show('as_of=2026-09-07');

    expect(screen.getByText(UNBALANCED)).toBeInTheDocument();
    expect(screen.getByLabelText('As of')).toBeInTheDocument();
  });

  it("a branch-scoped 403 says the reader can't read this branch", async () => {
    getBalanceSheet.mockReset().mockRejectedValue(new BackendApiError(403, { code: 'forbidden' }));
    await show('as_of=2026-09-07');

    expect(screen.getByText("You can't read reports for this branch.")).toBeInTheDocument();
  });

  it('a scoped reader is redirected to its branch with the notes', async () => {
    resolved(['accounting_report.view'], ['accounting_report.view']);
    postedBranchOptions.mockResolvedValue([{ value: HEAD_OFFICE, label: 'Head Office' }]);

    expect(await redirectTo('as_of=2026-09-07')).toBe(
      `REDIRECT:/accounting/reports/balance-sheet?as_of=2026-09-07&branch_id=${HEAD_OFFICE}`,
    );

    await show(`as_of=2026-09-07&branch_id=${HEAD_OFFICE}`);
    expect(getBalanceSheet).toHaveBeenCalledWith('2026-09-07', HEAD_OFFICE, false);
    const notes = screen.getAllByRole('note');
    expect(notes[0]).toHaveTextContent(SCOPED_NOTE);
    expect(notes[1]).toHaveTextContent('Figures for Head Office only.');
  });
});
