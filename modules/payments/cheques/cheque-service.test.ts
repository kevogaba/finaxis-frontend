import { beforeEach, describe, expect, it, vi } from 'vitest';

const { listAccounts, latestBylawVersion } = vi.hoisted(() => ({
  listAccounts: vi.fn<() => Promise<unknown>>(),
  latestBylawVersion: vi.fn<() => Promise<unknown>>(),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet: vi.fn() }));
vi.mock('@/lib/api/load', () => ({
  load: async (read: Promise<unknown>) => ({ ok: true, value: await read }),
}));
vi.mock('../accounts/settlement-account-service', () => ({ listAccounts }));
vi.mock('@/modules/administration/bylaws/bylaw-service', () => ({ latestBylawVersion }));

const { bounceFee, chequeAccounts } = await import('./cheque-service');

const holder = {
  permissions: ['receipt.record'],
  tenantPermissions: ['bylaw.view'],
  branchPermissions: { 'receipt.record': ['hq'], 'receipt.view': ['hq'] },
};
const account = (id: string, kind: string, branchId = 'hq') => ({
  ...{ id, kind, branchId, currencyCode: 'KES', name: `Name ${id}`, code: id.toUpperCase() },
});
const answer = (...items: unknown[]) =>
  listAccounts.mockResolvedValue({ items, page: { totalItems: items.length } });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('where a cheque can be paid in', () => {
  it('pairs a bank account with where cheques wait at its own branch', async () => {
    answer(
      account('b', 'BANK'),
      account('c', 'CHEQUE_CLEARING'),
      account('f', 'MOBILE_MONEY_FLOAT'),
      account('w', 'BANK', 'west'),
      account('x', 'CHEQUE_CLEARING', 'west'),
    );
    await expect(chequeAccounts(holder)).resolves.toEqual({
      options: [{ value: 'b:c', label: 'Name b (B)' }],
      ...{ truncated: false, currencyCode: 'KES' },
    });
  });

  it('names where it waits only when there are several', async () => {
    answer(account('b', 'BANK'), account('c', 'CHEQUE_CLEARING'), account('d', 'CHEQUE_CLEARING'));
    const { options } = await chequeAccounts(holder);
    expect(options.map(({ label }) => label)).toEqual([
      'Name b (B), waiting in Name c',
      'Name b (B), waiting in Name d',
    ]);
  });

  it('has nowhere without both', async () => {
    answer(account('b', 'BANK'));
    await expect(chequeAccounts(holder)).resolves.toMatchObject({
      ...{ options: [], currencyCode: null },
    });
  });
});

describe('the fee of a bounced cheque', () => {
  it('is the by-laws’, none, or not known', async () => {
    const fee = { amount: '500.00', currency: 'KES' };
    latestBylawVersion.mockResolvedValueOnce({ parameters: { chequeBounceFee: fee } });
    await expect(bounceFee(holder)).resolves.toEqual(fee);
    latestBylawVersion.mockResolvedValueOnce(null);
    await expect(bounceFee(holder)).resolves.toBeNull();
    await expect(bounceFee({ ...holder, tenantPermissions: [] })).resolves.toBeUndefined();
  });
});
