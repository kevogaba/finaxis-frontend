import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import { PLATFORM_USERS_DESCRIPTION } from '@/modules/platform-administration/users/account-rules';
import { renderWithProviders } from '@/test/test-utils';

// Lettered, so its upper-case form differs from it.
const U = '17000000-0000-4000-8000-0000000000a7';
const ACME = '17000000-0000-4000-8000-0000000000ac';

const {
  getCurrentContextProfile,
  listGlobalUsers,
  listInstitutionOptions,
  listPlatformUsers,
  redirect,
  url,
} = vi.hoisted(() => ({
  getCurrentContextProfile: vi.fn(),
  listGlobalUsers: vi.fn(),
  listInstitutionOptions: vi.fn(),
  listPlatformUsers: vi.fn(),
  redirect: vi.fn(),
  // The toolbar's controls read their value from the URL: a test sets it with the page's params.
  url: { search: '' },
}));

vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: (...args: unknown[]) => getCurrentContextProfile(...args) as unknown,
}));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (to: string) => redirect(to) as unknown,
  usePathname: () => '/platform-admin/users',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(url.search),
}));
// The directory is read through the global user service, never the platform organisation's members.
vi.mock('@/modules/platform-administration/users/global-user-service', () => ({
  INSTITUTION_OPTION_LIMIT: 100,
  listGlobalUsers: (...args: unknown[]) => listGlobalUsers(...args) as unknown,
  listInstitutionOptions: (...args: unknown[]) => listInstitutionOptions(...args) as unknown,
}));
vi.mock('@/modules/platform-administration/users/institution-user-service', () => ({
  listPlatformUsers: (...args: unknown[]) => listPlatformUsers(...args) as unknown,
}));

const { default: PlatformUsersPage } = await import('./page');

const ESI = {
  id: U,
  username: 'esi.mensah',
  email: 'esi.mensah@acme.example',
  displayName: 'Esi Mensah',
  userStatus: 'ACTIVE',
  createdAt: '2026-07-01T08:00:00Z',
  membershipCount: 2,
};

function userPage(
  items: readonly (typeof ESI)[],
  { number = 0, totalPages = 1, totalItems = items.length } = {},
) {
  return {
    items,
    page: { number, size: 10, totalItems, totalPages, hasNext: false, hasPrevious: number > 0 },
  };
}

function institutionPage(count = 2) {
  return {
    items: [
      { id: ACME, displayName: 'Acme SACCO' },
      { id: '00000000-0000-0000-0000-000000000000', displayName: 'Finaxis Platform' },
    ],
    page: {
      number: 0,
      size: 100,
      totalItems: count,
      totalPages: 1,
      hasNext: false,
      hasPrevious: false,
    },
  };
}

/** Programs the reads the page makes: a page (or an Error that rejects it), and the institutions
 * the filter lists (or an Error that rejects that read). */
function setup(
  list: ReturnType<typeof userPage> | Error = userPage([ESI]),
  institutions: ReturnType<typeof institutionPage> | Error = institutionPage(),
  scopes: readonly { code: string; scope: string; branch_ids?: string[] }[] = [
    { code: 'user.view', scope: 'TENANT' },
    { code: 'tenant.view', scope: 'TENANT' },
  ],
) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: { permissions: scopes.map((entry) => entry.code), permission_scopes: scopes },
  });
  if (list instanceof Error) listGlobalUsers.mockRejectedValue(list);
  else listGlobalUsers.mockResolvedValue(list);
  if (institutions instanceof Error) listInstitutionOptions.mockRejectedValue(institutions);
  else listInstitutionOptions.mockResolvedValue(institutions);
}

async function show(searchParams: Record<string, string | string[] | undefined> = {}) {
  const element = await PlatformUsersPage({ searchParams: Promise.resolve(searchParams) });
  return renderWithProviders(element);
}

/** The page's own header: the eyebrow, the only h1 and the description, in every state. */
function expectHeader() {
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeVisible();
  expect(screen.getByText('Platform administration')).toBeVisible();
  expect(screen.getByText(PLATFORM_USERS_DESCRIPTION)).toBeVisible();
}

/** What a failed read must never look like: a toolbar, a count, a table or the empty copy. */
function expectNoListOrAbsence() {
  expect(screen.queryByText('No users')).toBeNull();
  expect(screen.queryByText(/^0 users?$/)).toBeNull();
  expect(screen.queryByText('No accounts have been created yet.')).toBeNull();
  expect(screen.queryByText('No users match these filters.')).toBeNull();
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.queryByRole('region', { name: 'Users table' })).toBeNull();
}

beforeEach(() => {
  vi.resetAllMocks();
  url.search = '';
  redirect.mockImplementation((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  });
});

describe('PlatformUsersPage: the list', () => {
  it('lists every account, each linking to its record, with its institution count', async () => {
    setup();

    await show();

    expectHeader();
    const table = screen.getByRole('table', { name: 'Users' });
    expect(within(table).getByRole('link', { name: 'Esi Mensah' })).toHaveAttribute(
      'href',
      `/platform-admin/users/${U}`,
    );
    expect(within(table).getByText('esi.mensah@acme.example')).toBeVisible();
    expect(within(table).getByText('Active')).toBeVisible();
    expect(within(table).getByRole('cell', { name: '2' })).toBeVisible();
    expect(listGlobalUsers).toHaveBeenCalledWith(
      expect.objectContaining({ page: 0, sort: { by: 'createdAt', dir: 'DESC' } }),
    );
    // Never the platform organisation's own members: that read is the overview's count.
    expect(listPlatformUsers).not.toHaveBeenCalled();
    // Account actions live on the record, never on the list.
    expect(screen.queryByRole('button', { name: /account/i })).toBeNull();
  });

  it('keeps one region "Users table" (and one table "Users"), a landmark name nothing else has', async () => {
    setup();

    await show();

    expect(screen.getAllByRole('region', { name: 'Users table' })).toHaveLength(1);
    expect(screen.getAllByRole('region')).toHaveLength(1);
    expect(screen.getAllByRole('table', { name: 'Users' })).toHaveLength(1);
  });

  it('offers search, account status and institution filters, and counts from the total', async () => {
    setup(userPage([ESI], { totalItems: 25, totalPages: 3 }));

    await show();

    expect(screen.getByRole('searchbox', { name: 'Search' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Account status' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Institution' })).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Membership' })).toBeNull();
    expect(screen.getByText('25 users')).toBeVisible();
  });

  it('counts one user in the singular', async () => {
    setup();

    await show();

    expect(screen.getByText('1 user')).toBeVisible();
  });

  it('sorts by every header but the count, as links that reset the page', async () => {
    setup();

    await show({ q: 'esi', page: '1' });

    for (const [name, field] of [
      ['User', 'displayName'],
      ['Email', 'email'],
      ['Account', 'userStatus'],
      ['Created (UTC)', 'createdAt'],
    ]) {
      const link = screen.getByRole('link', { name });
      const target = new URL(link.getAttribute('href') ?? '', 'http://localhost');
      expect(target.pathname).toBe('/platform-admin/users');
      expect(target.searchParams.get('sortBy')).toBe(field);
      expect(target.searchParams.get('q')).toBe('esi');
      expect(target.searchParams.has('page')).toBe(false);
    }
    expect(screen.queryByRole('link', { name: 'Institutions' })).toBeNull();
  });

  it('sends the URL filters, parsed, through to the read', async () => {
    setup();

    await show({
      q: '  esi  ',
      userStatus: 'SUSPENDED',
      organisationId: ACME,
      sortBy: 'email',
      sortDir: 'DESC',
      page: '2',
      size: '20',
    });

    expect(listGlobalUsers).toHaveBeenCalledWith({
      q: 'esi',
      userStatus: 'SUSPENDED',
      organisationId: ACME,
      sort: { by: 'email', dir: 'DESC' },
      page: 2,
      size: 20,
    });
  });

  it('drops a status, institution and sort the directory does not know, rather than sending them', async () => {
    setup();

    await show({ userStatus: 'BOGUS', organisationId: 'not-a-uuid', sortBy: 'password' });

    const sent = listGlobalUsers.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(sent).not.toHaveProperty('userStatus');
    expect(sent).not.toHaveProperty('organisationId');
    expect(sent).toHaveProperty('sort', { by: 'createdAt', dir: 'DESC' });
  });

  it("redirects a page past the end to the list's own last page, keeping the filters", async () => {
    setup(userPage([ESI], { number: 4, totalPages: 2, totalItems: 11 }));

    await expect(show({ page: '4', q: 'esi' })).rejects.toThrow(/^NEXT_REDIRECT:/);

    const target = new URL(
      (redirect.mock.calls[0]?.[0] as string | undefined) ?? '',
      'http://localhost',
    );
    expect(target.pathname).toBe('/platform-admin/users');
    expect(target.searchParams.get('page')).toBe('1');
    expect(target.searchParams.get('q')).toBe('esi');
  });

  it('drops the page parameter when the last page is the first', async () => {
    setup(userPage([ESI], { number: 3, totalPages: 1, totalItems: 1 }));

    await expect(show({ page: '3' })).rejects.toThrow(/^NEXT_REDIRECT:/);

    const target = new URL(
      (redirect.mock.calls[0]?.[0] as string | undefined) ?? '',
      'http://localhost',
    );
    expect(target.pathname).toBe('/platform-admin/users');
    expect(target.searchParams.has('page')).toBe(false);
  });
});

describe('PlatformUsersPage: the Institution filter', () => {
  it('reads one page of institutions by name, and says so when there are more', async () => {
    setup(userPage([ESI]), institutionPage(250));

    await show();

    expect(listInstitutionOptions).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText('The Institution filter lists the first 100 institutions by name.'),
    ).toBeVisible();
  });

  it('says nothing when every institution is listed', async () => {
    setup();

    await show();

    expect(screen.queryByText(/lists the first/)).toBeNull();
  });

  it('makes no institutions request, and shows no filter, without tenant.view', async () => {
    // `user.view` alone: GET /platform/tenants would be a 403 the platform audits as a denial.
    setup(userPage([ESI]), institutionPage(), [{ code: 'user.view', scope: 'TENANT' }]);

    await show();

    expect(listInstitutionOptions).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Esi Mensah' })).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Institution' })).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Account status' })).toBeVisible();
    expect(screen.queryByText(/couldn't be loaded/)).toBeNull();
  });

  it('drops an institution from the URL, with no filter and no request, without tenant.view', async () => {
    setup(userPage([ESI]), institutionPage(), [{ code: 'user.view', scope: 'TENANT' }]);
    url.search = `organisationId=${ACME}`;

    await show({ organisationId: ACME });

    expect(listInstitutionOptions).not.toHaveBeenCalled();
    expect(listGlobalUsers.mock.calls[0]?.[0]).not.toHaveProperty('organisationId');
    expect(screen.queryByRole('combobox', { name: 'Institution' })).toBeNull();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('makes no institutions request when tenant.view is held only through a branch', async () => {
    setup(userPage([ESI]), institutionPage(), [
      { code: 'user.view', scope: 'TENANT' },
      { code: 'tenant.view', scope: 'BRANCH', branch_ids: ['b1'] },
    ]);

    await show();

    expect(listInstitutionOptions).not.toHaveBeenCalled();
    expect(screen.queryByRole('combobox', { name: 'Institution' })).toBeNull();
  });

  it('says the filter could not be loaded, with its reference, when the read fails', async () => {
    setup(userPage([ESI]), new BackendApiError(503, { requestId: 'req-i' }));

    await show();

    expect(screen.getByRole('link', { name: 'Esi Mensah' })).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Institution' })).toBeNull();
    expect(
      screen.getByText(/The Institution filter couldn't be loaded\. Reference: req-i/),
    ).toBeVisible();
  });

  it('redirects an upper-case institution id to its lower-case form, keeping the rest', async () => {
    setup();

    await expect(show({ organisationId: ACME.toUpperCase(), q: 'esi' })).rejects.toThrow(
      /^NEXT_REDIRECT:/,
    );

    const target = new URL(
      (redirect.mock.calls[0]?.[0] as string | undefined) ?? '',
      'http://localhost',
    );
    expect(target.pathname).toBe('/platform-admin/users');
    expect(target.searchParams.get('organisationId')).toBe(ACME);
    expect(target.searchParams.get('q')).toBe('esi');
  });

  it('does not redirect a lower-case institution id', async () => {
    setup();

    await show({ organisationId: ACME });

    expect(redirect).not.toHaveBeenCalled();
    expect(listGlobalUsers).toHaveBeenCalledWith(expect.objectContaining({ organisationId: ACME }));
  });

  it('keeps an institution from the URL selectable even past the first page', async () => {
    setup(userPage([ESI]), institutionPage());

    const organisationId = '17000000-0000-4000-8000-0000000000ee';
    url.search = `organisationId=${organisationId}`;

    await show({ organisationId });

    expect(screen.getByRole('combobox', { name: 'Institution' })).toHaveTextContent(
      'Selected institution',
    );
  });
});

describe('PlatformUsersPage: failures and empty states', () => {
  it('shows the permission state on a 403, with the header and no list', async () => {
    setup(new BackendApiError(403, { code: 'forbidden' }));

    await show();

    expectHeader();
    expect(screen.getByText("You don't have permission")).toBeVisible();
    expect(screen.queryByText('Something went wrong')).toBeNull();
    expect(screen.queryByText(/Reference:/)).toBeNull();
    expectNoListOrAbsence();
  });

  it('shows the error state, with its reference, on any other failure, and never a count or an empty list', async () => {
    setup(new BackendApiError(503, { requestId: 'req-u' }));

    await show();

    expectHeader();
    expect(screen.getByText('Something went wrong')).toBeVisible();
    expect(screen.getByText('Reference: req-u')).toBeVisible();
    expect(screen.queryByText("You don't have permission")).toBeNull();
    // A failed read is never "no users" (rule 9).
    expectNoListOrAbsence();
  });

  it.each([
    ['no filter', {}, 'No accounts have been created yet.'],
    ['an account status', { userStatus: 'SUSPENDED' }, 'No users match these filters.'],
    ['an institution', { organisationId: ACME }, 'No users match these filters.'],
    ['a search', { q: 'zzz' }, 'No users match these filters.'],
  ])('words the empty state by its filters: %s', async (_label, searchParams, description) => {
    setup(userPage([]));

    await show(searchParams);

    expectHeader();
    expect(screen.getByText('No users')).toBeVisible();
    expect(screen.getByText(description)).toBeVisible();
    expect(screen.getByText('0 users')).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
  });

  // Rule 21: the read is settled with load(), so a lost session or a stale context redirects
  // instead of rendering a failure.
  it.each([
    ['a 401', new BackendApiError(401), '/login?reason=session_expired'],
    [
      'a stale context',
      new BackendApiError(403, { code: 'invalid_active_tenant_context' }),
      '/select-context',
    ],
  ])('redirects, rendering nothing, when the read fails with %s', async (_n, failure, to) => {
    setup(failure);

    await expect(show()).rejects.toThrow(`NEXT_REDIRECT:${to}`);

    expect(redirect).toHaveBeenCalledTimes(1);
  });
});
