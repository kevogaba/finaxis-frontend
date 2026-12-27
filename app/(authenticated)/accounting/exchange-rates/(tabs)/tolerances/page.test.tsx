import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type { Tolerance } from '@/modules/accounting/exchange-rates/tolerance-contract';

const { getCurrentContextProfile, listTolerances, getTolerance, readApprovedTolerances } =
  vi.hoisted(() => ({
    getCurrentContextProfile: vi.fn(),
    listTolerances: vi.fn(),
    getTolerance: vi.fn(),
    readApprovedTolerances: vi.fn(),
  }));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));
vi.mock('@/modules/accounting/exchange-rates/tolerance-service', () => ({
  listTolerances: (query: unknown) => listTolerances(query) as unknown,
  getTolerance: (id: unknown) => getTolerance(id) as unknown,
  readApprovedTolerances: () => readApprovedTolerances() as unknown,
}));
vi.mock('@/modules/accounting/exchange-rates/tolerance-actions', () => ({
  approveToleranceAction: vi.fn(),
  rejectToleranceAction: vi.fn(),
  retireToleranceAction: vi.fn(),
  withdrawToleranceAction: vi.fn(),
}));
vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('UTC'),
  resolveUserNames: () => Promise.resolve(new Map([['u-maker', 'Ama Accountant']])),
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
const { router } = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
}));
vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return {
    ...actual,
    usePathname: () => '/accounting/exchange-rates/tolerances',
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(),
    redirect: (to: string) => {
      throw new Error(`NEXT_REDIRECT ${to}`);
    },
    notFound: () => {
      throw new Error('NEXT_NOT_FOUND');
    },
  };
});

const { default: ExchangeRatesTabsLayout } = await import('../layout');
const { default: TolerancesPage } = await import('./page');
const { default: TolerancePage } = await import('../../tolerances/[toleranceId]/page');

const ID = 'eb000000-0000-4000-8000-000000000001';
const APPROVED: Tolerance = {
  id: ID,
  currencyCode: null,
  bandBps: 50,
  maxRateAgeDays: 3,
  status: 'APPROVED',
  proposedBy: 'u-maker',
  proposedAt: '2026-09-07T05:00:00Z',
  decidedBy: 'u-other',
  decidedAt: '2026-09-07T05:30:00Z',
  decisionReason: null,
  retiredBy: null,
  retiredAt: null,
  retirementReason: null,
};
const PENDING: Tolerance = {
  ...APPROVED,
  id: 'eb000000-0000-4000-8000-000000000002',
  status: 'PENDING',
  bandBps: 25,
  decidedBy: null,
  decidedAt: null,
};

function holding(...codes: string[]) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: { user_id: 'u-me', permissions: codes, permission_scopes: permissionScopes(codes) },
    context: { organization: { id: 'org-1' } },
  });
}
const pageOf = (items: Tolerance[], number = 0, totalItems = items.length) => ({
  items,
  page: {
    number,
    size: 10,
    totalItems,
    totalPages: Math.ceil(totalItems / 10),
    hasNext: false,
    hasPrevious: number > 0,
  },
});
const list = async (query = '') =>
  renderWithProviders(
    await ExchangeRatesTabsLayout({
      children: await TolerancesPage({
        searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(query))),
      }),
    }),
  );
const record = async (toleranceId = ID) =>
  renderWithProviders(await TolerancePage({ params: Promise.resolve({ toleranceId }) }));

beforeEach(() => {
  vi.clearAllMocks();
  readApprovedTolerances.mockResolvedValue({ known: true, tolerances: [APPROVED] });
});

describe('Tolerances page', () => {
  it('reads nothing without exchange_rate.view', async () => {
    holding('exchange_rate_tolerance.approve');
    await list();
    expect(screen.getByText("You don't have permission")).toBeInTheDocument();
    expect(listTolerances).not.toHaveBeenCalled();
  });

  it('says that the check is on, and lists the bands as percentages', async () => {
    holding('exchange_rate.view');
    listTolerances.mockResolvedValue(pageOf([PENDING, APPROVED]));
    await list('status=APPROVED');
    expect(listTolerances).toHaveBeenCalledWith({ status: 'APPROVED', page: 0, size: 10 });
    expect(screen.getByText(/^Journals are being checked/)).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Tolerances' });
    expect(within(table).getByText('0.25% (25 basis points)')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Tolerances' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('link', { name: 'Propose tolerance' })).toBeNull();
  });

  it('says that nothing is checked before a default is approved', async () => {
    holding('exchange_rate.view');
    readApprovedTolerances.mockResolvedValue({ known: true, tolerances: [] });
    listTolerances.mockResolvedValue(pageOf([]));
    await list();
    expect(screen.getByText(/^Journals aren't being checked/)).toBeInTheDocument();
    expect(screen.getByText('No tolerances yet')).toBeInTheDocument();
  });

  it('goes back to the last page when the URL is past it', async () => {
    holding('exchange_rate.view');
    listTolerances.mockResolvedValue(pageOf([], 9, 12));
    await expect(list('page=9')).rejects.toThrow(
      'NEXT_REDIRECT /accounting/exchange-rates/tolerances?page=1',
    );
  });
});

describe('Tolerance record', () => {
  it('is not found for a malformed id, with no read', async () => {
    holding('exchange_rate.view');
    await expect(record('nope')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(getTolerance).not.toHaveBeenCalled();
  });

  it('stops whoever approved the one in force from approving its replacement', async () => {
    holding('exchange_rate.view', 'exchange_rate_tolerance.approve');
    readApprovedTolerances.mockResolvedValue({
      known: true,
      tolerances: [{ ...APPROVED, decidedBy: 'u-me' }],
    });
    getTolerance.mockResolvedValue(PENDING);
    await record(PENDING.id);
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(
      screen.getByText(
        'You approved the tolerance this one replaces, so someone else must approve it.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeEnabled();
  });

  it('offers retiring and a replacement on the one in force', async () => {
    holding(
      'exchange_rate.view',
      'exchange_rate_tolerance.approve',
      'exchange_rate_tolerance.propose',
    );
    getTolerance.mockResolvedValue({ ...APPROVED, currencyCode: 'USD' });
    await record();
    expect(screen.getByRole('heading', { level: 1, name: 'USD tolerance' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retire' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'More actions for USD tolerance' }));
    expect(screen.getByRole('menuitem', { name: 'Propose a replacement' })).toHaveAttribute(
      'href',
      '/accounting/exchange-rates/tolerances/new?currency=USD',
    );
  });
});
