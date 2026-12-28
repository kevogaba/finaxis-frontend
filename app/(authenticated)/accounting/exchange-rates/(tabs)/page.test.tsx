import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type { ExchangeRate } from '@/modules/accounting/exchange-rates/rate-contract';

const { getCurrentContextProfile, listExchangeRates, getExchangeRate, findRateInForce } =
  vi.hoisted(() => ({
    getCurrentContextProfile: vi.fn(),
    listExchangeRates: vi.fn(),
    getExchangeRate: vi.fn(),
    findRateInForce: vi.fn(),
  }));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));
vi.mock('@/modules/accounting/exchange-rates/rate-service', () => ({
  listExchangeRates: (query: unknown) => listExchangeRates(query) as unknown,
  getExchangeRate: (id: unknown) => getExchangeRate(id) as unknown,
  findRateInForce: (rate: unknown) => findRateInForce(rate) as unknown,
}));
vi.mock('@/modules/accounting/exchange-rates/rate-actions', () => ({
  approveRateAction: vi.fn(),
  rejectRateAction: vi.fn(),
  withdrawRateAction: vi.fn(),
  revokeRateAction: vi.fn(),
  approveRatesAction: vi.fn(),
  rejectRatesAction: vi.fn(),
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
    usePathname: () => '/accounting/exchange-rates',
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

const { default: ExchangeRatesTabsLayout } = await import('./layout');
const { default: ExchangeRatesPage } = await import('./page');
const { default: ExchangeRatePage } = await import('../[rateId]/page');

const ID = 'ea000000-0000-4000-8000-000000000001';
const RATE: ExchangeRate = {
  id: ID,
  currencyCode: 'USD',
  functionalCurrencyCode: 'KES',
  rateType: 'DAILY',
  rateDate: '04-09-2026',
  rate: '129.6500000000',
  status: 'PENDING',
  proposedBy: 'u-maker',
  proposedAt: '2026-09-07T06:00:00Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  supersededByRateId: null,
  revokedBy: null,
  revokedAt: null,
  revocationReason: null,
};

function holding(...codes: string[]) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      user_id: 'u-me',
      permissions: codes,
      permission_scopes: permissionScopes(codes),
    },
    context: { organization: { id: 'org-1' } },
  });
}
const pageOf = (items: ExchangeRate[], number = 0, totalItems = items.length) => ({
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
      children: await ExchangeRatesPage({
        searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(query))),
      }),
    }),
  );
const record = async (rateId = ID) =>
  renderWithProviders(await ExchangeRatePage({ params: Promise.resolve({ rateId }) }));

beforeEach(() => {
  vi.clearAllMocks();
  findRateInForce.mockResolvedValue({ known: true, rate: null });
});

describe('Exchange rates page', () => {
  it('reads nothing without exchange_rate.view', async () => {
    holding('journal.view');
    await list();
    expect(screen.getByText("You don't have permission")).toBeInTheDocument();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(listExchangeRates).not.toHaveBeenCalled();
  });

  it('lists a rate with its direction, and offers no proposal to a reader', async () => {
    holding('exchange_rate.view');
    listExchangeRates.mockResolvedValue(pageOf([RATE]));
    await list('currency=usd&status=PENDING');
    expect(listExchangeRates).toHaveBeenCalledWith(
      expect.objectContaining({ currency: 'USD', status: 'PENDING', page: 0, size: 10 }),
    );
    const table = screen.getByRole('table', { name: 'Exchange rates' });
    expect(within(table).getByText('129.65 KES per 1 USD')).toBeInTheDocument();
    expect(within(table).getByText('Ama Accountant')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Propose rates' })).toBeNull();
  });

  it('lets an approver choose the rates waiting for them, never their own', async () => {
    listExchangeRates.mockResolvedValue(
      pageOf([
        RATE,
        { ...RATE, id: 'own', currencyCode: 'GBP', proposedBy: 'u-me' },
        { ...RATE, id: 'done', currencyCode: 'EUR', status: 'APPROVED', decidedBy: 'u-maker' },
      ]),
    );
    holding('exchange_rate.view', 'exchange_rate.approve');
    const { unmount } = await list();
    expect(screen.getAllByRole('checkbox').map((box) => box.getAttribute('aria-label'))).toEqual([
      'Select all rates you can decide',
      'Select USD daily rate for 4 Sep 2026',
    ]);
    unmount();
    holding('exchange_rate.view');
    await list();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it("shows the open tab's own action", async () => {
    holding('exchange_rate.view', 'exchange_rate.propose', 'exchange_rate_tolerance.propose');
    listExchangeRates.mockResolvedValue(pageOf([RATE]));
    await list();
    expect(screen.getByRole('tab', { name: 'Rates' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Propose rates' })).toHaveAttribute(
      'href',
      '/accounting/exchange-rates/new',
    );
    expect(screen.queryByRole('link', { name: 'Propose tolerance' })).toBeNull();
  });

  it('goes back to the last page when the URL is past it', async () => {
    holding('exchange_rate.view');
    listExchangeRates.mockResolvedValue(pageOf([], 9, 12));
    await expect(list('page=9&type=DAILY')).rejects.toThrow(
      'NEXT_REDIRECT /accounting/exchange-rates?page=1&type=DAILY',
    );
  });

  it('tells an empty list from a filter with no match', async () => {
    holding('exchange_rate.view');
    listExchangeRates.mockResolvedValue(pageOf([]));
    const { unmount } = await list();
    expect(screen.getByText('No exchange rates yet')).toBeInTheDocument();
    unmount();
    await list('currency=GBP');
    expect(screen.getByText('No rates match')).toBeInTheDocument();
  });
});

describe('Exchange rate record', () => {
  it('is not found for a malformed id, with no read', async () => {
    holding('exchange_rate.view');
    await expect(record('nope')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(getExchangeRate).not.toHaveBeenCalled();
  });

  it('gives a second person the decision, and reads the rate it would replace', async () => {
    holding('exchange_rate.view', 'exchange_rate.approve');
    getExchangeRate.mockResolvedValue(RATE);
    await record();
    expect(
      screen.getByRole('heading', { level: 1, name: 'USD daily rate for 4 Sep 2026' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
    expect(findRateInForce).toHaveBeenCalledTimes(1);
  });

  it('tells the proposer who decides, and leaves them only the withdrawal', async () => {
    holding('exchange_rate.view', 'exchange_rate.approve', 'exchange_rate.propose');
    getExchangeRate.mockResolvedValue({ ...RATE, proposedBy: 'u-me' });
    await record();
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
    expect(
      screen.getByText('You proposed this rate, so someone else must approve or reject it.'),
    ).toBeInTheDocument();
    expect(findRateInForce).not.toHaveBeenCalled();
  });

  it('shows a reader no decision, and does not look up the rate in force', async () => {
    holding('exchange_rate.view');
    getExchangeRate.mockResolvedValue(RATE);
    await record();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByText(/someone else must/)).toBeNull();
    expect(findRateInForce).not.toHaveBeenCalled();
  });

  it('says an approved rate is in force, and starts the correction', async () => {
    holding('exchange_rate.view', 'exchange_rate.propose');
    getExchangeRate.mockResolvedValue({
      ...RATE,
      status: 'APPROVED',
      decidedBy: 'u-stranger',
      decidedAt: '2026-09-07T07:00:00Z',
    });
    await record();
    expect(screen.getByText(/^This is the rate in force/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Revoke' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Propose a correction' })).toHaveAttribute(
      'href',
      '/accounting/exchange-rates/new?currency=USD&type=DAILY&date=2026-09-04',
    );
    // A person whose name can't be read is never shown as an id.
    expect(screen.getByText(/^Another member, /)).toBeInTheDocument();
  });

  it('links a superseded rate to its correction, and says who revoked one and why', async () => {
    holding('exchange_rate.view');
    const decided = { decidedBy: 'u-maker', decidedAt: '2026-09-07T07:00:00Z' };
    getExchangeRate.mockResolvedValue({
      ...RATE,
      ...decided,
      status: 'SUPERSEDED',
      supersededByRateId: 'ea000000-0000-4000-8000-000000000009',
    });
    const { unmount } = await record();
    expect(screen.getByRole('link', { name: 'The correction' })).toHaveAttribute(
      'href',
      '/accounting/exchange-rates/ea000000-0000-4000-8000-000000000009',
    );
    unmount();
    getExchangeRate.mockResolvedValue({
      ...RATE,
      ...decided,
      status: 'REVOKED',
      revokedBy: 'u-maker',
      revokedAt: '2026-09-07T08:00:00Z',
      revocationReason: 'Taken from the wrong table.',
    });
    await record();
    expect(screen.getByText('Taken from the wrong table.')).toBeInTheDocument();
    expect(screen.getByText('Revoked by')).toBeInTheDocument();
  });
});
