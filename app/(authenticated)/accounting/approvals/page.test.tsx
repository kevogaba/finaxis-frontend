import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import type { PendingApproval } from '@/modules/accounting/approvals/approvals-contract';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';

const mocks = vi.hoisted(() => ({
  getCurrentContextProfile: vi.fn(),
  listPendingApprovals: vi.fn(),
  resolveBranchNames: vi.fn(),
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
  redirect: vi.fn((href: string) => {
    throw new Error(`redirect:${href}`);
  }),
}));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: mocks.getCurrentContextProfile,
}));
vi.mock('@/modules/accounting/approvals/approvals-service', () => ({
  listPendingApprovals: mocks.listPendingApprovals,
}));
vi.mock('@/modules/accounting/journals/journal-service', () => ({
  resolveBranchNames: mocks.resolveBranchNames,
}));
vi.mock('@/lib/api/lookups', () => ({ getOrganisationTimeZone: () => Promise.resolve('UTC') }));
// `load` reads the request's path when a read fails.
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect: mocks.redirect,
  usePathname: () => '/accounting/approvals',
  useRouter: () => mocks.router,
  useSearchParams: () => new URLSearchParams(),
}));

const { default: ApprovalsPage } = await import('./page');

const HEAD_OFFICE = '33333333-3333-4333-8333-333333333333';
const JOURNALS = ['journal.approve', 'journal.view'];
const ACCOUNTS = ['gl_account.approve', 'gl_account.view'];

const approval = (overrides: Partial<PendingApproval> = {}): PendingApproval => ({
  type: 'MANUAL_JOURNAL',
  recordId: '11111111-1111-4111-8111-111111111111',
  parentId: null,
  label: 'Office supplies',
  submittedBy: { id: '44444444-4444-4444-8444-444444444444', displayName: 'Ama Accountant' },
  submittedAt: '2026-09-04T08:15:00Z',
  branchId: null,
  ...overrides,
});
const answer = (items: PendingApproval[], page = {}) => ({
  items,
  page: {
    number: 0,
    size: 20,
    totalItems: items.length,
    totalPages: 1,
    hasNext: false,
    hasPrevious: false,
    ...page,
  },
});

function holding(codes: string[]) {
  mocks.getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      user_id: 'u-me',
      permissions: codes,
      permission_scopes: permissionScopes(codes),
      selected_branch: null,
      branches: [],
    },
  });
}
async function show(query = '') {
  const searchParams = Promise.resolve(Object.fromEntries(new URLSearchParams(query)));
  return renderWithProviders(await ApprovalsPage({ searchParams }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolveBranchNames.mockResolvedValue(new Map([[HEAD_OFFICE, 'Head Office']]));
});

describe('accounting approvals', () => {
  it('lists every kind, each opening the record it is decided on', async () => {
    holding([...JOURNALS, ...ACCOUNTS]);
    mocks.listPendingApprovals.mockResolvedValue(
      answer([
        approval({ branchId: HEAD_OFFICE }),
        approval({
          type: 'GL_ACCOUNT',
          recordId: '22222222-2222-4222-8222-222222222222',
          label: '1000 Cash',
          submittedBy: null,
        }),
      ]),
    );
    await show();
    const row = (name: RegExp) =>
      within(screen.getByRole('table', { name: 'Waiting for approval' })).getByRole('row', {
        name,
      });
    const journal = row(/Office supplies/);
    const account = row(/1000 Cash/);
    expect(within(journal).getByRole('link', { name: 'Office supplies' })).toHaveAttribute(
      'href',
      '/accounting/manual-journals/11111111-1111-4111-8111-111111111111',
    );
    expect(journal).toHaveTextContent('Select Head Office to approve.');
    expect(journal).toHaveTextContent('Manual journal');
    expect(journal).toHaveTextContent('Ama Accountant');
    expect(within(account).getByRole('link', { name: '1000 Cash' })).toHaveAttribute(
      'href',
      '/accounting/accounts/22222222-2222-4222-8222-222222222222',
    );
    expect(account).toHaveTextContent('Someone outside the institution');
    expect(screen.getByText('2 waiting')).toBeInTheDocument();
  });

  it('shows a short id for a member without a name, who is no outsider', async () => {
    holding(JOURNALS);
    const submittedBy = { id: '44444444-4444-4444-8444-444444444444', displayName: null };
    mocks.listPendingApprovals.mockResolvedValue(answer([approval({ submittedBy })]));
    await show();
    expect(screen.getByRole('cell', { name: '44444444' })).toBeInTheDocument();
    expect(screen.queryByText('Someone outside the institution')).toBeNull();
  });

  it('filters by a kind the reader may approve, and drops any other', async () => {
    holding([...JOURNALS, ...ACCOUNTS]);
    mocks.listPendingApprovals.mockResolvedValue(answer([]));
    await show('type=GL_ACCOUNT&page=0');
    expect(mocks.listPendingApprovals).toHaveBeenLastCalledWith({
      kind: 'GL_ACCOUNT',
      page: 0,
      size: 20,
    });
    expect(
      screen.getByText('No record of this kind is waiting for your decision.'),
    ).toBeInTheDocument();
    await show('type=EXCHANGE_RATE');
    expect(mocks.listPendingApprovals).toHaveBeenLastCalledWith({ kind: null, page: 0, size: 20 });
  });

  it('offers no filter to a reader who approves one kind', async () => {
    holding(JOURNALS);
    mocks.listPendingApprovals.mockResolvedValue(answer([]));
    await show();
    expect(screen.queryByRole('combobox', { name: 'Kind' })).not.toBeInTheDocument();
    expect(screen.getByText('No record is waiting for your decision.')).toBeInTheDocument();
  });

  it('goes back to the last page when this one emptied', async () => {
    holding(JOURNALS);
    mocks.listPendingApprovals.mockResolvedValue(
      answer([], { number: 1, totalItems: 20, totalPages: 1, hasPrevious: true }),
    );
    await expect(show('type=MANUAL_JOURNAL&page=1')).rejects.toThrow(
      'redirect:/accounting/approvals?type=MANUAL_JOURNAL',
    );
  });

  it('asks nothing for a reader who may approve nothing', async () => {
    holding(['journal.view']);
    await show();
    expect(screen.getByText("You don't have permission")).toBeInTheDocument();
    expect(mocks.listPendingApprovals).not.toHaveBeenCalled();
  });

  it('shows a failed read, never an empty list', async () => {
    holding(JOURNALS);
    mocks.listPendingApprovals.mockRejectedValue(new BackendApiError(503));
    await show();
    expect(screen.queryByText('Nothing is waiting')).not.toBeInTheDocument();
    expect(screen.queryByText(/waiting$/)).not.toBeInTheDocument();
  });
});
