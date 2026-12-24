import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import { MAKER, openingBatch } from '@/modules/accounting/opening-balances/opening-fixtures';
import { appropriation } from '@/modules/accounting/appropriations/appropriation-fixtures';
import type { ManualJournalSummary } from '@/modules/accounting/journals/journal-contract';

const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));

const listManualJournals = vi.fn();
const resolveBranchNames = vi.fn();
vi.mock('@/modules/accounting/journals/journal-service', () => ({
  listManualJournals: (query: unknown) => listManualJournals(query) as unknown,
  resolveBranchNames: (ids: unknown, profile: unknown) =>
    resolveBranchNames(ids, profile) as unknown,
}));

const listOpeningBatches = vi.fn();
vi.mock('@/modules/accounting/opening-balances/opening-service', () => ({
  listOpeningBatches: (query: unknown) => listOpeningBatches(query) as unknown,
}));

const listAppropriations = vi.fn();
vi.mock('@/modules/accounting/appropriations/appropriation-service', () => ({
  listAppropriations: (query: unknown) => listAppropriations(query) as unknown,
}));

const listAdoptions = vi.fn();
const listOfferedTemplates = vi.fn();
vi.mock('@/modules/accounting/chart-templates/template-service', () => ({
  listAdoptions: (query: unknown) => listAdoptions(query) as unknown,
  listOfferedTemplates: () => listOfferedTemplates() as unknown,
}));

const listExchangeRates = vi.fn();
const listTolerances = vi.fn();
vi.mock('@/modules/accounting/exchange-rates/tolerance-service', () => ({
  listTolerances: (query: unknown) => listTolerances(query) as unknown,
}));
vi.mock('@/modules/accounting/exchange-rates/rate-service', () => ({
  listExchangeRates: (query: unknown) => listExchangeRates(query) as unknown,
}));

vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('UTC'),
  resolveUserNames: () =>
    Promise.resolve(
      new Map([
        [MAKER, 'Ama Accountant'],
        ['u-maker', 'Ama Accountant'],
      ]),
    ),
}));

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

const { push, router, search } = vi.hoisted(() => {
  const push = vi.fn();
  return { push, router: { push, replace: vi.fn(), refresh: vi.fn() }, search: { value: '' } };
});
vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return {
    ...actual,
    usePathname: () => '/accounting/approvals',
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(search.value),
  };
});

const { default: ApprovalsPage } = await import('./page');

const HEAD_OFFICE = 'b-head';

function journal(id: string, title: string, branchId: string | null): ManualJournalSummary {
  return {
    id,
    status: 'PENDING_APPROVAL',
    title,
    narrative: '',
    externalReference: null,
    branchId,
    transactionDate: null,
    valueDate: null,
    postingDate: '07-09-2026',
    statusReason: null,
    journalEntryId: null,
    rowVersion: 1,
  };
}

const ROW_ID = '11111111-1111-4111-8111-111111111111';
const NEXT_ID = '22222222-2222-4222-8222-222222222222';

function resolved(codes: string[], selectedBranch: { id: string; name: string } | null = null) {
  const profile = {
    user_id: 'u-me',
    permissions: codes,
    permission_scopes: permissionScopes(codes),
    selected_branch: selectedBranch,
    branches: [],
  };
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile,
    context: { module: { id: 'accounting', name: 'Accounting' } },
  });
}

async function show(query = '') {
  const params = Promise.resolve(Object.fromEntries(new URLSearchParams(query)));
  search.value = query;
  return renderWithProviders(<>{await ApprovalsPage({ searchParams: params })}</>);
}

beforeEach(() => {
  vi.clearAllMocks();
  push.mockReset();
  search.value = '';
  listManualJournals.mockReset();
  resolveBranchNames.mockReset();
  resolveBranchNames.mockResolvedValue(new Map([[HEAD_OFFICE, 'Head Office']]));
});

describe('Accounting approvals page', () => {
  it('has exactly one h1, Approvals', async () => {
    resolved(['journal.approve', 'journal.view']);
    listManualJournals.mockResolvedValue({ items: [], nextCursor: null, pageSize: 20 });
    await show();
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Approvals');
  });

  describe('opening balances', () => {
    const APPROVE = ['opening_balance.approve', 'opening_balance.view', 'journal.view'];

    it('lists the batch waiting, with a link to decide it', async () => {
      resolved(APPROVE);
      listOpeningBatches.mockResolvedValue({
        items: [openingBatch({ status: 'PENDING_APPROVAL' })],
      });
      await show();
      expect(listOpeningBatches).toHaveBeenCalledWith({
        page: 0,
        size: 10,
        status: 'PENDING_APPROVAL',
      });
      const table = screen.getByRole('table', { name: 'Opening balances waiting for approval' });
      expect(within(table).getByRole('link')).toHaveAttribute(
        'href',
        expect.stringMatching(/^\/accounting\/opening-balances\//),
      );
      expect(within(table).getByText('Ama Accountant')).toBeInTheDocument();
      expect(listManualJournals).not.toHaveBeenCalled();
    });

    it('says when none is waiting, and when the list could not be read', async () => {
      resolved(APPROVE);
      listOpeningBatches.mockResolvedValueOnce({ items: [] });
      const { unmount } = await show();
      expect(screen.getByText('No opening balances are waiting.')).toBeInTheDocument();
      unmount();
      listOpeningBatches.mockRejectedValueOnce(new BackendApiError(503));
      await show();
      expect(screen.queryByText('No opening balances are waiting.')).not.toBeInTheDocument();
      expect(
        screen.getByRole('region', { name: 'Opening balances waiting for approval' }),
      ).toBeInTheDocument();
    });
  });

  describe('surplus appropriations', () => {
    const APPROVE = ['appropriation.approve', 'appropriation.view', 'journal.view'];
    const TITLE = 'Surplus appropriations waiting for approval';

    it('lists the newest waiting, and links to the rest', async () => {
      resolved(APPROVE);
      listAppropriations.mockResolvedValue({
        items: [appropriation({ status: 'PENDING_APPROVAL', lines: null })],
        page: { number: 0, size: 10, totalItems: 12, totalPages: 2 },
      });
      await show();
      expect(listAppropriations).toHaveBeenCalledWith({
        page: 0,
        size: 10,
        status: 'PENDING_APPROVAL',
      });
      expect(within(screen.getByRole('table', { name: TITLE })).getByRole('link')).toHaveAttribute(
        'href',
        expect.stringMatching(/^\/accounting\/appropriations\//),
      );
      expect(screen.getByRole('link', { name: 'See all 12 waiting' })).toHaveAttribute(
        'href',
        '/accounting/appropriations?status=PENDING_APPROVAL',
      );
    });

    it('says when none is waiting', async () => {
      resolved(APPROVE);
      listAppropriations.mockResolvedValue({
        items: [],
        page: { number: 0, size: 10, totalItems: 0, totalPages: 0 },
      });
      await show();
      expect(screen.getByText('No surplus appropriations are waiting.')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /See all/ })).not.toBeInTheDocument();
    });
  });

  describe('chart template', () => {
    const APPROVE = ['chart_template.approve', 'gl_account.view'];
    const TITLE = 'Chart template waiting for approval';

    it('lists the request waiting, with a link to decide it', async () => {
      resolved(APPROVE);
      listOfferedTemplates.mockResolvedValue({
        items: [{ id: 't-1', name: 'Generic SACCO chart', versionNumber: 1 }],
      });
      listAdoptions.mockResolvedValue({
        items: [
          {
            id: ROW_ID,
            templateId: 't-1',
            languageCode: 'en',
            status: 'PENDING_APPROVAL',
            createdBy: 'u-maker',
            createdAt: '2026-12-01T08:00:00Z',
          },
        ],
      });
      await show();
      expect(listAdoptions).toHaveBeenCalledWith({
        page: 0,
        size: 10,
        status: 'PENDING_APPROVAL',
      });
      const table = screen.getByRole('table', { name: TITLE });
      expect(within(table).getByRole('link', { name: 'Generic SACCO chart' })).toHaveAttribute(
        'href',
        `/accounting/accounts/templates/requests/${ROW_ID}`,
      );
      expect(within(table).getByText('Ama Accountant')).toBeInTheDocument();
    });

    it('says when none is waiting, and when the list could not be read', async () => {
      resolved(APPROVE);
      listOfferedTemplates.mockResolvedValue({ items: [] });
      listAdoptions.mockResolvedValueOnce({ items: [] });
      const { unmount } = await show();
      expect(screen.getByText('No chart template is waiting.')).toBeInTheDocument();
      unmount();
      listAdoptions.mockRejectedValueOnce(new BackendApiError(503));
      await show();
      expect(screen.queryByText('No chart template is waiting.')).not.toBeInTheDocument();
      expect(screen.getByRole('region', { name: TITLE })).toBeInTheDocument();
    });
  });

  it('is forbidden with none of the codes', async () => {
    resolved(['journal.view', 'gl_account.view']);
    await show();
    expect(screen.getByText("You don't have permission")).toBeInTheDocument();
    expect(listManualJournals).not.toHaveBeenCalled();
  });

  it('lists with status PENDING_APPROVAL and the cursor from the URL', async () => {
    resolved(['journal.approve', 'journal.view']);
    listManualJournals.mockResolvedValue({
      items: [journal(ROW_ID, 'Accrual', null)],
      nextCursor: null,
      pageSize: 20,
    });
    await show(`cursor=${ROW_ID}&trail=%5B%22%22%5D`);
    expect(listManualJournals).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'PENDING_APPROVAL', cursor: ROW_ID, size: 20 }),
    );
    expect(
      screen.getByRole('table', { name: 'Manual journals waiting for approval' }),
    ).toBeInTheDocument();
  });

  it('shows the Select Head Office hint on a Head Office row at All branches', async () => {
    resolved(['journal.approve', 'journal.view']);
    listManualJournals.mockResolvedValue({
      items: [journal(ROW_ID, 'Accrual', HEAD_OFFICE)],
      nextCursor: null,
      pageSize: 20,
    });
    await show();
    const table = screen.getByRole('table', { name: 'Manual journals waiting for approval' });
    expect(within(table).getByText('Select Head Office to approve.')).toBeInTheDocument();
  });

  it('shows only the elsewhere card for a controller', async () => {
    resolved([
      'gl_account.approve',
      'gl_account.view',
      'fiscal_period.close',
      'fiscal_period.view',
    ]);
    await show();
    expect(listManualJournals).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('heading', { name: 'Manual journals waiting for approval' }),
    ).toBeNull();
    const card = screen.getByRole('region', { name: 'Decided elsewhere' });
    expect(
      within(card).getByRole('link', { name: 'Open the chart of accounts' }),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole('link', { name: 'Open the fiscal calendar' }),
    ).toBeInTheDocument();
  });

  it('previews the newest pending tolerances, apart from the rates', async () => {
    resolved(['exchange_rate_tolerance.approve', 'exchange_rate.view']);
    listTolerances.mockResolvedValue({
      items: [
        {
          id: ROW_ID,
          currencyCode: null,
          bandBps: 50,
          maxRateAgeDays: 3,
          status: 'PENDING',
          proposedBy: 'u-maker',
          proposedAt: '2026-09-07T06:00:00Z',
          decidedBy: null,
          decidedAt: null,
          decisionReason: null,
          retiredBy: null,
          retiredAt: null,
        },
      ],
      page: { number: 0, size: 5, totalItems: 6, totalPages: 2, hasNext: true, hasPrevious: false },
    });
    await show();
    expect(listTolerances).toHaveBeenCalledWith({ status: 'PENDING', page: 0, size: 5 });
    const section = screen.getByRole('region', {
      name: 'Exchange rate tolerances waiting for approval',
    });
    expect(within(section).getByRole('link', { name: 'Default tolerance' })).toHaveAttribute(
      'href',
      `/accounting/exchange-rates/tolerances/${ROW_ID}`,
    );
    expect(within(section).getByRole('link', { name: 'View all 6 tolerances' })).toHaveAttribute(
      'href',
      '/accounting/exchange-rates/tolerances?status=PENDING',
    );
    expect(listExchangeRates).not.toHaveBeenCalled();
  });

  it('previews the newest pending rates and links to the rest', async () => {
    resolved(['exchange_rate.approve', 'exchange_rate.view']);
    listExchangeRates.mockResolvedValue({
      items: [
        {
          id: ROW_ID,
          currencyCode: 'USD',
          functionalCurrencyCode: 'KES',
          rateType: 'DAILY',
          rateDate: '07-09-2026',
          rate: '129.7500000000',
          status: 'PENDING',
          proposedBy: 'u-maker',
          proposedAt: '2026-09-07T06:00:00Z',
          decidedBy: null,
          decidedAt: null,
          decisionReason: null,
        },
      ],
      page: { number: 0, size: 5, totalItems: 7, totalPages: 2, hasNext: true, hasPrevious: false },
    });
    await show();
    expect(listExchangeRates).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'PENDING', page: 0, size: 5 }),
    );
    const section = screen.getByRole('region', { name: 'Exchange rates waiting for approval' });
    expect(
      within(section).getByRole('link', { name: 'USD daily rate for 7 Sep 2026' }),
    ).toHaveAttribute('href', `/accounting/exchange-rates/${ROW_ID}`);
    expect(within(section).getByText('Ama Accountant')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'View all 7 rates' })).toHaveAttribute(
      'href',
      '/accounting/exchange-rates?status=PENDING',
    );
    expect(listManualJournals).not.toHaveBeenCalled();
  });

  it('falls back to the first page with the note on a 400 invalid_parameter', async () => {
    resolved(['journal.approve', 'journal.view']);
    listManualJournals.mockImplementation((query: { cursor: string | null }) =>
      query.cursor !== null
        ? Promise.reject(new BackendApiError(400, { code: 'invalid_parameter' }))
        : Promise.resolve({
            items: [journal(ROW_ID, 'Accrual', null)],
            nextCursor: null,
            pageSize: 20,
          }),
    );
    await show(`cursor=${NEXT_ID}&trail=%5B%22%22%5D`);
    expect(listManualJournals).toHaveBeenCalledTimes(2);
    expect(listManualJournals).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: null }));
    expect(
      screen.getByText('That page link is no longer valid, so the first page is shown.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
