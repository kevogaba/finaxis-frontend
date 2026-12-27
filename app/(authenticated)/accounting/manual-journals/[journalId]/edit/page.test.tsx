import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import { permissionScopes } from '@/test/permission-scopes';
import { renderWithProviders } from '@/test/test-utils';
import type { GlAccount } from '@/modules/accounting/chart/chart-contract';
import type { ManualJournal } from '@/modules/accounting/journals/journal-contract';

const auth = vi.hoisted(() => ({ codes: [] as string[] }));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () =>
    Promise.resolve({
      kind: 'resolved',
      profile: {
        user_id: 'me-1',
        permissions: auth.codes,
        permission_scopes: permissionScopes(auth.codes),
      },
      context: { organization: { id: 'org-1', name: 'Greenfield' }, branch: null },
    }),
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
  };
});

const reads = vi.hoisted(() => ({
  journal: vi.fn(),
  account: vi.fn(),
}));
vi.mock('@/modules/accounting/journals/journal-service', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/modules/accounting/journals/journal-service')>();
  return { ...actual, getManualJournal: (id: string) => reads.journal(id) as unknown };
});
vi.mock('@/modules/accounting/chart/chart-service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/modules/accounting/chart/chart-service')>();
  return { ...actual, getGlAccount: (id: string) => reads.account(id) as unknown };
});

const chart = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/modules/accounting/journals/account-options', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/modules/accounting/journals/account-options')>();
  return { ...actual, getChartIndex: () => chart.read() as unknown };
});
vi.mock('@/modules/accounting/journals/journal-actions', () => ({
  createManualJournalAction: vi.fn(),
  amendManualJournalAction: vi.fn(),
  journalTransitionAction: vi.fn(),
}));

const { default: EditManualJournalPage } = await import('./page');

const JOURNAL_ID = '0b000000-0000-4000-8000-000000000009';
const CASH = '0c000000-0000-4000-8000-000000000001';
const OUT_OF_SET = '0c000000-0000-4000-8000-000000000005';

const CASH_ACCOUNT: GlAccount = {
  id: CASH,
  code: '1000',
  name: 'Cash on hand',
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

const OUT_ACCOUNT: GlAccount = {
  ...CASH_ACCOUNT,
  id: OUT_OF_SET,
  code: '5000',
  name: 'Receivables',
  manualPostingAllowed: false,
};

function journalOf(overrides: Partial<ManualJournal> = {}): ManualJournal {
  return {
    id: JOURNAL_ID,
    status: 'DRAFT',
    title: 'Accrue rent',
    narrative: 'September rent accrual',
    externalReference: null,
    branchId: null,
    transactionDate: null,
    valueDate: null,
    postingDate: null,
    statusReason: null,
    journalEntryId: null,
    rowVersion: 4,
    createdBy: { id: 'me-1', displayName: 'Amina Otieno' },
    submittedBy: null,
    approvedBy: null,
    functionalCurrencyCode: 'KES',
    lines: [
      {
        lineNumber: 1,
        accountId: CASH,
        accountCode: '1000',
        accountName: 'Cash',
        side: 'DEBIT',
        amount: '10.00',
        currencyCode: 'KES',
        narrative: null,
        functionalPerUnitRate: null,
        functionalAmount: null,
        settlesAtCarrying: false,
      },
      {
        lineNumber: 2,
        accountId: OUT_OF_SET,
        accountCode: '5100',
        accountName: 'Rent',
        side: 'CREDIT',
        amount: '10.00',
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

const show = (journalId = JOURNAL_ID) =>
  EditManualJournalPage({ params: Promise.resolve({ journalId }) });

describe('EditManualJournalPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.codes = ['journal.view', 'journal.create_manual', 'gl_account.view'];
    chart.read.mockResolvedValue({
      accounts: new Map([[CASH, CASH_ACCOUNT]]),
      truncated: false,
    });
    reads.account.mockResolvedValue(OUT_ACCOUNT);
  });

  it('calls notFound for a non-UUID and reads nothing', async () => {
    await expect(show('not-a-uuid')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(reads.journal).not.toHaveBeenCalled();
  });

  it('calls notFound for a missing journal', async () => {
    reads.journal.mockRejectedValue(
      new BackendApiError(404, { code: 'accounting.manual_journal_not_found' }),
    );
    await expect(show()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('shows the not-a-draft sentence for a journal waiting for approval', async () => {
    reads.journal.mockResolvedValue(journalOf({ status: 'PENDING_APPROVAL' }));
    renderWithProviders(await show());

    expect(
      screen.getByText(
        'Only a draft can be edited. A journal waiting for approval returns to draft when it is rejected.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  });

  it('adds an out-of-set line account as unavailable', async () => {
    const user = userEvent.setup();
    reads.journal.mockResolvedValue(journalOf());
    renderWithProviders(await show());

    expect(screen.getByRole('heading', { level: 1, name: 'Edit journal' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Header' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Lines' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Account 2' })).toHaveValue(
      '5000 · Receivables (not available for new lines)',
    );
    expect(reads.account).toHaveBeenCalledWith(OUT_OF_SET);
  });

  it('shows every out-of-index account of a draft, past the first 20 lookups (S4-4)', async () => {
    const user = userEvent.setup();
    const extra = Array.from({ length: 24 }, (_, n) => ({
      id: `0c000000-0000-4000-8000-0000000001${String(10 + n)}`,
      code: String(5000 + n),
    }));
    reads.account.mockImplementation((id: string) => {
      const found = extra.find((item) => item.id === id);
      return Promise.resolve({
        ...OUT_ACCOUNT,
        id,
        code: found?.code ?? OUT_ACCOUNT.code,
      });
    });
    const [cashLine, creditLine] = journalOf().lines;
    if (cashLine === undefined || creditLine === undefined) throw new Error('fixture lines');
    reads.journal.mockResolvedValue(
      journalOf({
        lines: [
          cashLine,
          ...extra.map((item, n) => ({
            ...creditLine,
            lineNumber: n + 2,
            accountId: item.id,
          })),
        ],
      }),
    );
    renderWithProviders(await show());
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Lines' })).toBeInTheDocument();
    expect(reads.account).toHaveBeenCalledTimes(24);
    expect(screen.getByRole('combobox', { name: 'Account 25' })).toHaveValue(
      '5023 · Receivables (not available for new lines)',
    );
  });

  it('names an account it could not read from the line itself, on the lines and the review', async () => {
    const user = userEvent.setup();
    reads.journal.mockResolvedValue(journalOf());
    reads.account.mockRejectedValue(new BackendApiError(503, {}));
    renderWithProviders(await show());

    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('combobox', { name: 'Account 2' })).toHaveValue(
      '5100 · Rent (not available for new lines)',
    );
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Review' })).toBeInTheDocument();
    expect(screen.getByText('5100 · Rent')).toBeInTheDocument();
  });

  it('remounts the wizard on a newer row version, so a reload shows the newer draft (R12)', async () => {
    reads.journal.mockResolvedValue(journalOf({ title: 'Accrue rent' }));
    const view = renderWithProviders(await show());
    expect(screen.getByRole('textbox', { name: /^Title/ })).toHaveValue('Accrue rent');

    reads.journal.mockResolvedValue(journalOf({ title: 'Changed in another tab', rowVersion: 5 }));
    view.rerender(await show());

    expect(screen.getByRole('textbox', { name: /^Title/ })).toHaveValue('Changed in another tab');
  });
});
