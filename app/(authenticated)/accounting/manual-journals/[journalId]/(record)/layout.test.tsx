import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type { ManualJournal } from '@/modules/accounting/journals/journal-contract';

const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));

const getManualJournal = vi.fn();
const resolveBranchNames = vi.fn();
vi.mock('@/modules/accounting/journals/journal-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/accounting/journals/journal-service')>()),
  getManualJournal: (id: string) => getManualJournal(id) as unknown,
  resolveBranchNames: (ids: unknown, profile: unknown) =>
    resolveBranchNames(ids, profile) as unknown,
}));

// The chart is read only by the Details and Revisions pages; the layout must never reach it.
const listGlAccounts = vi.fn();
const getGlAccount = vi.fn();
vi.mock('@/modules/accounting/chart/chart-service', () => ({
  listGlAccounts: (query: unknown) => listGlAccounts(query) as unknown,
  getGlAccount: (id: string) => getGlAccount(id) as unknown,
}));

vi.mock('@/modules/administration/business-date/business-date-service', () => ({
  getBusinessDate: () => Promise.resolve({ date: '07-09-2026', status: 'OPEN' }),
}));

vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('Africa/Nairobi'),
  getBranchIndex: () => Promise.resolve(new Map()),
}));

// The real `load()` reaches for `next/headers`; this keeps its contract without the request scope.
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

vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return {
    ...actual,
    notFound: () => {
      throw new Error('NEXT_NOT_FOUND');
    },
    usePathname: () => '/accounting/manual-journals',
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
    useSearchParams: () => new URLSearchParams(),
  };
});

const { default: RecordLayout } = await import('./layout');

const JOURNAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b6a';
const HEAD_OFFICE = '0196c8a3-0000-7000-8000-00000000000a';
const ALL_CHART = ['journal.view', 'journal.create_manual', 'journal.approve', 'gl_account.view'];

function journal(overrides: Partial<ManualJournal>): ManualJournal {
  return {
    id: JOURNAL_ID,
    status: 'DRAFT',
    title: 'Accrual for July',
    narrative: '',
    externalReference: null,
    branchId: null,
    transactionDate: '07-09-2026',
    valueDate: null,
    postingDate: null,
    statusReason: null,
    journalEntryId: null,
    rowVersion: 1,
    // A draft is the caller's own; anything later was made by someone else.
    createdBy:
      (overrides.status ?? 'DRAFT') === 'DRAFT'
        ? { id: 'me-1', displayName: 'Amina Otieno' }
        : { id: 'someone-1', displayName: 'Brian Mwangi' },
    submittedBy: null,
    approvedBy: null,
    functionalCurrencyCode: 'KES',
    lines: [],
    ...overrides,
  };
}

function resolved(
  codes: string[],
  branchOnly: string[] = [],
  branch: { id: string; name: string } | null = null,
) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      user_id: 'me-1',
      permissions: codes,
      permission_scopes: permissionScopes(codes, branchOnly),
      selected_branch: branch,
      branches: [],
    },
    context: { organization: { id: 'org-1', name: 'Greenfield' }, branch },
  });
}

async function render(journalId = JOURNAL_ID) {
  const ui = await RecordLayout({
    children: <p>Record body</p>,
    params: Promise.resolve({ journalId }),
  });
  renderWithProviders(ui);
}

describe('manual journal record layout', () => {
  beforeEach(() => {
    getCurrentContextProfile.mockReset();
    getManualJournal.mockReset();
    resolveBranchNames.mockReset();
    resolveBranchNames.mockResolvedValue(new Map());
    listGlAccounts.mockReset();
    getGlAccount.mockReset();
  });

  it('calls notFound for a non-UUID id', async () => {
    resolved(ALL_CHART);
    await expect(
      RecordLayout({ children: null, params: Promise.resolve({ journalId: 'not-a-uuid' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    expect(getManualJournal).not.toHaveBeenCalled();
  });

  it('calls notFound for manual_journal_not_found', async () => {
    resolved(ALL_CHART);
    getManualJournal.mockRejectedValue(
      new BackendApiError(404, { code: 'accounting.manual_journal_not_found' }),
    );
    await expect(
      RecordLayout({ children: null, params: Promise.resolve({ journalId: JOURNAL_ID }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('offers no Approve at All branches for a Head Office journal, and says which branch to select', async () => {
    resolved(ALL_CHART, [], null);
    getManualJournal.mockResolvedValue(
      journal({ status: 'PENDING_APPROVAL', branchId: HEAD_OFFICE, postingDate: '07-09-2026' }),
    );
    resolveBranchNames.mockResolvedValue(new Map([[HEAD_OFFICE, 'Head Office']]));
    await render();

    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeEnabled();
    expect(
      screen.getByText('This journal belongs to Head Office. Select Head Office to approve it.'),
    ).toBeInTheDocument();
  });

  it('names an unresolved branch by its short id, as the header does, not as "a branch" (R4)', async () => {
    resolved(ALL_CHART, [], null);
    getManualJournal.mockResolvedValue(
      journal({ status: 'PENDING_APPROVAL', branchId: HEAD_OFFICE, postingDate: '07-09-2026' }),
    );
    resolveBranchNames.mockResolvedValue(new Map());
    await render();

    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeEnabled();
    expect(
      screen.getByText(
        `This journal belongs to Branch ${HEAD_OFFICE.slice(0, 8)}. Select Branch ${HEAD_OFFICE.slice(0, 8)} to approve it.`,
      ),
    ).toBeInTheDocument();
  });

  it('offers Approve from the journal’s own branch, and a null-branch journal from anywhere', async () => {
    resolved(ALL_CHART, [], { id: HEAD_OFFICE, name: 'Head Office' });
    getManualJournal.mockResolvedValue(
      journal({ status: 'PENDING_APPROVAL', branchId: HEAD_OFFICE, postingDate: '07-09-2026' }),
    );
    resolveBranchNames.mockResolvedValue(new Map([[HEAD_OFFICE, 'Head Office']]));
    const { unmount } = renderWithProviders(
      await RecordLayout({ children: null, params: Promise.resolve({ journalId: JOURNAL_ID }) }),
    );
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
    unmount();

    getManualJournal.mockResolvedValue(
      journal({ status: 'PENDING_APPROVAL', branchId: null, postingDate: '07-09-2026' }),
    );
    await render();
    expect(screen.getAllByRole('button', { name: 'Approve' })[0]).toBeEnabled();
  });

  it('shows only Cancel to the maker of a draft, and only Cancel stranded to anyone else (S4-5)', async () => {
    const user = userEvent.setup();
    resolved([
      'journal.view',
      'journal.create_manual',
      'accounting_draft.cancel',
      'gl_account.view',
    ]);
    getManualJournal.mockResolvedValue(journal({ status: 'DRAFT' }));
    const first = renderWithProviders(
      await RecordLayout({ children: null, params: Promise.resolve({ journalId: JOURNAL_ID }) }),
    );
    await user.click(screen.getByRole('button', { name: 'More actions for Accrual for July' }));
    expect(screen.getByRole('menuitem', { name: 'Cancel journal' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Cancel stranded draft' })).toBeNull();
    first.unmount();

    getManualJournal.mockResolvedValue(
      journal({ status: 'DRAFT', createdBy: { id: 'someone-1', displayName: 'Brian Mwangi' } }),
    );
    await render();
    expect(screen.getByRole('button', { name: 'Cancel stranded draft' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel journal' })).toBeNull();
  });

  it('never reads the chart, whatever the holder', async () => {
    resolved(['journal.view']);
    getManualJournal.mockResolvedValue(journal({}));
    await render();

    expect(listGlAccounts).not.toHaveBeenCalled();
    expect(getGlAccount).not.toHaveBeenCalled();
  });

  it('offers no Edit when gl_account.view is missing', async () => {
    resolved(['journal.view', 'journal.create_manual']);
    getManualJournal.mockResolvedValue(journal({}));
    await render();

    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancel journal' })).toBeInTheDocument();
  });

  it('renders the record tabs and the children', async () => {
    resolved(ALL_CHART);
    getManualJournal.mockResolvedValue(journal({}));
    await render();

    expect(screen.getByRole('tab', { name: 'Details' })).toHaveAttribute(
      'href',
      `/accounting/manual-journals/${JOURNAL_ID}`,
    );
    expect(screen.getByRole('tab', { name: 'Revisions' })).toHaveAttribute(
      'href',
      `/accounting/manual-journals/${JOURNAL_ID}/revisions`,
    );
    expect(screen.getByText('Record body')).toBeInTheDocument();
  });
});
