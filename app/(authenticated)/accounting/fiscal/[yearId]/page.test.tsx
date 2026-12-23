import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type {
  ClosePreview,
  FiscalPeriod,
  FiscalYear,
} from '@/modules/accounting/fiscal/fiscal-contract';

const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));

const getFiscalYear = vi.fn();
const listFiscalPeriods = vi.fn();
const getClosePreview = vi.fn();
vi.mock('@/modules/accounting/fiscal/fiscal-service', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/modules/accounting/fiscal/fiscal-service')>();
  return {
    ...actual,
    getClosePreview: (id: string) => getClosePreview(id) as unknown,
    getFiscalYear: (id: string) => getFiscalYear(id) as unknown,
    listFiscalPeriods: (query: unknown) => listFiscalPeriods(query) as unknown,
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
    notFound: () => {
      throw new Error('NEXT_NOT_FOUND');
    },
    usePathname: () => `/accounting/fiscal/${YEAR_ID}`,
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
    useSearchParams: () => new URLSearchParams(search.value),
  };
});

const { default: FiscalYearPage } = await import('./page');

const YEAR_ID = '11111111-1111-4111-8111-111111111111';

function yearOf(overrides: Partial<FiscalYear['status']> = {}): FiscalYear {
  return {
    id: YEAR_ID,
    code: 'FY2026',
    name: 'Financial year 2026',
    startDate: '01-01-2026',
    endDate: '31-12-2026',
    status: {
      periodCount: 2,
      coveredDays: 300,
      yearDays: 365,
      fullyDivided: true,
      closed: false,
      locked: false,
      periodsByStatus: { FUTURE: 0, OPEN: 1, CLOSED: 1, LOCKED: 0 },
      ...overrides,
    },
  };
}

const PREVIEW: ClosePreview = {
  fiscalYearId: YEAR_ID,
  asOf: '31-12-2026',
  functionalCurrencyCode: 'KES',
  retainedEarningsDesignated: true,
  scopes: [
    {
      branchId: null,
      accountsCleared: 4,
      netEarnings: '500.000000',
      retainedEarningsSide: 'CREDIT',
    },
  ],
};

function periodOf(number: number, status: string): FiscalPeriod {
  return {
    id: `2222222${number}-2222-4222-8222-222222222222`,
    fiscalYearId: YEAR_ID,
    number,
    name: `Period ${number}`,
    startDate: '01-01-2026',
    endDate: '31-01-2026',
    status,
  };
}

const CLOSED_PERIOD = periodOf(1, 'CLOSED');
const OPEN_PERIOD = periodOf(2, 'OPEN');
const PERIODS = [CLOSED_PERIOD, OPEN_PERIOD];

function pageOf(items: FiscalPeriod[], number = 0, totalItems = items.length, totalPages = 1) {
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

function resolved(codes: string[]) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      permissions: codes,
      permission_scopes: permissionScopes(codes),
      selected_branch: null,
      branches: [],
    },
    context: { module: { id: 'administration', name: 'Administration' } },
  });
}

async function show(yearId = YEAR_ID, query = '') {
  const params = Promise.resolve({ yearId });
  search.value = query;
  return renderWithProviders(
    <>
      {await FiscalYearPage({
        params,
        searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(query))),
      })}
    </>,
  );
}

const VIEW = ['fiscal_period.view'];
const CREATOR = ['fiscal_period.view', 'fiscal_period.open'];

beforeEach(() => {
  vi.clearAllMocks();
  search.value = '';
  getFiscalYear.mockReset();
  getClosePreview.mockReset();
  getClosePreview.mockResolvedValue(PREVIEW);
  listFiscalPeriods.mockReset();
  listFiscalPeriods.mockResolvedValue(pageOf(PERIODS));
});

describe('Fiscal year record page', () => {
  it('previews the year-end close of a divided year under way', async () => {
    resolved(VIEW);
    getFiscalYear.mockResolvedValue(yearOf());
    await show();
    expect(getClosePreview).toHaveBeenCalledWith(YEAR_ID);
    expect(screen.getByRole('table', { name: 'Year-end close' })).toHaveTextContent(/Profit/);
  });

  it('keeps the periods when the preview read fails', async () => {
    resolved(VIEW);
    getFiscalYear.mockResolvedValue(yearOf());
    getClosePreview.mockRejectedValue(new BackendApiError(500, {}));
    await show();
    expect(screen.getByRole('table', { name: 'Periods' })).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Year-end close' })).toBeNull();
  });

  it('a closed year reads no preview, and a year without a last period says nothing', async () => {
    resolved(VIEW);
    getFiscalYear.mockResolvedValue(yearOf({ closed: true }));
    const { unmount } = await show();
    expect(screen.getByText(/This year is closed/)).toBeInTheDocument();
    unmount();
    getFiscalYear.mockResolvedValue(yearOf({ fullyDivided: false }));
    await show();
    expect(screen.queryByRole('heading', { name: 'Year-end close' })).toBeNull();
    expect(getClosePreview).not.toHaveBeenCalled();
  });

  it('has exactly one h1, the year name', async () => {
    resolved(VIEW);
    getFiscalYear.mockResolvedValue(yearOf());
    await show();
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Financial year 2026');
  });

  it('calls notFound for a non-UUID and reads nothing', async () => {
    resolved(VIEW);
    await expect(show('not-a-uuid')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(getFiscalYear).not.toHaveBeenCalled();
  });

  it('calls notFound for accounting.fiscal_period_not_found', async () => {
    resolved(VIEW);
    getFiscalYear.mockRejectedValue(
      new BackendApiError(404, { code: 'accounting.fiscal_period_not_found' }),
    );
    await expect(show()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('shows the forbidden state without fiscal_period.view', async () => {
    resolved([]);
    getFiscalYear.mockResolvedValue(yearOf());
    await show();
    expect(screen.getByText("You don't have permission")).toBeInTheDocument();
    expect(listFiscalPeriods).not.toHaveBeenCalled();
  });

  it('shows Add period as a link on an undivided year', async () => {
    resolved(CREATOR);
    getFiscalYear.mockResolvedValue(
      yearOf({ fullyDivided: false, coveredDays: 0, periodCount: 0, periodsByStatus: {} }),
    );
    listFiscalPeriods.mockResolvedValue(pageOf([]));
    await show();
    expect(screen.getByRole('link', { name: 'Add period' })).toHaveAttribute(
      'href',
      `/accounting/fiscal/${YEAR_ID}/periods/new`,
    );
  });

  it('invites the first period from an empty year with a link the holder may follow', async () => {
    resolved(CREATOR);
    getFiscalYear.mockResolvedValue(
      yearOf({ fullyDivided: false, coveredDays: 0, periodCount: 0, periodsByStatus: {} }),
    );
    listFiscalPeriods.mockResolvedValue(pageOf([]));
    await show();
    expect(screen.getByText('This year has no periods yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add the first period' })).toHaveAttribute(
      'href',
      `/accounting/fiscal/${YEAR_ID}/periods/new`,
    );
  });

  it('gives an empty year no period link without fiscal_period.open', async () => {
    resolved(VIEW);
    getFiscalYear.mockResolvedValue(
      yearOf({ fullyDivided: false, coveredDays: 0, periodCount: 0, periodsByStatus: {} }),
    );
    listFiscalPeriods.mockResolvedValue(pageOf([]));
    await show();
    expect(screen.getByText('This year has no periods yet.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add the first period' })).toBeNull();
  });

  it('shows Add period blocked with its reason on a fully divided year', async () => {
    resolved(CREATOR);
    getFiscalYear.mockResolvedValue(yearOf());
    await show();
    expect(screen.queryByRole('link', { name: 'Add period' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add period' })).toBeDisabled();
    expect(screen.getByText('This year is already divided into periods.')).toBeInTheDocument();
  });

  it('hides Add period without fiscal_period.open', async () => {
    resolved(VIEW);
    getFiscalYear.mockResolvedValue(
      yearOf({ fullyDivided: false, coveredDays: 0, periodCount: 0, periodsByStatus: {} }),
    );
    listFiscalPeriods.mockResolvedValue(pageOf([]));
    await show();
    expect(screen.queryByRole('link', { name: 'Add period' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add period' })).toBeNull();
  });

  it('passes status=OPEN to listFiscalPeriods when the URL filters on it', async () => {
    resolved(VIEW);
    getFiscalYear.mockResolvedValue(yearOf());
    listFiscalPeriods.mockResolvedValue(pageOf([OPEN_PERIOD]));
    await show(YEAR_ID, 'status=OPEN');
    expect(listFiscalPeriods).toHaveBeenCalledWith(
      expect.objectContaining({ fiscalYearId: YEAR_ID, status: 'OPEN', page: 0, size: 20 }),
    );
  });

  it('lists the periods with links to each period record', async () => {
    resolved(VIEW);
    getFiscalYear.mockResolvedValue(yearOf());
    await show();
    const table = screen.getByRole('table', { name: 'Periods' });
    expect(within(table).getByRole('link', { name: /Period 1/ })).toHaveAttribute(
      'href',
      `/accounting/fiscal/periods/${CLOSED_PERIOD.id}`,
    );
  });

  it('summarises the days covered and one line per status', async () => {
    resolved(VIEW);
    getFiscalYear.mockResolvedValue(yearOf());
    await show();
    expect(screen.getByText('300 of 365')).toBeInTheDocument();
    expect(screen.getByText('Future')).toBeInTheDocument();
    expect(screen.getByText('Locked')).toBeInTheDocument();
  });

  it('redirects a periods page past the end to the last page', async () => {
    resolved(VIEW);
    getFiscalYear.mockResolvedValue(yearOf());
    listFiscalPeriods.mockResolvedValue(pageOf([], 4, 45, 3));
    await expect(show(YEAR_ID, 'page=4')).rejects.toThrow(
      `NEXT_REDIRECT /accounting/fiscal/${YEAR_ID}?page=2`,
    );
  });

  it('redirects a 422 accounting.history_page_invalid to the first page', async () => {
    resolved(VIEW);
    getFiscalYear.mockResolvedValue(yearOf());
    listFiscalPeriods.mockRejectedValue(
      new BackendApiError(422, { code: 'accounting.fiscal_calendar_page_invalid' }),
    );
    await expect(show(YEAR_ID, 'page=999999999&status=OPEN')).rejects.toThrow(
      `NEXT_REDIRECT /accounting/fiscal/${YEAR_ID}?status=OPEN`,
    );
  });
});
