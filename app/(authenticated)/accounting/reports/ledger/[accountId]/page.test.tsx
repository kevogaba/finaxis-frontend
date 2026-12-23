import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, within } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import type { BackendProfile } from '@/auth/context.types';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type { LedgerPage } from '@/modules/accounting/reports/report-contract';

const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));

vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('Africa/Nairobi'),
  getBranchIndex: () => Promise.resolve(new Map()),
}));

const getBusinessDate = vi.fn();
vi.mock('@/modules/administration/business-date/business-date-service', () => ({
  getBusinessDate: () => getBusinessDate() as unknown,
}));

const postedBranchOptions = vi.fn();
vi.mock('@/modules/accounting/posted-journals/posted-service', () => ({
  postedBranchOptions: (scope: unknown, profile: unknown) =>
    postedBranchOptions(scope, profile) as unknown,
}));

const resolveBranchNames = vi.fn();
vi.mock('@/modules/accounting/journals/journal-service', () => ({
  resolveBranchNames: (ids: unknown, profile: unknown) =>
    resolveBranchNames(ids, profile) as unknown,
}));

const getGlAccount = vi.fn();
vi.mock('@/modules/accounting/chart/chart-service', () => ({
  getGlAccount: (id: unknown) => getGlAccount(id) as unknown,
}));

const reportReads = vi.hoisted(() => ({
  getAccountLedger: vi.fn(),
  getAccountRollup: vi.fn(),
  getAccountBalance: vi.fn(),
  getTrialBalance: vi.fn(),
  getIncomeStatement: vi.fn(),
  getBalanceSheet: vi.fn(),
}));
vi.mock('@/modules/accounting/reports/report-service', async (importOriginal) => {
  // `ledgerCursorRefusal` is a pure mapping: the real one keeps the page's refusal handling honest.
  const actual =
    await importOriginal<typeof import('@/modules/accounting/reports/report-service')>();
  return { ...actual, ...reportReads };
});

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
    notFound: () => {
      throw new Error('NOT_FOUND');
    },
    redirect: (url: string) => {
      throw new Error(`REDIRECT:${url}`);
    },
    usePathname: () => '/accounting/reports/ledger',
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(search.value),
  };
});

const { default: LedgerReportPage } = await import('./page');

const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
const JOURNAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b99';
const HEAD_OFFICE = '0196c8a2-7d2f-7b1e-8a55-000000000001';
const WESTLANDS = '0196c8a2-7d2f-7b1e-8a55-000000000002';
const CURSOR = 'v1.AAAAAAAAAAAA.BBBBBBBBBBBB';
const NOTE_MALFORMED = 'That page link is no longer valid, so the first page is shown.';
const NOTE_EXPIRED =
  'That ledger page has expired or belongs to another session (page links last 30 minutes), so the first page is shown.';
const NOTE_STALE =
  'New postings landed in this window while you were paging, so the ledger starts again from the first page.';
const NOTE_SCOPED =
  "You can see your branches' figures only. Institution-level postings and other branches aren't included.";
const TENANT = ['accounting_report.view', 'gl_account.view'];
const BRANCH_OPTIONS = [
  { value: HEAD_OFFICE, label: 'Head Office' },
  { value: WESTLANDS, label: 'Westlands' },
];

function ledgerPage(overrides: Partial<LedgerPage> = {}): LedgerPage {
  return {
    accountId: ACCOUNT_ID,
    branchId: null,
    fromDate: '01-01-2026',
    toDate: '07-09-2026',
    functionalCurrencyCode: 'KES',
    accountCurrencyCode: 'KES',
    openingSigned: '0.00',
    accountCurrencyOpeningSigned: '0.00',
    movements: [
      {
        lineId: '22222222-2222-4222-8222-222222222222',
        journalEntryId: JOURNAL_ID,
        entryNumber: '1008',
        entryType: 'MANUAL',
        postingDate: '07-09-2026',
        branchId: null,
        debit: '108.00',
        credit: '0',
        narrative: 'Opening deposit',
        sourceModule: 'MANUAL',
        subledgerReference: null,
        runningBalanceSigned: '108.00',
        accountCurrencyDebit: '108.00',
        accountCurrencyCredit: '0',
        accountCurrencyRunningBalanceSigned: '108.00',
      },
    ],
    closingSigned: '108.00',
    accountCurrencyClosingSigned: '108.00',
    nextCursor: null,
    ...overrides,
  };
}

function resolved(codes: string[], branchOnly: string[] = []) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      user_id: 'me-1',
      permissions: codes,
      permission_scopes: permissionScopes(codes, branchOnly, [HEAD_OFFICE, WESTLANDS]),
      selected_branch: null,
      branches: [],
    } as unknown as BackendProfile,
    context: { organization: { id: 'org-1', name: 'Greenfield' }, branch: null },
  });
}

async function show(query = '', accountId = ACCOUNT_ID) {
  search.value = query;
  const searchParams = Object.fromEntries(new URLSearchParams(query));
  renderWithProviders(
    await LedgerReportPage({
      params: Promise.resolve({ accountId }),
      searchParams: Promise.resolve(searchParams),
    }),
  );
}

async function redirectTo(query: string): Promise<string> {
  search.value = query;
  const searchParams = Object.fromEntries(new URLSearchParams(query));
  try {
    await LedgerReportPage({
      params: Promise.resolve({ accountId: ACCOUNT_ID }),
      searchParams: Promise.resolve(searchParams),
    });
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return 'no redirect';
}

const WINDOW = 'from=2026-01-01&to=2026-09-07';
// Lower-case hex letters, so an upper-case spelling really differs from it.
const LETTERED_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b9a';
const UNKNOWN_BRANCH = '0196c8a2-7d2f-7b1e-8a55-0000000000ff';
const NOTE_DROPPED = "That branch isn't in your branch list, so every branch is shown.";

describe('AccountLedgerPage', () => {
  beforeEach(() => {
    getBusinessDate.mockReset().mockResolvedValue({ date: '07-09-2026', status: 'OPEN' });
    postedBranchOptions.mockReset().mockResolvedValue(BRANCH_OPTIONS);
    resolveBranchNames.mockReset().mockResolvedValue(new Map());
    getGlAccount.mockReset().mockResolvedValue({ code: '1000-1.2', name: 'Cash on hand' });
    reportReads.getAccountLedger.mockReset().mockResolvedValue(ledgerPage());
    reportReads.getAccountRollup.mockReset().mockResolvedValue({ items: [] });
    router.push.mockReset();
    resolved(TENANT);
  });

  it('notFound for a non-UUID account id', async () => {
    search.value = WINDOW;
    await expect(
      LedgerReportPage({
        params: Promise.resolve({ accountId: 'not-a-uuid' }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow('NOT_FOUND');
  });

  it('notFound for 404 gl_account_not_found', async () => {
    reportReads.getAccountLedger.mockRejectedValue(
      new BackendApiError(404, { code: 'accounting.gl_account_not_found' }),
    );
    await expect(show(WINDOW)).rejects.toThrow('NOT_FOUND');
  });

  it('redirects a bare URL to the YTD window keeping size', async () => {
    expect(await redirectTo('size=50')).toBe(
      `REDIRECT:/accounting/reports/ledger/${ACCOUNT_ID}?size=50&from=2026-01-01&to=2026-09-07`,
    );
  });

  it('a branch change link keeps no cursor', async () => {
    await show(`${WINDOW}&cursor=${CURSOR}`);

    await userEvent.setup().click(await screen.findByRole('combobox', { name: 'Branch' }));
    await userEvent.setup().click(await screen.findByRole('option', { name: 'Head Office' }));

    const pushed = String(router.push.mock.calls.at(-1)?.[0] ?? '');
    expect(pushed).toContain(`branch_id=${HEAD_OFFICE}`);
    expect(pushed).not.toContain('cursor=');
    expect(pushed).not.toContain('trail=');
  });

  it("sends the URL's v1 cursor unchanged", async () => {
    await show(`${WINDOW}&cursor=${CURSOR}`);

    expect(reportReads.getAccountLedger).toHaveBeenCalledWith(
      expect.objectContaining({ cursor: CURSOR, size: 20 }),
    );
  });

  it('a malformed cursor is never sent and shows the invalid-link note', async () => {
    await show(`${WINDOW}&cursor=abc`);

    expect(reportReads.getAccountLedger).toHaveBeenCalledWith(
      expect.objectContaining({ cursor: null }),
    );
    expect(screen.getByText(NOTE_MALFORMED)).toBeInTheDocument();
  });

  it('422 report_cursor_invalid re-reads page one and shows the expired note', async () => {
    reportReads.getAccountLedger
      .mockReset()
      .mockRejectedValueOnce(new BackendApiError(422, { code: 'accounting.report_cursor_invalid' }))
      .mockResolvedValueOnce(ledgerPage());
    await show(`${WINDOW}&cursor=${CURSOR}`);

    expect(screen.getByText(NOTE_EXPIRED)).toBeInTheDocument();
    expect(reportReads.getAccountLedger).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: null }),
    );
  });

  it('422 report_cursor_stale re-reads page one and shows the new-postings note', async () => {
    reportReads.getAccountLedger
      .mockReset()
      .mockRejectedValueOnce(new BackendApiError(422, { code: 'accounting.report_cursor_stale' }))
      .mockResolvedValueOnce(ledgerPage());
    await show(`${WINDOW}&cursor=${CURSOR}`);

    expect(screen.getByText(NOTE_STALE)).toBeInTheDocument();
    expect(reportReads.getAccountLedger).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: null }),
    );
  });

  it('the bar is rendered withoutTrail with restart after a fallback', async () => {
    reportReads.getAccountLedger
      .mockReset()
      .mockRejectedValueOnce(new BackendApiError(422, { code: 'accounting.report_cursor_stale' }))
      .mockResolvedValueOnce(ledgerPage({ nextCursor: CURSOR }));
    await show(`${WINDOW}&cursor=${CURSOR}`);

    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(nav).getByRole('button', { name: 'Go to first page' })).toBeDisabled();
    expect(within(nav).queryByRole('button', { name: 'Go to previous page' })).toBeNull();
    expect(within(nav).getByRole('button', { name: 'Go to next page' })).toBeEnabled();
  });

  it('a 4000-character cursor is accepted and sent', async () => {
    const longCursor = `v1.${'A'.repeat(1996)}.${'B'.repeat(2000)}`;
    expect(longCursor).toHaveLength(4000);
    await show(`${WINDOW}&cursor=${longCursor}`);

    expect(reportReads.getAccountLedger).toHaveBeenCalledWith(
      expect.objectContaining({ cursor: longCursor }),
    );
    expect(screen.queryByText(NOTE_MALFORMED)).toBeNull();
  });

  it('names the account from getGlAccount with gl_account.view', async () => {
    await show(WINDOW);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Ledger of 1000-1.2 Cash on hand' }),
    ).toBeInTheDocument();
    expect(reportReads.getAccountRollup).not.toHaveBeenCalled();
  });

  it('names the account from the rolled-up node without gl_account.view', async () => {
    resolved(['accounting_report.view']);
    reportReads.getAccountRollup.mockResolvedValue({
      items: [
        {
          accountId: ACCOUNT_ID,
          accountCode: '1000-1.2',
          accountName: 'Cash at bank',
          accountClass: 'ASSET',
          parentAccountId: null,
          depth: 1,
          ownSigned: '108.00',
          subtreeSigned: '108.00',
        },
      ],
    });
    await show(WINDOW);

    expect(getGlAccount).not.toHaveBeenCalled();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Ledger of 1000-1.2 Cash at bank' }),
    ).toBeInTheDocument();
  });

  it('else names the account by its short id', async () => {
    resolved(['accounting_report.view']);
    reportReads.getAccountRollup.mockRejectedValue(new Error('unavailable'));
    await show(WINDOW);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Ledger of account 11111111' }),
    ).toBeInTheDocument();
  });

  it('a tenant-wide reader keeps an unknown branch_id in the URL and sees the dropped-branch note', async () => {
    expect(await redirectTo(`${WINDOW}&branch_id=${UNKNOWN_BRANCH}`)).toBe('no redirect');

    await show(`${WINDOW}&branch_id=${UNKNOWN_BRANCH}`);

    expect(screen.getByText(NOTE_DROPPED)).toBeInTheDocument();
    expect(reportReads.getAccountLedger).toHaveBeenCalledWith(
      expect.objectContaining({ branchId: null }),
    );
  });

  it('an upper-case account id names the account from the rolled-up node and reads the lower-case id', async () => {
    resolved(['accounting_report.view']);
    reportReads.getAccountRollup.mockResolvedValue({
      items: [
        {
          accountId: LETTERED_ID,
          accountCode: '1000-1.2',
          accountName: 'Cash at bank',
          accountClass: 'ASSET',
          parentAccountId: null,
          depth: 1,
          ownSigned: '108.00',
          subtreeSigned: '108.00',
        },
      ],
    });
    await show(WINDOW, LETTERED_ID.toUpperCase());

    expect(
      screen.getByRole('heading', { level: 1, name: 'Ledger of 1000-1.2 Cash at bank' }),
    ).toBeInTheDocument();
    expect(reportReads.getAccountLedger).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: LETTERED_ID }),
    );
  });

  it('reads the account name in parallel with the ledger, not after it', async () => {
    resolved(['accounting_report.view']);
    let releaseLedger: (page: LedgerPage) => void = () => undefined;
    reportReads.getAccountLedger.mockReturnValue(
      new Promise<LedgerPage>((resolve) => {
        releaseLedger = resolve;
      }),
    );
    search.value = WINDOW;
    const pending = LedgerReportPage({
      params: Promise.resolve({ accountId: ACCOUNT_ID }),
      searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(WINDOW))),
    });

    // The roll-up read starts while the ledger read is still pending.
    await vi.waitFor(() => {
      expect(reportReads.getAccountRollup).toHaveBeenCalled();
    });
    releaseLedger(ledgerPage());
    await pending;
  });

  it('shows the scoped note for a branch-scoped reader', async () => {
    resolved(['accounting_report.view'], ['accounting_report.view']);
    await show(`${WINDOW}&branch_id=${HEAD_OFFICE}`);

    expect(screen.getByText(NOTE_SCOPED)).toBeInTheDocument();
    expect(reportReads.getAccountLedger).toHaveBeenCalledWith(
      expect.objectContaining({ branchId: HEAD_OFFICE }),
    );
  });
});
