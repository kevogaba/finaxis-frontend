import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type { GlAccount } from '@/modules/accounting/chart/chart-contract';

const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));

const listGlAccounts = vi.fn();
vi.mock('@/modules/accounting/chart/chart-service', () => ({
  listGlAccounts: (query: unknown) => listGlAccounts(query) as unknown,
}));

vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('UTC'),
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
    usePathname: () => '/accounting/accounts',
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(search.value),
  };
});

const { default: ChartPage } = await import('./page');

function account(code: string, id: string, overrides: Partial<GlAccount> = {}): GlAccount {
  return {
    id,
    code,
    name: `Account ${code}`,
    accountClass: 'ASSET',
    usage: 'POSTABLE',
    status: 'ACTIVE',
    normalBalance: 'DEBIT',
    parentAccountId: null,
    description: null,
    isContraAccount: false,
    manualPostingAllowed: true,
    isControlAccount: false,
    controlSubledgerKind: null,
    currencyCode: 'KES',
    designation: null,
    balanceWatch: null,
    isMonetary: true,
    statusReason: null,
    rowVersion: 1,
    ...overrides,
  };
}

const FIRST_PAGE = [
  account('1000', '11111111-1111-4111-8111-111111111111'),
  account('1100', '22222222-2222-4222-8222-222222222222'),
];

function resolved(codes: string[]) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: { permissions: codes, permission_scopes: permissionScopes(codes) },
    context: { module: { id: 'administration', name: 'Administration' } },
  });
}

function page(
  items: GlAccount[],
  nextCursor: string | null,
): { items: GlAccount[]; nextCursor: string | null; pageSize: number } {
  return { items, nextCursor, pageSize: 20 };
}

async function show(query = '') {
  const params = Promise.resolve(Object.fromEntries(new URLSearchParams(query)));
  search.value = query;
  return renderWithProviders(<>{await ChartPage({ searchParams: params })}</>);
}

const VIEW = ['gl_account.view'];
const CREATOR = ['gl_account.view', 'gl_account.create'];

beforeEach(() => {
  vi.clearAllMocks();
  push.mockReset();
  search.value = '';
  listGlAccounts.mockReset();
});

describe('Chart of accounts page', () => {
  it('has exactly one h1, Chart of accounts', async () => {
    resolved(VIEW);
    listGlAccounts.mockResolvedValue(page(FIRST_PAGE, '1100'));
    await show();
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Chart of accounts');
  });

  it('reads the first page of 20 with no control filter, and lists its rows', async () => {
    resolved(VIEW);
    listGlAccounts.mockResolvedValue(page(FIRST_PAGE, '1100'));
    await show();
    expect(listGlAccounts).toHaveBeenCalledWith(
      expect.objectContaining({ cursor: null, size: 20, control: null, trail: [] }),
    );
    const table = screen.getByRole('table', { name: 'Chart of accounts' });
    expect(within(table).getByRole('link', { name: '1000' })).toHaveAttribute(
      'href',
      '/accounting/accounts/11111111-1111-4111-8111-111111111111',
    );
    expect(within(table).getByRole('link', { name: '1100' })).toBeInTheDocument();
  });

  it('shows the pagination bar with Next enabled when the page has a next cursor', async () => {
    resolved(VIEW);
    listGlAccounts.mockResolvedValue(page(FIRST_PAGE, '1100'));
    await show();
    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(nav).getByText('Showing 2')).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Next page' })).toBeEnabled();
    expect(within(nav).getByRole('button', { name: 'Previous page' })).toBeDisabled();
  });

  it('passes the control filter to the read and offers it in the toolbar', async () => {
    resolved(VIEW);
    listGlAccounts.mockResolvedValue(
      page(
        [account('1000', '11111111-1111-4111-8111-111111111111', { isControlAccount: true })],
        null,
      ),
    );
    await show('control=true');
    expect(listGlAccounts).toHaveBeenCalledWith(expect.objectContaining({ control: true }));
  });

  it('shows the first page with a note when the trail is malformed', async () => {
    resolved(VIEW);
    listGlAccounts.mockResolvedValue(page(FIRST_PAGE, '1100'));
    await show('cursor=1000&trail=not-json');
    expect(listGlAccounts).toHaveBeenCalledTimes(1);
    expect(listGlAccounts).toHaveBeenCalledWith(
      expect.objectContaining({ cursor: null, trail: [] }),
    );
    expect(
      screen.getByText('That page link is no longer valid, so the first page is shown.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('re-reads the first page with a note when the backend refuses the cursor (400 invalid_parameter)', async () => {
    resolved(VIEW);
    listGlAccounts.mockImplementation((query: { cursor: string | null }) =>
      query.cursor !== null
        ? Promise.reject(new BackendApiError(400, { code: 'invalid_parameter' }))
        : Promise.resolve(page(FIRST_PAGE, '1100')),
    );
    await show('cursor=%25%25bad&trail=%5B%22%22%5D');
    expect(listGlAccounts).toHaveBeenCalledTimes(2);
    expect(listGlAccounts).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: null }));
    expect(
      screen.getByText('That page link is no longer valid, so the first page is shown.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '1000' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a forbidden state, and does not read the chart, to a holder of fiscal codes only', async () => {
    resolved(['fiscal_period.view']);
    await show();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Chart of accounts');
    expect(screen.getByText("You don't have access to the chart of accounts")).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(listGlAccounts).not.toHaveBeenCalled();
  });

  it('shows the error state, not a note, for a failure other than a refused cursor', async () => {
    resolved(VIEW);
    listGlAccounts.mockRejectedValue(new BackendApiError(500, { requestId: 'req-1' }));
    await show();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(
      screen.queryByText('That page link is no longer valid, so the first page is shown.'),
    ).toBeNull();
  });

  it('treats an empty page with a cursor and no next cursor as the end of the list', async () => {
    resolved(VIEW);
    listGlAccounts.mockResolvedValue(page([], null));
    await show('cursor=1100&trail=%5B%22%22%5D');
    expect(screen.getByText('No more accounts.')).toBeInTheDocument();
    expect(screen.queryByText('No accounts yet')).toBeNull();
    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(nav).getByRole('button', { name: 'Next page' })).toBeDisabled();
    expect(within(nav).getByRole('button', { name: 'Previous page' })).toBeEnabled();
  });

  it('shows No accounts yet with a New account link to a holder who may create one', async () => {
    resolved(CREATOR);
    listGlAccounts.mockResolvedValue(page([], null));
    await show();
    expect(screen.getByText('No accounts yet')).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: 'New account' });
    expect(links.length).toBeGreaterThan(0);
    expect(links[0]).toHaveAttribute('href', '/accounting/accounts/new');
  });

  it('shows No accounts yet without a New account link to a view-only holder', async () => {
    resolved(VIEW);
    listGlAccounts.mockResolvedValue(page([], null));
    await show();
    expect(screen.getByText('No accounts yet')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New account' })).toBeNull();
  });

  it('says no account matches when the control filter empties the first page', async () => {
    resolved(VIEW);
    listGlAccounts.mockResolvedValue(page([], null));
    await show('control=false');
    expect(screen.getByText('No accounts match this filter.')).toBeInTheDocument();
    expect(screen.queryByText('No accounts yet')).toBeNull();
  });
});
