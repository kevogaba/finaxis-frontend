import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type {
  JournalLineage,
  PostedJournal,
  PostedJournalLine,
} from '@/modules/accounting/posted-journals/posted-contract';
import type { GlAccount } from '@/modules/accounting/chart/chart-contract';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  unstable_rethrow: () => undefined,
}));

const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));

const getPostedJournal = vi.fn();
const getJournalLineage = vi.fn();
const resolveJournalNumbers = vi.fn();
vi.mock('@/modules/accounting/posted-journals/posted-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/accounting/posted-journals/posted-service')>()),
  getPostedJournal: (id: string) => getPostedJournal(id) as unknown,
  getJournalLineage: (id: string) => getJournalLineage(id) as unknown,
  resolveJournalNumbers: (ids: unknown) => resolveJournalNumbers(ids) as unknown,
}));

const getManualJournal = vi.fn();
vi.mock('@/modules/accounting/journals/journal-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/accounting/journals/journal-service')>()),
  getManualJournal: (id: string) => getManualJournal(id) as unknown,
  resolveBranchNames: () => Promise.resolve(new Map()),
}));

const listGlAccounts = vi.fn();
const getGlAccount = vi.fn();
vi.mock('@/modules/accounting/chart/chart-service', () => ({
  listGlAccounts: (query: unknown) => listGlAccounts(query) as unknown,
  getGlAccount: (id: string) => getGlAccount(id) as unknown,
}));

vi.mock('@/modules/administration/business-date/business-date-service', () => ({
  getBusinessDate: () => Promise.resolve({ date: '07-09-2026' }),
}));

vi.mock('@/lib/api/lookups', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/lookups')>()),
  getOrganisationTimeZone: () => Promise.resolve('Africa/Nairobi'),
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

const { default: PostedJournalPage } = await import('./page');

const JOURNAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b6a';
// Distinct first eight characters: each short id is then unique on the page.
const CASH_ID = '11111111-1111-4111-8111-111111111111';
const RENT_ID = '22222222-2222-4222-8222-222222222222';
const REVERSAL_ID = '55555555-5555-4555-8555-555555555555';
const MANUAL_ID = '66666666-6666-4666-8666-666666666666';
const PERIOD_ID = '77777777-7777-4777-8777-777777777777';

const CHART_ROW = {
  id: CASH_ID,
  code: '1000',
  name: 'Cash',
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
} as unknown as GlAccount;

function line(overrides: Partial<PostedJournalLine>): PostedJournalLine {
  return {
    lineNumber: 1,
    accountId: CASH_ID,
    side: 'DEBIT',
    amount: '50.00',
    currencyCode: 'KES',
    functionalAmount: '50.00',
    functionalCurrencyCode: 'KES',
    functionalPerUnitRate: '1',
    narrative: null,
    subledgerReference: null,
    sourceModule: 'accounting',
    ...overrides,
  };
}

function journal(overrides: Partial<PostedJournal>): PostedJournal {
  return {
    id: JOURNAL_ID,
    entryNumber: '1001',
    entryType: 'MANUAL',
    branchId: null,
    fiscalPeriodId: PERIOD_ID,
    postingDate: '07-09-2026',
    businessDate: '07-09-2026',
    currencyCode: 'KES',
    functionalCurrencyCode: 'KES',
    totalFunctionalAmount: '50.00',
    lineCount: 2,
    narrative: 'Rent for September',
    reversesJournalEntryId: null,
    reversedByJournalEntryId: null,
    postedAt: '2026-09-07T08:30:00Z',
    lines: [
      line({}),
      line({
        lineNumber: 2,
        side: 'CREDIT',
        accountId: RENT_ID,
      }),
    ],
    ...overrides,
  };
}

function lineage(overrides: Partial<JournalLineage['postingRequest']> = {}): JournalLineage {
  return {
    postingRequest: {
      id: '88888888-8888-4888-8888-888888888888',
      sourceModule: 'accounting',
      sourceEntityType: 'MANUAL_JOURNAL',
      sourceEntityId: MANUAL_ID,
      sourceReference: `manual-journal:${MANUAL_ID}`,
      eventCode: 'MANUAL_JOURNAL',
      status: 'POSTED',
      postingRuleVersionId: null,
      correctsPostingRequestId: null,
      postingDate: '07-09-2026',
      businessDate: '07-09-2026',
      postedAt: '2026-09-07T08:30:00Z',
      ...overrides,
    },
    journal: null,
    reversedByJournalEntryId: null,
    correctedByPostingRequestId: null,
  };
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

async function render() {
  renderWithProviders(
    <>{await PostedJournalPage({ params: Promise.resolve({ journalId: JOURNAL_ID }) })}</>,
  );
}

async function renderFor(journalId: string) {
  renderWithProviders(<>{await PostedJournalPage({ params: Promise.resolve({ journalId }) })}</>);
}

describe('posted journal record page', () => {
  beforeEach(() => {
    getCurrentContextProfile.mockReset();
    getPostedJournal.mockReset();
    getJournalLineage.mockReset();
    resolveJournalNumbers.mockReset();
    getManualJournal.mockReset();
    listGlAccounts.mockReset();
    getGlAccount.mockReset();
    getJournalLineage.mockResolvedValue(lineage());
    resolveJournalNumbers.mockResolvedValue(new Map());
    getManualJournal.mockResolvedValue({ title: 'Rent accrual' });
    listGlAccounts.mockResolvedValue({ items: [CHART_ROW], nextCursor: null });
    getGlAccount.mockResolvedValue(CHART_ROW);
  });

  it('notFound for a non-UUID and for journal_not_found', async () => {
    resolved(['journal.view']);
    await expect(renderFor('not-a-uuid')).rejects.toThrow('NEXT_NOT_FOUND');

    resolved(['journal.view']);
    getPostedJournal.mockRejectedValue(
      new BackendApiError(404, { code: 'accounting.journal_not_found' }),
    );
    await expect(render()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it("shows the forbidden sentence on a 403 for another branch's journal", async () => {
    resolved(['journal.view'], ['journal.view']);
    getPostedJournal.mockRejectedValue(new BackendApiError(403, { code: 'forbidden' }));
    await render();

    expect(screen.getByText("This journal isn't on a branch you can see.")).toBeInTheDocument();
  });

  it('shows no Reverse without journal.reverse tenant-wide', async () => {
    resolved(['journal.view', 'journal.reverse'], ['journal.reverse']);
    getPostedJournal.mockResolvedValue(journal({}));
    const { unmount } = renderWithProviders(
      <>{await PostedJournalPage({ params: Promise.resolve({ journalId: JOURNAL_ID }) })}</>,
    );
    expect(screen.queryByRole('button', { name: 'Reverse' })).not.toBeInTheDocument();
    unmount();

    resolved(['journal.view']);
    renderWithProviders(
      <>{await PostedJournalPage({ params: Promise.resolve({ journalId: JOURNAL_ID }) })}</>,
    );
    expect(screen.queryByRole('button', { name: 'Reverse' })).not.toBeInTheDocument();
  });

  it('shows Reverse for a tenant-wide journal.reverse holder', async () => {
    resolved(['journal.view', 'journal.reverse']);
    getPostedJournal.mockResolvedValue(journal({}));
    await render();

    expect(screen.getByRole('button', { name: 'Reverse' })).toBeEnabled();
  });

  it('offers no Reverse on a REVERSAL or a reversed journal', async () => {
    resolved(['journal.view', 'journal.reverse']);
    getPostedJournal.mockResolvedValue(journal({ entryType: 'REVERSAL' }));
    const { unmount } = renderWithProviders(
      <>{await PostedJournalPage({ params: Promise.resolve({ journalId: JOURNAL_ID }) })}</>,
    );
    expect(screen.queryByRole('button', { name: 'Reverse' })).toBeNull();
    unmount();

    getPostedJournal.mockResolvedValue(journal({ reversedByJournalEntryId: REVERSAL_ID }));
    resolveJournalNumbers.mockResolvedValue(new Map([[REVERSAL_ID, '1005']]));
    await render();
    expect(screen.queryByRole('button', { name: 'Reverse' })).toBeNull();
    expect(screen.getByText('Reversed')).toBeInTheDocument();
  });

  it('says which branch to select, only to a holder who may reverse', async () => {
    const note = 'This journal was posted to a branch. Select that branch to reverse it.';
    getPostedJournal.mockResolvedValue(
      journal({ branchId: '0196c8a3-0000-7000-8000-00000000000a' }),
    );
    resolved(['journal.view', 'journal.reverse']);
    const { unmount } = renderWithProviders(
      <>{await PostedJournalPage({ params: Promise.resolve({ journalId: JOURNAL_ID }) })}</>,
    );
    expect(screen.queryByRole('button', { name: 'Reverse' })).toBeNull();
    expect(screen.getByText(note)).toBeInTheDocument();
    unmount();

    resolved(['journal.view']);
    await render();
    expect(screen.queryByText(note)).toBeNull();
  });

  it('reads no chart without gl_account.view and shows the note', async () => {
    resolved(['journal.view']);
    getPostedJournal.mockResolvedValue(journal({}));
    await render();

    expect(screen.getByText(`Account ${CASH_ID.slice(0, 8)}`)).toBeInTheDocument();
    expect(
      screen.getByText('Account names need access to the chart of accounts.'),
    ).toBeInTheDocument();
    expect(listGlAccounts).not.toHaveBeenCalled();
    expect(getGlAccount).not.toHaveBeenCalled();
  });

  it('renders the page when the lineage read fails, with the warning', async () => {
    resolved(['journal.view']);
    getPostedJournal.mockResolvedValue(journal({}));
    getJournalLineage.mockRejectedValue(new BackendApiError(500, { requestId: 'req-1' }));
    await render();

    expect(screen.getByRole('heading', { level: 1, name: 'Journal 1001' })).toBeInTheDocument();
    expect(screen.getByText("The lineage can't be read right now.")).toBeInTheDocument();
  });
});
