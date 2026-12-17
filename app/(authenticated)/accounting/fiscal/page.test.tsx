import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type { FiscalYear } from '@/modules/accounting/fiscal/fiscal-contract';

const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));

const listFiscalYears = vi.fn();
vi.mock('@/modules/accounting/fiscal/fiscal-service', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/modules/accounting/fiscal/fiscal-service')>();
  return {
    ...actual,
    listFiscalYears: (query: unknown) => listFiscalYears(query) as unknown,
  };
});

// The real `load()` reaches for `next/headers`; this keeps its contract (a failure becomes a
// described problem, never a throw) without the request scope.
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

const { redirect, search } = vi.hoisted(() => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  }),
  search: { value: '' },
}));
vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return {
    ...actual,
    redirect,
    usePathname: () => '/accounting/fiscal',
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
    useSearchParams: () => new URLSearchParams(search.value),
  };
});

const { default: FiscalYearsPage } = await import('./page');

function year(code: string, id: string, overrides: Partial<FiscalYear> = {}): FiscalYear {
  return {
    id,
    code,
    name: `Financial year ${code}`,
    startDate: '01-01-2026',
    endDate: '31-12-2026',
    status: {
      periodCount: 12,
      coveredDays: 365,
      yearDays: 365,
      fullyDivided: true,
      closed: false,
      locked: false,
      periodsByStatus: { FUTURE: 0, OPEN: 12, CLOSED: 0, LOCKED: 0 },
    },
    ...overrides,
  };
}

const YEAR_ID = '11111111-1111-4111-8111-111111111111';
const FIRST_PAGE = [year('FY2026', YEAR_ID)];

function resolved(codes: string[]) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: { permissions: codes, permission_scopes: permissionScopes(codes) },
    context: { module: { id: 'administration', name: 'Administration' } },
  });
}

function pageOf(items: FiscalYear[], number = 0, totalItems = items.length, totalPages = 1) {
  return {
    items,
    page: {
      number,
      size: 20,
      totalItems,
      totalPages,
      hasNext: number + 1 < totalPages,
      hasPrevious: number > 0,
    },
  };
}

async function show(query = '') {
  const params = Promise.resolve(Object.fromEntries(new URLSearchParams(query)));
  search.value = query;
  return renderWithProviders(<>{await FiscalYearsPage({ searchParams: params })}</>);
}

const VIEW = ['fiscal_period.view'];
const CREATOR = ['fiscal_period.view', 'fiscal_period.open'];

beforeEach(() => {
  vi.clearAllMocks();
  search.value = '';
  listFiscalYears.mockReset();
});

describe('Fiscal calendar page', () => {
  it('has exactly one h1, Fiscal calendar', async () => {
    resolved(VIEW);
    listFiscalYears.mockResolvedValue(pageOf(FIRST_PAGE));
    await show();
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Fiscal calendar');
  });

  it('shows the forbidden state without fiscal_period.view and reads nothing', async () => {
    resolved([]);
    await show();
    expect(screen.getByText("You don't have permission")).toBeInTheDocument();
    expect(listFiscalYears).not.toHaveBeenCalled();
  });

  it('reads the first page of 20 and links each year to its record', async () => {
    resolved(VIEW);
    listFiscalYears.mockResolvedValue(pageOf(FIRST_PAGE));
    await show();
    expect(listFiscalYears).toHaveBeenCalledWith({ page: 0, size: 20 });
    const table = screen.getByRole('table', { name: 'Fiscal years' });
    expect(within(table).getByRole('link', { name: 'FY2026' })).toHaveAttribute(
      'href',
      `/accounting/fiscal/${YEAR_ID}`,
    );
  });

  it('hides New fiscal year without fiscal_period.open', async () => {
    resolved(VIEW);
    listFiscalYears.mockResolvedValue(pageOf(FIRST_PAGE));
    await show();
    expect(screen.queryByRole('link', { name: 'New fiscal year' })).toBeNull();
  });

  it('offers New fiscal year as a link with fiscal_period.open', async () => {
    resolved(CREATOR);
    listFiscalYears.mockResolvedValue(pageOf(FIRST_PAGE));
    await show();
    expect(screen.getByRole('link', { name: 'New fiscal year' })).toHaveAttribute(
      'href',
      '/accounting/fiscal/new',
    );
  });

  it('renders the pagination bar with the page totals', async () => {
    resolved(VIEW);
    listFiscalYears.mockResolvedValue(pageOf(FIRST_PAGE, 0, 45, 3));
    await show();
    expect(screen.getByRole('button', { name: /next page/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /previous page/i })).toBeDisabled();
    expect(screen.getByText('45 fiscal years')).toBeInTheDocument();
  });

  it('redirects a page past the end to the last page', async () => {
    resolved(VIEW);
    listFiscalYears.mockResolvedValue(pageOf([], 5, 45, 3));
    await expect(show('page=5')).rejects.toThrow('NEXT_REDIRECT /accounting/fiscal?page=2');
  });

  it('redirects a 422 fiscal_calendar_page_invalid to the first page', async () => {
    resolved(VIEW);
    listFiscalYears.mockRejectedValue(
      new BackendApiError(422, { code: 'accounting.fiscal_calendar_page_invalid' }),
    );
    await expect(show('page=999999999&size=20')).rejects.toThrow(
      'NEXT_REDIRECT /accounting/fiscal?size=20',
    );
  });

  it('shows the error state for any other failure', async () => {
    resolved(VIEW);
    listFiscalYears.mockRejectedValue(new BackendApiError(500, { requestId: 'req-1' }));
    await show();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('shows the empty state with the create action when the tenant has no years', async () => {
    resolved(CREATOR);
    listFiscalYears.mockResolvedValue(pageOf([]));
    await show();
    expect(screen.getByText('No fiscal years yet')).toBeInTheDocument();
  });
});
