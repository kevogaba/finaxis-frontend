import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GlAccount } from '../chart/chart-contract';

vi.mock('server-only', () => ({}));
const getChartIndex = vi.fn();
const resolveJournalAccounts = vi.fn();
const readFunctionalCurrency = vi.fn();
vi.mock('../journals/account-options', () => ({
  getChartIndex: () => getChartIndex() as unknown,
  resolveJournalAccounts: (...args: unknown[]) => resolveJournalAccounts(...args) as unknown,
  readFunctionalCurrency: (...args: unknown[]) => readFunctionalCurrency(...args) as unknown,
}));
vi.mock('@/lib/api/load', () => ({
  load: async (promise: Promise<unknown>) => ({ ok: true, value: await promise }),
}));

const { transferAccountOptions } = await import('./appropriation-options');

const account = (id: string, values: Partial<GlAccount> = {}) =>
  ({
    id,
    code: id,
    name: `Account ${id}`,
    accountClass: 'EQUITY',
    usage: 'POSTABLE',
    status: 'ACTIVE',
    currencyCode: 'KES',
    isControlAccount: false,
    designation: null,
    ...values,
  }) as GlAccount;
const holder = { permissions: [], tenantPermissions: [] };

function chart(...accounts: GlAccount[]) {
  getChartIndex.mockResolvedValue({
    accounts: new Map(accounts.map((item) => [item.id, item])),
    truncated: false,
  });
}
async function offered(current: readonly string[] = [], currency?: string) {
  const read = await transferAccountOptions(holder, current, currency);
  if (!read.ok) throw new Error('expected options');
  return read.value;
}

describe('transferAccountOptions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readFunctionalCurrency.mockResolvedValue('KES');
    resolveJournalAccounts.mockResolvedValue(new Map());
  });

  it('offers only what the platform takes, by code', async () => {
    chart(
      account('3'),
      account('2'),
      account('class', { accountClass: 'LIABILITY' }),
      account('header', { usage: 'HEADER' }),
      account('inactive', { status: 'INACTIVE' }),
      account('currency', { currencyCode: 'USD' }),
      account('control', { isControlAccount: true }),
      account('retained', { designation: 'RETAINED_EARNINGS' }),
      account('statutory', { designation: 'STATUTORY_RESERVE' }),
    );
    const { accounts, currency } = await offered();
    expect(accounts.map((item) => item.id)).toEqual(['2', '3']);
    expect(currency).toBe('KES');
  });

  it("uses a draft's own currency, and any currency when none is known", async () => {
    chart(account('a'), account('b', { currencyCode: 'USD' }));
    expect((await offered([], 'USD')).accounts.map((item) => item.id)).toEqual(['b']);
    expect(readFunctionalCurrency).not.toHaveBeenCalled();
    readFunctionalCurrency.mockResolvedValue(null);
    expect((await offered()).accounts).toHaveLength(2);
  });

  it('offers a suitable account the draft holds once, also past the end of the chart read', async () => {
    const [listed, beyond] = [account('a'), account('z')];
    chart(listed);
    resolveJournalAccounts.mockResolvedValue(
      new Map([
        ['a', listed],
        ['z', beyond],
      ]),
    );
    const { accounts } = await offered(['a', 'z']);
    expect(accounts.map((item) => [item.id, item.state])).toEqual([
      ['a', 'available'],
      ['z', 'available'],
    ]);
  });

  it('keeps an account the draft holds that is unsuitable now, or could not be read', async () => {
    const closed = account('closed', { status: 'INACTIVE' });
    chart(account('a'), closed);
    resolveJournalAccounts.mockResolvedValue(new Map([['closed', closed]]));
    const { accounts } = await offered(['closed', 'gone']);
    expect(accounts.map((item) => [item.id, item.state])).toEqual([
      ['a', 'available'],
      ['closed', 'unsuitable'],
      ['gone', 'unread'],
    ]);
  });
});
