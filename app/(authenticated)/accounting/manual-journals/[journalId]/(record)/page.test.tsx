import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type { ManualJournal } from '@/modules/accounting/journals/journal-contract';

const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));

const getManualJournal = vi.fn();
const getJournalPreview = vi.fn();
vi.mock('@/modules/accounting/journals/journal-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/accounting/journals/journal-service')>()),
  getManualJournal: (id: string) => getManualJournal(id) as unknown,
  getJournalPreview: (id: string) => getJournalPreview(id) as unknown,
  resolveBranchNames: () => Promise.resolve(new Map()),
}));

const listGlAccounts = vi.fn();
const getGlAccount = vi.fn();
vi.mock('@/modules/accounting/chart/chart-service', () => ({
  listGlAccounts: (query: unknown) => listGlAccounts(query) as unknown,
  getGlAccount: (id: string) => getGlAccount(id) as unknown,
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

const { default: DetailsPage } = await import('./page');

const JOURNAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b6a';
// Distinct first eight characters: each short id is then unique on the page.
const CASH_ID = '11111111-1111-4111-8111-111111111111';
const RENT_ID = '22222222-2222-4222-8222-222222222222';
const SALES_ID = '33333333-3333-4333-8333-333333333333';

function journal(overrides: Partial<ManualJournal>): ManualJournal {
  return {
    id: JOURNAL_ID,
    status: 'DRAFT',
    title: 'Accrual for July',
    narrative: 'Month-end',
    externalReference: null,
    branchId: null,
    transactionDate: '07-09-2026',
    valueDate: null,
    postingDate: null,
    statusReason: null,
    journalEntryId: null,
    rowVersion: 1,
    createdBy: null,
    submittedBy: null,
    approvedBy: null,
    functionalCurrencyCode: 'KES',
    lines: [
      {
        lineNumber: 1,
        accountId: CASH_ID,
        accountCode: '1000',
        accountName: 'Cash',
        side: 'DEBIT',
        amount: '50.00',
        currencyCode: 'KES',
        narrative: null,
        functionalPerUnitRate: null,
        functionalAmount: null,
        settlesAtCarrying: false,
      },
      {
        lineNumber: 2,
        accountId: RENT_ID,
        accountCode: '5100',
        accountName: 'Rent',
        side: 'CREDIT',
        amount: '50.00',
        currencyCode: 'KES',
        narrative: null,
        functionalPerUnitRate: null,
        functionalAmount: null,
        settlesAtCarrying: false,
      },
    ],
    ...overrides,
  };
}

function resolved(codes: string[]) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      user_id: 'me-1',
      permissions: codes,
      permission_scopes: permissionScopes(codes),
      selected_branch: null,
      branches: [],
    },
    context: { organization: { id: 'org-1', name: 'Greenfield' }, branch: null },
  });
}

async function render() {
  renderWithProviders(
    <>{await DetailsPage({ params: Promise.resolve({ journalId: JOURNAL_ID }) })}</>,
  );
}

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
  createdBy: null,
  submittedBy: null,
  approvedBy: null,
};

const READY = { functionalCurrencyCode: 'KES', lines: [], problems: [] };

describe('manual journal details page', () => {
  beforeEach(() => {
    getCurrentContextProfile.mockReset();
    getManualJournal.mockReset();
    getJournalPreview.mockReset();
    getJournalPreview.mockResolvedValue(READY);
    listGlAccounts.mockReset();
    getGlAccount.mockReset();
  });

  it('names the accounts without reading any, and totals the lines in the derived currency', async () => {
    resolved(['journal.view', 'gl_account.view']);
    getManualJournal.mockResolvedValue(journal({}));
    // An income account names the functional currency (R8's derivation), so the totals are known.
    listGlAccounts.mockResolvedValue({
      items: [{ ...CHART_ROW, id: SALES_ID, code: '4000', accountClass: 'INCOME' }],
      nextCursor: null,
    });
    await render();

    expect(screen.getByText('1000 · Cash')).toBeInTheDocument();
    expect(screen.getByText('5100 · Rent')).toBeInTheDocument();
    expect(screen.getByText('Balanced')).toBeInTheDocument();
    expect(getGlAccount).not.toHaveBeenCalled();
  });

  it('names the accounts for a reader who may not open the chart', async () => {
    resolved(['journal.view']);
    getManualJournal.mockResolvedValue(journal({}));
    await render();

    expect(screen.getByText('1000 · Cash')).toBeInTheDocument();
    expect(listGlAccounts).not.toHaveBeenCalled();
  });

  it.each([
    ['DRAFT', true],
    ['PENDING_APPROVAL', true],
    ['POSTED', false],
    ['CANCELLED', false],
  ])('checks a %s journal: %s', async (status, checks) => {
    resolved(['journal.view']);
    getManualJournal.mockResolvedValue(journal({ status }));
    await render();
    expect(screen.queryAllByRole('heading', { name: 'Checks' })).toHaveLength(checks ? 1 : 0);
    expect(getJournalPreview).toHaveBeenCalledTimes(checks ? 1 : 0);
  });

  it('shows the returned reason on a draft, and the posted entry only on a posted journal', async () => {
    resolved(['journal.view']);
    getManualJournal.mockResolvedValue(journal({ statusReason: 'Wrong period' }));
    await render();
    expect(screen.getByText('Returned with this reason: Wrong period')).toBeInTheDocument();
    expect(screen.queryByText('Posted journal')).not.toBeInTheDocument();
  });
});
