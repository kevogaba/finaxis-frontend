import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import type { BackendProfile } from '@/auth/context.types';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type { PostedJournalSummary } from '@/modules/accounting/posted-journals/posted-contract';

const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));

const listPostedJournals = vi.fn();
const postedBranchOptions = vi.fn();
vi.mock('@/modules/accounting/posted-journals/posted-service', () => ({
  listPostedJournals: (query: unknown) => listPostedJournals(query) as unknown,
  postedBranchOptions: (scope: unknown, profile: unknown) =>
    postedBranchOptions(scope, profile) as unknown,
}));

const resolveBranchNames = vi.fn();
vi.mock('@/modules/accounting/journals/journal-service', () => ({
  resolveBranchNames: (ids: unknown, profile: unknown) =>
    resolveBranchNames(ids, profile) as unknown,
}));

const getBusinessDate = vi.fn();
vi.mock('@/modules/administration/business-date/business-date-service', () => ({
  getBusinessDate: () => getBusinessDate() as unknown,
}));

vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('Africa/Nairobi'),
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
    redirect: (url: string) => {
      throw new Error(`REDIRECT:${url}`);
    },
    usePathname: () => '/accounting/journals',
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(search.value),
  };
});

const { default: JournalsPage } = await import('./page');

const JOURNAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b99';
const HEAD_OFFICE = '0196c8a2-7d2f-7b1e-8a55-000000000001';
const WESTLANDS = '0196c8a2-7d2f-7b1e-8a55-000000000002';
const CURSOR = `2026-08-01.${JOURNAL_ID}`;
const NOTE_INVALID_CURSOR = 'That page link is no longer valid, so the first page is shown.';
const NOTE_BRANCH_DROPPED = "That branch isn't in your branch list, so every branch is shown.";
const NOTE_SCOPED =
  "You can see the journals of your branches only. Institution-level journals and other branches' journals aren't listed.";
const NOTE_INVERTED = 'The end date is before the start date. Change the dates to search.';
const NOTE_TOO_WIDE = 'A search covers at most 366 days. Narrow the dates.';

function journal(overrides: Partial<PostedJournalSummary> = {}): PostedJournalSummary {
  return {
    id: JOURNAL_ID,
    entryNumber: '1001',
    entryType: 'MANUAL',
    branchId: null,
    fiscalPeriodId: '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b77',
    postingDate: '07-09-2026',
    businessDate: '07-09-2026',
    currencyCode: 'KES',
    functionalCurrencyCode: 'KES',
    totalFunctionalAmount: '1500.00',
    lineCount: 2,
    narrative: 'Accrual for July',
    reversesJournalEntryId: null,
    postedAt: '2026-09-07T10:28:00Z',
    postedBy: null,
    preparedBy: null,
    submittedBy: null,
    ...overrides,
  };
}

function resolved(
  codes: string[],
  options: { branchOnly?: string[]; profile?: Partial<BackendProfile> } = {},
) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      user_id: 'me-1',
      permissions: codes,
      permission_scopes: permissionScopes(codes, options.branchOnly ?? [], [
        HEAD_OFFICE,
        WESTLANDS,
      ]),
      selected_branch: null,
      branches: [],
      ...options.profile,
    } as BackendProfile,
    context: { organization: { id: 'org-1', name: 'Greenfield' }, branch: null },
  });
}

async function show(query = '') {
  search.value = query;
  const searchParams = Object.fromEntries(new URLSearchParams(query));
  renderWithProviders(await JournalsPage({ searchParams: Promise.resolve(searchParams) }));
}

async function redirectTo(query: string): Promise<string> {
  search.value = query;
  const searchParams = Object.fromEntries(new URLSearchParams(query));
  try {
    await JournalsPage({ searchParams: Promise.resolve(searchParams) });
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return 'no redirect';
}

const TENANT = ['journal.view'];
const SCOPED = ['journal.view'];

describe('posted journals page', () => {
  beforeEach(() => {
    getCurrentContextProfile.mockReset();
    listPostedJournals.mockReset();
    postedBranchOptions.mockReset();
    resolveBranchNames.mockReset();
    getBusinessDate.mockReset();
    resolveBranchNames.mockResolvedValue(new Map());
    getBusinessDate.mockResolvedValue({ date: '07-09-2026', status: 'OPEN' });
    listPostedJournals.mockResolvedValue({ items: [journal()], nextCursor: null });
    postedBranchOptions.mockImplementation(
      (scope: { tenantWide: boolean; branchIds: readonly string[] }) =>
        Promise.resolve(
          [
            { value: HEAD_OFFICE, label: 'Head Office' },
            { value: WESTLANDS, label: 'Westlands' },
          ].filter((option) => scope.tenantWide || scope.branchIds.includes(option.value)),
        ),
    );
  });

  it('shows the forbidden state, and reads nothing, without journal.view anywhere', async () => {
    resolved(['gl_account.view']);
    await show('from=2026-01-01&to=2026-09-07');

    expect(
      screen.getByText('Posted journals need the journal view permission.'),
    ).toBeInTheDocument();
    expect(listPostedJournals).not.toHaveBeenCalled();
  });

  it('redirects a URL without dates to the year to date, keeping size', async () => {
    resolved(TENANT);

    expect(await redirectTo('size=10')).toBe(
      'REDIRECT:/accounting/journals?size=10&from=2026-01-01&to=2026-09-07',
    );
    expect(listPostedJournals).not.toHaveBeenCalled();
  });

  it('redirects a branch-scoped reader without branch_id to its selected branch', async () => {
    resolved(SCOPED, {
      branchOnly: SCOPED,
      profile: {
        selected_branch: { id: WESTLANDS, name: 'Westlands' } as BackendProfile['selected_branch'],
      },
    });

    expect(await redirectTo('from=2026-01-01&to=2026-09-07')).toBe(
      `REDIRECT:/accounting/journals?from=2026-01-01&to=2026-09-07&branch_id=${WESTLANDS}`,
    );
  });

  it('canonicalises an uppercase branch_id for a branch-scoped reader', async () => {
    resolved(SCOPED, { branchOnly: SCOPED });

    expect(
      await redirectTo(`from=2026-01-01&to=2026-09-07&branch_id=${HEAD_OFFICE.toUpperCase()}`),
    ).toBe(`REDIRECT:/accounting/journals?from=2026-01-01&to=2026-09-07&branch_id=${HEAD_OFFICE}`);
  });

  it('redirects a branch-scoped reader with a foreign branch_id to the first branch by name', async () => {
    resolved(SCOPED, { branchOnly: SCOPED });

    expect(
      await redirectTo(
        `from=2026-01-01&to=2026-09-07&branch_id=0196c8a2-7d2f-7b1e-8a55-0000000000ff`,
      ),
    ).toBe(`REDIRECT:/accounting/journals?from=2026-01-01&to=2026-09-07&branch_id=${HEAD_OFFICE}`);
  });

  it('sends no request for an inverted window and says so', async () => {
    resolved(TENANT);
    await show('from=2026-09-07&to=2026-08-01');

    expect(screen.getByText(NOTE_INVERTED)).toBeInTheDocument();
    expect(listPostedJournals).not.toHaveBeenCalled();
  });

  it('sends no request for a window of 367 days and says so', async () => {
    resolved(TENANT);
    await show('from=2025-01-01&to=2026-01-02');

    expect(screen.getByText(NOTE_TOO_WIDE)).toBeInTheDocument();
    expect(listPostedJournals).not.toHaveBeenCalled();
  });

  it.each([
    ['accounting.report_range_invalid', NOTE_INVERTED],
    ['accounting.report_range_too_wide', NOTE_TOO_WIDE],
  ])('names the platform refusal %s with its client sentence', async (code, sentence) => {
    resolved(TENANT);
    listPostedJournals.mockRejectedValueOnce(new BackendApiError(422, { code }));
    await show('from=2026-01-01&to=2026-09-07');

    expect(screen.getByText(sentence)).toBeInTheDocument();
  });

  it('passes from, to, branch_id, cursor and size to listPostedJournals', async () => {
    resolved(TENANT);
    await show(`from=2026-01-01&to=2026-09-07&branch_id=${WESTLANDS}&cursor=${CURSOR}&size=50`);

    expect(listPostedJournals).toHaveBeenCalledWith({
      from: '2026-01-01',
      to: '2026-09-07',
      branchId: WESTLANDS,
      entryType: null,
      cursor: CURSOR,
      size: 50,
    });
  });

  it('shows the first page with the note for a hand-edited cursor, and never sends it', async () => {
    resolved(TENANT);
    await show('from=2026-01-01&to=2026-09-07&cursor=abc');

    expect(screen.getByText(NOTE_INVALID_CURSOR)).toBeInTheDocument();
    expect(listPostedJournals).toHaveBeenCalledWith(expect.objectContaining({ cursor: null }));
  });

  it('falls back to the first page with the note on 400 invalid_parameter', async () => {
    resolved(TENANT);
    listPostedJournals
      .mockReset()
      .mockImplementationOnce(() =>
        Promise.reject(new BackendApiError(400, { code: 'invalid_parameter' })),
      )
      .mockImplementationOnce(() => Promise.resolve({ items: [journal()], nextCursor: null }));
    await show(`from=2026-01-01&to=2026-09-07&cursor=${CURSOR}`);

    expect(screen.getByText(NOTE_INVALID_CURSOR)).toBeInTheDocument();
    expect(listPostedJournals).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: null }));
  });

  it('a scoped reader sees only its branches, with no All branches option, and the scoped note', async () => {
    resolved(SCOPED, {
      branchOnly: SCOPED,
      profile: {
        selected_branch: { id: WESTLANDS, name: 'Westlands' } as BackendProfile['selected_branch'],
      },
    });
    await show(`from=2026-01-01&to=2026-09-07&branch_id=${WESTLANDS}`);

    expect(screen.getByText(NOTE_SCOPED)).toBeInTheDocument();
    await userEvent.setup().click(await screen.findByRole('combobox', { name: 'Branch' }));
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Head Office',
      'Westlands',
    ]);
  });

  it("drops a tenant-wide reader's unknown branch_id with its note", async () => {
    resolved(TENANT);
    await show('from=2026-01-01&to=2026-09-07&branch_id=0196c8a2-7d2f-7b1e-8a55-0000000000ff');

    expect(screen.getByText(NOTE_BRANCH_DROPPED)).toBeInTheDocument();
    expect(listPostedJournals).toHaveBeenCalledWith(expect.objectContaining({ branchId: null }));
  });

  it("restarts at the first page when a tenant-wide reader's unknown branch_id is dropped", async () => {
    // The cursor and trail belong to the branch-specific result set; with the branch dropped the
    // search covers every branch, so they would skip newer journals of the other branches.
    resolved(TENANT);
    const branch = '0196c8a2-7d2f-7b1e-8a55-0000000000ff';

    expect(
      await redirectTo(`from=2026-01-01&to=2026-09-07&branch_id=${branch}&cursor=abc&trail=def`),
    ).toBe(`REDIRECT:/accounting/journals?from=2026-01-01&to=2026-09-07&branch_id=${branch}`);
    expect(listPostedJournals).not.toHaveBeenCalled();
  });

  it('lists the journals with their entry numbers and totals', async () => {
    resolved(TENANT);
    await show('from=2026-01-01&to=2026-09-07');

    const table = screen.getByRole('table', { name: 'Posted journals' });
    expect(within(table).getByRole('link', { name: '1001' })).toHaveAttribute(
      'href',
      `/accounting/journals/${JOURNAL_ID}`,
    );
    expect(within(table).getByText('KES 1,500.00')).toBeInTheDocument();
  });
});
