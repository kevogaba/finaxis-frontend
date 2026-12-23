import { beforeEach, describe, expect, it, vi } from 'vitest';
import { permissionHolder } from '@/auth/permissions';
import { permissionScopes } from '@/test/permission-scopes';

const { apiGet, getChartIndex, resolveJournalAccounts, listMappingSets } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  getChartIndex: vi.fn(),
  resolveJournalAccounts: vi.fn(),
  listMappingSets: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));
vi.mock('@/lib/api/load', () => ({
  load: (promise: Promise<unknown>) =>
    promise.then(
      (value) => ({ ok: true, value }),
      () => ({ ok: false, problem: { code: null } }),
    ),
}));
vi.mock('../journals/account-options', () => ({
  getChartIndex,
  resolveJournalAccounts,
  readFunctionalCurrency: vi.fn(),
}));
vi.mock('../mapping-sets/mapping-service', () => ({ listMappingSets }));

const reader = (codes: string[]) =>
  permissionHolder({ permissions: codes, permission_scopes: permissionScopes(codes) });

const service = await import('./posting-rule-service');
const ID = '0c000000-0000-4000-8000-000000000001';
const account = (id: string, code: string, status = 'ACTIVE', usage = 'POSTABLE') => ({
  id,
  code,
  name: code,
  currencyCode: 'KES',
  isMonetary: true,
  isControlAccount: false,
  designation: null,
  status,
  usage,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('posting rule reads', () => {
  it('asks for one page of rules, with the event only when there is one', async () => {
    await service.listPostingRules({ cursor: null, size: 20, eventCode: null });
    await service.listPostingRules({ cursor: 'c', size: 10, eventCode: 'FEE' });
    expect(apiGet.mock.calls.map(([path]) => String(path))).toEqual([
      '/api/v1/accounting/posting-rules?size=20',
      '/api/v1/accounting/posting-rules?event_code=FEE&cursor=c&size=10',
    ]);
  });

  it('refuses an id that is not one before it reaches a path', async () => {
    await expect(service.listRuleVersions('../x', { cursor: null, size: 20 })).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('offers usable accounts by code, and keeps one the version already holds', async () => {
    const accounts = [
      account('b', '2'),
      account('a', '1'),
      account('h', '3', 'ACTIVE', 'HEADER'),
      account('i', '4', 'INACTIVE'),
    ];
    getChartIndex.mockResolvedValue({
      accounts: new Map(accounts.map((item) => [item.id, item])),
      truncated: true,
    });
    resolveJournalAccounts.mockResolvedValue(new Map([['i', account('i', '4', 'INACTIVE')]]));
    const options = await service.legAccountOptions(reader(['gl_account.view']), ['i']);
    expect(options.ok && options.value.accounts.map((item) => [item.code, item.usable])).toEqual([
      ['1', true],
      ['2', true],
      ['4', false],
    ]);
    expect(options.ok && options.value.truncated).toBe(true);
  });

  it('reads no chart for a holder who cannot view it', async () => {
    const options = await service.legAccountOptions(reader(['posting_rule.update']), ['i']);
    expect(options).toEqual({ ok: true, value: { accounts: [], truncated: false, hidden: true } });
    expect(getChartIndex).not.toHaveBeenCalled();
  });

  it('reads one page of approved mapping sets, saying when there are more', async () => {
    const set = { id: ID, code: 'KE', name: 'Kenya', status: 'APPROVED' };
    listMappingSets.mockResolvedValue({ items: [set], page: { totalItems: 101 } });
    expect(await service.approvedMappingSets()).toEqual({
      sets: [{ id: ID, code: 'KE', name: 'Kenya' }],
      truncated: true,
    });
    expect(listMappingSets).toHaveBeenCalledWith({ page: 0, size: 100, status: 'APPROVED' });
    listMappingSets.mockRejectedValue(new Error('forbidden'));
    expect(await service.approvedMappingSets()).toBeNull();
  });
});
