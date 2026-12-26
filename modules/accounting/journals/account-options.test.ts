import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { GlAccount } from '@/modules/accounting/chart/chart-contract';

const { apiGet, listGlAccounts, getGlAccount } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  listGlAccounts: vi.fn(),
  getGlAccount: vi.fn(),
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));
vi.mock('@/modules/accounting/chart/chart-service', () => ({
  listGlAccounts: (...args: unknown[]) => listGlAccounts(...args) as unknown,
  getGlAccount: (...args: unknown[]) => getGlAccount(...args) as unknown,
}));
vi.mock('@/lib/api/load', () => ({
  load: (promise: Promise<unknown>) =>
    promise.then(
      (value: unknown) => ({ ok: true, value }),
      (problem: unknown) => ({ ok: false, problem }),
    ),
}));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));

const service = await import('./account-options');

const uuid = (n: number) => `0a000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const account = (overrides: Partial<GlAccount> = {}): GlAccount => ({
  id: uuid(1),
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
  ...overrides,
});

const page = (items: GlAccount[], nextCursor: string | null) => ({
  items,
  nextCursor,
  pageSize: 100,
});

const withSettings: PermissionHolder = {
  permissions: ['settings.view'],
  tenantPermissions: ['settings.view'],
};
const withoutSettings: PermissionHolder = { permissions: [], tenantPermissions: [] };

describe('getChartIndex', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('walks the cursor chain and stops at a null next_cursor', async () => {
    listGlAccounts
      .mockResolvedValueOnce(page([account({ id: uuid(1), code: '1000' })], '1000'))
      .mockResolvedValueOnce(page([account({ id: uuid(2), code: '2000' })], null));
    const index = await service.getChartIndex();
    expect(listGlAccounts).toHaveBeenCalledTimes(2);
    expect(listGlAccounts.mock.calls[1]?.[0]).toMatchObject({ cursor: '1000', size: 100 });
    expect([...index.accounts.keys()]).toEqual([uuid(1), uuid(2)]);
    expect(index.truncated).toBe(false);
  });

  it('stops after 5 pages and marks truncated when page 5 has a next_cursor', async () => {
    for (let n = 0; n < 5; n += 1) {
      listGlAccounts.mockResolvedValueOnce(
        page([account({ id: uuid(n + 1), code: `${1000 + n}` })], `${1000 + n}`),
      );
    }
    const index = await service.getChartIndex();
    expect(listGlAccounts).toHaveBeenCalledTimes(5);
    expect(index.accounts.size).toBe(5);
    expect(index.truncated).toBe(true);
  });

  it('propagates a failed read so the caller settles it with load', async () => {
    listGlAccounts.mockRejectedValueOnce(new Error('down'));
    await expect(service.getChartIndex()).rejects.toThrow('down');
  });
});

describe('isJournalPostable', () => {
  it('is true only for active, postable, manual, non-control accounts the ledger does not reserve', () => {
    expect(service.isJournalPostable(account())).toBe(true);
    expect(service.isJournalPostable(account({ status: 'DRAFT' }))).toBe(false);
    expect(service.isJournalPostable(account({ usage: 'HEADER' }))).toBe(false);
    expect(service.isJournalPostable(account({ manualPostingAllowed: false }))).toBe(false);
    expect(service.isJournalPostable(account({ isControlAccount: true }))).toBe(false);
    expect(service.isJournalPostable(account({ designation: 'FX_REVALUATION' }))).toBe(false);
    expect(service.isJournalPostable(account({ designation: 'RETAINED_EARNINGS' }))).toBe(false);
    expect(service.isJournalPostable(account({ designation: 'STATUTORY_RESERVE' }))).toBe(false);
    expect(service.isJournalPostable(account({ designation: 'FX_ROUNDING' }))).toBe(true);
  });
});

describe('journalAccountOptions', () => {
  it('offers only postable accounts, sorted by code, and marks them available', () => {
    const index = indexOf([
      account({ id: uuid(3), code: '3000' }),
      account({ id: uuid(1), code: '1000' }),
      account({ id: uuid(2), code: '2000', isControlAccount: true }),
    ]);
    expect(service.journalAccountOptions(index)).toEqual([
      {
        id: uuid(1),
        code: '1000',
        name: 'Cash',
        currencyCode: 'KES',
        isMonetary: true,
        available: true,
      },
      {
        id: uuid(3),
        code: '3000',
        name: 'Cash',
        currencyCode: 'KES',
        isMonetary: true,
        available: true,
      },
    ]);
  });

  it('adds an extra account that is outside the option set as unavailable', () => {
    const index = indexOf([account({ id: uuid(1), code: '1000' })]);
    const extra = account({ id: uuid(9), code: '9000', isControlAccount: true });
    const options = service.journalAccountOptions(index, [extra]);
    expect(options.map((option) => [option.code, option.available])).toEqual([
      ['1000', true],
      ['9000', false],
    ]);
  });

  it('does not repeat an extra account the option set already holds', () => {
    const cash = account({ id: uuid(1), code: '1000' });
    const options = service.journalAccountOptions(indexOf([cash]), [cash]);
    expect(options).toHaveLength(1);
    expect(options[0]?.available).toBe(true);
  });
});

describe('draftLineAccounts', () => {
  const line = (accountId: string, settlesAtCarrying = false) => ({
    lineNumber: 1,
    accountId,
    accountCode: '1200',
    accountName: 'USD bank',
    side: 'CREDIT',
    amount: '10.00',
    currencyCode: 'USD',
    narrative: null,
    functionalPerUnitRate: null,
    functionalAmount: null,
    settlesAtCarrying,
  });

  it('keeps the account that was read, and takes any other from its line, once', () => {
    const cash = account({ id: uuid(1), code: '1000' });
    const accounts = service.draftLineAccounts(
      [line(uuid(1)), line(uuid(2), true), line(uuid(2))],
      new Map([[cash.id, cash]]),
    );
    expect(accounts).toEqual([
      cash,
      { id: uuid(2), code: '1200', name: 'USD bank', currencyCode: 'USD', isMonetary: true },
    ]);
  });
});

describe('functionalCurrencyFrom', () => {
  it('derives the functional currency from the first income or expense account', () => {
    const index = indexOf([
      account({ id: uuid(1), code: '1000', currencyCode: 'USD' }),
      account({ id: uuid(2), code: '4000', accountClass: 'INCOME', currencyCode: 'KES' }),
      account({ id: uuid(3), code: '5000', accountClass: 'EXPENSE', currencyCode: 'UGX' }),
    ]);
    expect(service.functionalCurrencyFrom(index)).toBe('KES');
  });

  it('is null when the chart holds no income or expense account', () => {
    expect(service.functionalCurrencyFrom(indexOf([account()]))).toBeNull();
  });
});

describe('readFunctionalCurrency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads base_currency only with settings.view tenant-wide', async () => {
    apiGet.mockImplementationOnce(() =>
      Promise.resolve({
        key: 'base_currency',
        value: 'UGX',
        value_type: 'STRING',
        sensitive: false,
        platform_admin_only: false,
        is_default: false,
        label: null,
        description: null,
        group: null,
      }),
    );
    await expect(service.readFunctionalCurrency(withSettings, null)).resolves.toBe('UGX');
    expect(apiGet).toHaveBeenCalledWith('/api/v1/tenant/settings/base_currency', expect.anything());
  });

  it('makes no settings request without settings.view and falls back to the chart', async () => {
    const index = indexOf([account({ id: uuid(2), code: '4000', accountClass: 'INCOME' })]);
    await expect(service.readFunctionalCurrency(withoutSettings, index)).resolves.toBe('KES');
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('falls back to the chart when the settings read fails', async () => {
    apiGet.mockRejectedValueOnce(new Error('forbidden'));
    const index = indexOf([account({ id: uuid(2), code: '4000', accountClass: 'EXPENSE' })]);
    await expect(service.readFunctionalCurrency(withSettings, index)).resolves.toBe('KES');
  });

  it('reads the chart itself only when the settings do not answer and the holder may', async () => {
    listGlAccounts.mockResolvedValueOnce(
      page([account({ id: uuid(2), code: '4000', accountClass: 'INCOME' })], null),
    );
    const holder: PermissionHolder = {
      permissions: ['gl_account.view'],
      tenantPermissions: ['gl_account.view'],
    };
    await expect(service.readFunctionalCurrency(holder, 'when needed')).resolves.toBe('KES');
    await expect(
      service.readFunctionalCurrency(withoutSettings, 'when needed'),
    ).resolves.toBeNull();
    expect(listGlAccounts).toHaveBeenCalledTimes(1);
  });

  it('is null when neither source knows it', async () => {
    await expect(service.readFunctionalCurrency(withoutSettings, null)).resolves.toBeNull();
  });
});

describe('resolveJournalAccounts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('answers from the index and reads only the ids it lacks', async () => {
    const cash = account({ id: uuid(1) });
    getGlAccount.mockResolvedValueOnce(account({ id: uuid(7), code: '7000' }));
    const resolved = await service.resolveJournalAccounts([uuid(1), uuid(7)], indexOf([cash]));
    expect(getGlAccount).toHaveBeenCalledTimes(1);
    expect(getGlAccount).toHaveBeenCalledWith(uuid(7));
    expect(resolved.get(uuid(7))?.code).toBe('7000');
    expect(resolved.get(uuid(1))).toBe(cash);
  });

  it('resolves at most 20 missing accounts and skips a failed read', async () => {
    const ids = Array.from({ length: 25 }, (_, n) => uuid(100 + n));
    getGlAccount.mockImplementation((id: string) =>
      id === uuid(100) ? Promise.reject(new Error('gone')) : Promise.resolve(account({ id })),
    );
    const resolved = await service.resolveJournalAccounts(ids, null);
    expect(getGlAccount).toHaveBeenCalledTimes(20);
    expect(resolved.has(uuid(100))).toBe(false);
    expect(resolved.size).toBe(19);
  });

  it('resolves every missing account of a draft when the ceiling is the line maximum', async () => {
    const ids = Array.from({ length: 25 }, (_, n) => uuid(100 + n));
    getGlAccount.mockImplementation((id: string) => Promise.resolve(account({ id })));
    const resolved = await service.resolveJournalAccounts(ids, null, service.DRAFT_ACCOUNT_CEILING);
    expect(getGlAccount).toHaveBeenCalledTimes(25);
    expect(resolved.size).toBe(25);
  });
});

describe('journalLineAccountNames (S4-7)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('names the lines’ accounts from the chart index and returns the index for the currency', async () => {
    const cash = account({ id: uuid(1), code: '1000', name: 'Cash on hand' });
    listGlAccounts.mockResolvedValueOnce(page([cash], null));
    getGlAccount.mockResolvedValueOnce(account({ id: uuid(7), code: '7000', name: 'Loans' }));
    const holder: PermissionHolder = {
      permissions: ['gl_account.view'],
      tenantPermissions: ['gl_account.view'],
    };

    const result = await service.journalLineAccountNames(holder, [uuid(1), uuid(7)]);

    expect(result.accounts).toEqual({
      [uuid(1)]: { code: '1000', name: 'Cash on hand' },
      [uuid(7)]: { code: '7000', name: 'Loans' },
    });
    expect(result.index?.accounts.get(uuid(1))).toBe(cash);
  });

  it('reads nothing without the chart permission tenant-wide', async () => {
    const result = await service.journalLineAccountNames(withoutSettings, [uuid(1)]);

    expect(listGlAccounts).not.toHaveBeenCalled();
    expect(getGlAccount).not.toHaveBeenCalled();
    expect(result).toEqual({ accounts: {}, index: null });
  });
});

describe('unindexedAccountIds', () => {
  it('lists the distinct ids the index does not hold, in order of first use', () => {
    const cash = account({ id: uuid(1) });
    const ids = [uuid(2), uuid(1), uuid(3), uuid(2)];
    expect(service.unindexedAccountIds(ids, indexOf([cash]))).toEqual([uuid(2), uuid(3)]);
  });

  it('lists every distinct id when there is no index', () => {
    expect(service.unindexedAccountIds([uuid(1), uuid(1)], null)).toEqual([uuid(1)]);
  });
});

function indexOf(accounts: GlAccount[]) {
  return {
    accounts: new Map(accounts.map((item) => [item.id, item] as const)),
    truncated: false,
  };
}
