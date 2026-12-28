import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import type { MappingSet } from '@/modules/accounting/mapping-sets/mapping-contract';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';

const {
  getCurrentContextProfile,
  listMappingSets,
  getMappingSet,
  listMappings,
  mappedAccounts,
  mappingAccountOptions,
  redirect,
  notFound,
} = vi.hoisted(() => ({
  getCurrentContextProfile: vi.fn(),
  listMappingSets: vi.fn(),
  getMappingSet: vi.fn(),
  listMappings: vi.fn(),
  mappedAccounts: vi.fn(),
  mappingAccountOptions: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  }),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile }));
vi.mock('@/modules/accounting/mapping-sets/mapping-service', () => ({
  listMappingSets,
  getMappingSet,
  listMappings,
  mappedAccounts,
  mappingAccountOptions,
}));
vi.mock('@/modules/accounting/mapping-sets/mapping-actions', () => ({
  createMappingSetAction: vi.fn(),
  amendMappingSetAction: vi.fn(),
  transitionMappingSetAction: vi.fn(),
}));
vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('Africa/Nairobi'),
  resolveUserNames: () => Promise.resolve(new Map()),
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
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect,
  notFound,
  usePathname: () => '/accounting/mapping-sets',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const { default: ListPage } = await import('./page');
const { default: NewPage } = await import('./new/page');
const { default: RecordPage } = await import('./[setId]/page');
const { default: EditPage } = await import('./[setId]/edit/page');

const ID = '11111111-1111-4111-8111-111111111111';
const CASH = '22222222-2222-4222-8222-222222222222';
const VIEW = ['account_mapping.view'];
const PROPOSE = [...VIEW, 'gl_account.view', 'account_mapping.propose'];
const APPROVE = [...VIEW, 'gl_account.view', 'account_mapping.approve'];

const set = (overrides: Partial<MappingSet> = {}): MappingSet => ({
  id: ID,
  code: 'KE-1',
  name: 'Kenya loans',
  description: null,
  status: 'DRAFT',
  statusReason: null,
  createdBy: 'maker',
  submittedBy: null,
  submittedAt: null,
  decidedBy: null,
  decidedAt: null,
  retiredBy: null,
  retiredAt: null,
  rowVersion: 0,
  ...overrides,
});

function signIn(codes: string[], userId = 'maker') {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: { user_id: userId, permissions: codes, permission_scopes: permissionScopes(codes) },
    context: { organization: { id: 'org' } },
  });
}

const pageOf = (items: MappingSet[], totalItems = items.length, totalPages = 1) => ({
  items,
  page: { number: 0, size: 20, totalItems, totalPages, hasNext: false, hasPrevious: false },
});
const showList = async (query: Record<string, string> = {}) =>
  renderWithProviders(<>{await ListPage({ searchParams: Promise.resolve(query) })}</>);
const showRecord = async (setId = ID) =>
  renderWithProviders(<>{await RecordPage({ params: Promise.resolve({ setId }) })}</>);

beforeEach(() => {
  vi.clearAllMocks();
  getMappingSet.mockResolvedValue(set());
  listMappings.mockResolvedValue([
    { role: 'CASH', accountId: CASH, accountCode: '1000-2.2', accountName: 'Till' },
  ]);
  const cash = {
    id: CASH,
    code: '1000-2.2',
    name: 'Till',
    currencyCode: 'KES',
    accountClass: 'ASSET',
    isControlAccount: false,
    usable: true,
  };
  mappedAccounts.mockResolvedValue(new Map([[CASH, cash]]));
  mappingAccountOptions.mockResolvedValue({
    ok: true,
    value: { accounts: [cash], truncated: false },
  });
});

describe('mapping sets list', () => {
  it('lists the sets, and offers New only to a preparer', async () => {
    signIn(PROPOSE);
    listMappingSets.mockResolvedValue(pageOf([set()]));
    const { unmount } = await showList();
    expect(screen.getByRole('link', { name: 'New mapping set' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'KE-1' })).toHaveAttribute(
      'href',
      `/accounting/mapping-sets/${ID}`,
    );
    unmount();
    signIn(VIEW);
    await showList();
    expect(screen.queryByRole('link', { name: 'New mapping set' })).toBeNull();
  });

  it('refuses a reader without the permission before any read', async () => {
    signIn(['gl_account.view']);
    await showList();
    expect(screen.getByText(/don't have permission/i)).toBeInTheDocument();
    expect(listMappingSets).not.toHaveBeenCalled();
  });

  it('tells no sets apart from no matches', async () => {
    signIn(VIEW);
    listMappingSets.mockResolvedValue(pageOf([], 0, 0));
    const { unmount } = await showList();
    expect(screen.getByText('No mapping sets yet')).toBeVisible();
    unmount();
    await showList({ status: 'RETIRED' });
    expect(screen.getByText('No mapping sets with this status')).toBeVisible();
  });

  it('goes back to the first page when the platform refuses the page', async () => {
    signIn(VIEW);
    listMappingSets.mockRejectedValue(
      new BackendApiError(422, { code: 'accounting.history_page_invalid' }),
    );
    await expect(showList({ page: '3', status: 'DRAFT' })).rejects.toThrow(
      'NEXT_REDIRECT /accounting/mapping-sets?status=DRAFT',
    );
  });
});

describe('mapping set record', () => {
  it('shows all 24 roles, with the ones left out', async () => {
    signIn(PROPOSE);
    await showRecord();
    const table = screen.getByRole('table', { name: 'Accounts by role' });
    expect(within(table).getAllByRole('row')).toHaveLength(25);
    expect(within(table).getByRole('link', { name: /1000-2.2/ })).toBeVisible();
    expect(within(table).getAllByText('No account')).toHaveLength(23);
    expect(screen.getByRole('button', { name: 'Submit for approval' })).toBeEnabled();
  });

  it("says that an approved set can't be changed and offers a copy", async () => {
    signIn(PROPOSE);
    getMappingSet.mockResolvedValue(set({ status: 'APPROVED', decidedBy: 'checker' }));
    await showRecord();
    expect(screen.getByText(/It can't be changed: to correct it, copy it/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Copy to a new set' })).toBeVisible();
  });

  it("offers no approval, and says why, when the set's accounts can't be read", async () => {
    signIn(APPROVE, 'checker');
    getMappingSet.mockResolvedValue(set({ status: 'PENDING_APPROVAL', submittedBy: 'maker' }));
    listMappings.mockRejectedValue(new BackendApiError(500));
    await showRecord();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Return to draft' })).toBeVisible();
    expect(screen.getByText(/couldn't read this set's accounts/)).toBeVisible();
  });

  it('answers a malformed or unknown id with not found', async () => {
    signIn(VIEW);
    await expect(showRecord('nope')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(getMappingSet).not.toHaveBeenCalled();
    getMappingSet.mockRejectedValue(
      new BackendApiError(404, { code: 'accounting.mapping_set_not_found' }),
    );
    await expect(showRecord()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('never reads the chart for a reader who may not', async () => {
    signIn(VIEW);
    await showRecord();
    expect(mappedAccounts).not.toHaveBeenCalled();
  });
});

describe('mapping set forms', () => {
  it('starts a copy with the name and accounts, and no code', async () => {
    signIn(PROPOSE);
    renderWithProviders(<>{await NewPage({ searchParams: Promise.resolve({ from: ID }) })}</>);
    expect(screen.getByRole('textbox', { name: 'Code' })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Kenya loans');
    expect(screen.getByText(/Copied from KE-1/)).toBeVisible();
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox', { name: 'Code' }), 'KE-2');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('combobox', { name: 'Cash' })).toHaveValue(
      '1000-2.2 · Till (KES)',
    );
  });

  it('refuses a new set without the permission', async () => {
    signIn(VIEW);
    renderWithProviders(<>{await NewPage({ searchParams: Promise.resolve({}) })}</>);
    expect(screen.queryByRole('textbox', { name: 'Code' })).toBeNull();
    expect(mappingAccountOptions).not.toHaveBeenCalled();
  });

  const showEdit = async () =>
    renderWithProviders(<>{await EditPage({ params: Promise.resolve({ setId: ID }) })}</>);

  it('opens a draft for its author only, and never an approved set', async () => {
    signIn(PROPOSE);
    let view = await showEdit();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
    view.unmount();
    signIn(PROPOSE, 'other');
    view = await showEdit();
    expect(screen.getByText(/Only the person who created this draft/)).toBeVisible();
    view.unmount();
    signIn(PROPOSE);
    getMappingSet.mockResolvedValue(set({ status: 'APPROVED' }));
    await showEdit();
    expect(screen.getByText(/Only a draft can be changed/)).toBeVisible();
  });
});
