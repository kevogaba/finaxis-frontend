import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BRANCH, CASH, EQUITY, USD_BANK } from './opening-fixtures';

const { getChartIndex, resolveJournalAccounts, getBranchIndex } = vi.hoisted(() => ({
  getChartIndex: vi.fn(),
  resolveJournalAccounts: vi.fn(),
  getBranchIndex: vi.fn(),
}));
vi.mock('@/modules/accounting/journals/account-options', () => ({
  getChartIndex,
  resolveJournalAccounts,
}));
vi.mock('@/lib/api/lookups', () => ({ getBranchIndex }));
const { openingAccountOptions, openingBranchOptions } = await import('./opening-accounts');

const account = (id: string, code: string, more: object = {}) => ({
  id,
  code,
  name: code,
  currencyCode: 'KES',
  status: 'ACTIVE',
  usage: 'POSTABLE',
  designation: null,
  controlSubledgerKind: null,
  // Closed to manual journals is still open to an opening balance.
  manualPostingAllowed: false,
  ...more,
});
const byId = (accounts: ReturnType<typeof account>[]) =>
  new Map(accounts.map((entry) => [entry.id, entry]));

describe('opening balance pickers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('offers active postable accounts by code, and keeps one a line already names', async () => {
    const inactive = account(USD_BANK, '3', { status: 'INACTIVE' });
    getChartIndex.mockResolvedValue({
      accounts: byId([
        account(EQUITY, '2', { controlSubledgerKind: 'SHARE_CAPITAL' }),
        account(CASH, '1'),
        account('header', '0', { usage: 'HEADER' }),
        account('inter', '9', { designation: 'INTER_BRANCH' }),
        inactive,
      ]),
      truncated: true,
    });
    resolveJournalAccounts.mockResolvedValue(byId([inactive]));
    const { options, truncated } = await openingAccountOptions([USD_BANK]);
    expect(options.map((option) => [option.code, option.available, option.controlKind])).toEqual([
      ['1', true, null],
      ['2', true, 'SHARE_CAPITAL'],
      ['3', false, null],
    ]);
    expect(truncated).toBe(true);
    expect(getChartIndex).toHaveBeenCalledWith(20);
  });

  it('offers active branches, and keeps a closed one a line already names', async () => {
    getBranchIndex.mockResolvedValue(
      new Map([
        [BRANCH, { name: 'Westlands', status: 'ACTIVE' }],
        ['closed', { name: 'Kisumu', status: 'SUSPENDED' }],
        ['other', { name: 'Nakuru', status: 'SUSPENDED' }],
      ]),
    );
    const options = await openingBranchOptions([BRANCH, 'closed'], {
      selected_branch: null,
      branches: [],
    });
    expect(options.map((option) => [option.name, option.available])).toEqual([
      ['Kisumu', false],
      ['Westlands', true],
    ]);
  });
});
