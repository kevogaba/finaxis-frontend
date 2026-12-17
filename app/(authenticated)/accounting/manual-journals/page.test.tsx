import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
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

vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('UTC'),
  getBranchIndex: () => Promise.resolve(new Map()),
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

const { router, search } = vi.hoisted(() => {
  const push = vi.fn();
  return { router: { push, replace: vi.fn(), refresh: vi.fn() }, search: { value: '' } };
});
vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return {
    ...actual,
    usePathname: () => '/accounting/manual-journals',
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(search.value),
  };
});

const { default: JournalsPage } = await import('./page');

const JOURNAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b6a';
const NOTE_INVALID_CURSOR = 'That page link is no longer valid, so the first page is shown.';

function journal(overrides: Partial<ManualJournalSummary> = {}): ManualJournalSummary {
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
    ...overrides,
  };
}

function page(items: ManualJournalSummary[], nextCursor: string | null) {
  return { items, nextCursor };
}

function resolved(codes: string[], branchOnly: string[] = []) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      user_id: 'me-1',
      permissions: codes,
      permission_scopes: permissionScopes(codes, branchOnly),
      selected_branch: null,
      branches: [],
    },
    context: { organization: { id: 'org-1', name: 'Greenfield' }, branch: null },
  });
}

async function show(query = '') {
  search.value = query;
  const searchParams = Object.fromEntries(new URLSearchParams(query));
  renderWithProviders(await JournalsPage({ searchParams: Promise.resolve(searchParams) }));
}

const FULL_ACCESS = ['journal.view', 'journal.create_manual', 'gl_account.view'];

describe('manual journals page', () => {
  beforeEach(() => {
    getCurrentContextProfile.mockReset();
    listManualJournals.mockReset();
    resolveBranchNames.mockReset();
    resolveBranchNames.mockResolvedValue(new Map());
    listManualJournals.mockResolvedValue(page([journal()], null));
  });

  it('shows the forbidden state, and reads nothing, for a branch-only journal.view grant', async () => {
    resolved(['journal.view'], ['journal.view']);
    await show();

    expect(
      screen.getByText(
        'Manual journals need access across the organisation. Your access is limited to some branches.',
      ),
    ).toBeInTheDocument();
    expect(listManualJournals).not.toHaveBeenCalled();
  });

  it('passes the status and the wire-ready window to listManualJournals', async () => {
    resolved(FULL_ACCESS);
    await show('status=DRAFT&from=2026-08-01&to=2026-08-31');

    expect(listManualJournals).toHaveBeenCalledWith({
      cursor: null,
      trail: [],
      size: 20,
      status: 'DRAFT',
      from: '2026-08-01',
      to: '2026-08-31',
      malformed: false,
      rangeInverted: false,
    });
    expect(
      screen.getByText('A date filter hides drafts that have no posting date.'),
    ).toBeInTheDocument();
  });

  it('falls back to the first page with the note on a 400 invalid_parameter', async () => {
    resolved(FULL_ACCESS);
    listManualJournals.mockImplementation((query: { cursor: string | null }) =>
      query.cursor !== null
        ? Promise.reject(new BackendApiError(400, { code: 'invalid_parameter' }))
        : Promise.resolve(page([journal()], null)),
    );
    await show(`cursor=${JOURNAL_ID}`);

    expect(listManualJournals).toHaveBeenCalledTimes(2);
    expect(listManualJournals).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: null }));
    expect(screen.getByText(NOTE_INVALID_CURSOR)).toBeInTheDocument();
  });

  it('shows the inverted-window note and sends no dates', async () => {
    resolved(FULL_ACCESS);
    await show('from=2026-08-31&to=2026-08-01');

    expect(listManualJournals).toHaveBeenCalledWith(
      expect.objectContaining({ from: null, to: null }),
    );
    expect(
      screen.getByText('The end date is before the start date, so the dates are ignored.'),
    ).toBeInTheDocument();
  });

  it('shows No more journals. on an empty page after a full page, with no empty state', async () => {
    resolved(FULL_ACCESS);
    listManualJournals.mockResolvedValue(page([], null));
    await show(`cursor=${JOURNAL_ID}`);

    expect(screen.getByText('No more journals.')).toBeInTheDocument();
    expect(screen.queryByText('No manual journals yet')).not.toBeInTheDocument();
  });

  it('blocks New journal, with its reason, without gl_account.view', async () => {
    resolved(['journal.view', 'journal.create_manual']);
    await show();

    expect(screen.getByRole('button', { name: 'New journal' })).toBeDisabled();
    expect(
      screen.getByText('Writing journal lines needs read access to the chart of accounts.'),
    ).toBeInTheDocument();
  });

  it('links New journal to the new-journal route with gl_account.view', async () => {
    resolved(FULL_ACCESS);
    await show();

    expect(screen.getByRole('link', { name: 'New journal' })).toHaveAttribute(
      'href',
      '/accounting/manual-journals/new',
    );
  });

  it('lists the journals with links to their records', async () => {
    resolved(FULL_ACCESS);
    await show();

    expect(screen.getByRole('link', { name: /Accrual for July/ })).toHaveAttribute(
      'href',
      `/accounting/manual-journals/${JOURNAL_ID}`,
    );
  });
});
