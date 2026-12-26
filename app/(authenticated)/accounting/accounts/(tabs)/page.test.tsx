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

const { push, router, search, pathname } = vi.hoisted(() => {
  const push = vi.fn();
  return {
    push,
    router: { push, replace: vi.fn(), refresh: vi.fn() },
    search: { value: '' },
    pathname: { value: '/accounting/accounts' },
  };
});
vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return {
    ...actual,
    usePathname: () => pathname.value,
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(search.value),
  };
});

const { default: ChartTabsLayout } = await import('./layout');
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
    createdBy: null,
    submittedBy: null,
    approvedBy: null,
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
  return renderWithProviders(
    await ChartTabsLayout({ children: await ChartPage({ searchParams: params }) }),
  );
}

const VIEW = ['gl_account.view'];
const CREATOR = ['gl_account.view', 'gl_account.create'];

beforeEach(() => {
  vi.clearAllMocks();
  push.mockReset();
  search.value = '';
  pathname.value = '/accounting/accounts';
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
    expect(within(nav).getByText('1–2 of more than 2')).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Go to next page' })).toBeEnabled();
    expect(within(nav).getByRole('button', { name: 'Go to previous page' })).toBeDisabled();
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

  it('searches, and says when nothing matches', async () => {
    resolved(CREATOR);
    listGlAccounts.mockResolvedValue(page([], null));
    await show('q=petty');
    expect(listGlAccounts).toHaveBeenCalledWith(expect.objectContaining({ search: 'petty' }));
    expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveValue('petty');
    expect(screen.getByText('No accounts match')).toBeInTheDocument();
    expect(screen.queryByText('Start from a template')).not.toBeInTheDocument();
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
    expect(within(nav).getByRole('button', { name: 'Go to next page' })).toBeDisabled();
    expect(within(nav).getByRole('button', { name: 'Go to previous page' })).toBeEnabled();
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

  it('points an empty chart to the templates for someone who may request one', async () => {
    resolved([...CREATOR, 'chart_template.adopt']);
    listGlAccounts.mockResolvedValue(page([], null));
    const { unmount } = await show();
    expect(screen.getByRole('link', { name: 'Start from a template' })).toHaveAttribute(
      'href',
      '/accounting/accounts/templates',
    );
    unmount();
    resolved(CREATOR);
    await show();
    expect(screen.queryByRole('link', { name: 'Start from a template' })).toBeNull();
  });

  it('says no account matches when the control filter empties the first page', async () => {
    resolved(VIEW);
    listGlAccounts.mockResolvedValue(page([], null));
    await show('control=false');
    expect(screen.getByText('No accounts match')).toBeInTheDocument();
    expect(screen.queryByText('No accounts yet')).toBeNull();
  });
});

describe('Chart of accounts tabs', () => {
  const THRESHOLDS = '/accounting/accounts/balance-watch';
  const layout = async () => renderWithProviders(await ChartTabsLayout({ children: null }));
  const tabs = () => screen.queryAllByRole('tab').map((tab) => tab.textContent);

  it('shows the four tabs to someone who may read them', async () => {
    resolved(VIEW);
    await layout();
    expect(tabs()).toEqual(['Accounts', 'Unclassified accounts', 'Balance watch', 'Templates']);
  });

  it('shows no tab without gl_account.view', async () => {
    resolved(['fiscal_period.view']);
    await layout();
    expect(tabs()).toEqual([]);
  });

  it('shows the action of the open tab, and only to someone who may take it', async () => {
    resolved([...CREATOR, 'balance_watch_threshold.propose']);
    pathname.value = THRESHOLDS;
    const { unmount } = await layout();
    expect(screen.getByRole('link', { name: 'Propose threshold' })).toHaveAttribute(
      'href',
      `${THRESHOLDS}/new`,
    );
    expect(screen.queryByRole('link', { name: 'New account' })).toBeNull();
    unmount();
    resolved(CREATOR);
    await layout();
    expect(screen.queryByRole('link', { name: 'Propose threshold' })).toBeNull();
  });
});
