import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GlAccount } from '../chart/chart-contract';

const { apiGet, getChartIndex, resolveJournalAccounts } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  getChartIndex: vi.fn(),
  resolveJournalAccounts: vi.fn(),
}));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));
vi.mock('@/lib/api/load', () => ({
  load: async (promise: Promise<unknown>) => ({ ok: true, value: await promise }),
}));
vi.mock('../journals/account-options', () => ({ getChartIndex, resolveJournalAccounts }));

const service = await import('./mapping-service');
const ID = '0c000000-0000-4000-8000-000000000001';

const account = (code: string, overrides: Partial<GlAccount> = {}) =>
  ({
    id: code,
    code,
    name: code,
    accountClass: 'ASSET',
    usage: 'POSTABLE',
    status: 'ACTIVE',
    designation: null,
    isControlAccount: false,
    currencyCode: 'KES',
    ...overrides,
  }) as GlAccount;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('mapping service', () => {
  it('sends the status only when it is set', async () => {
    apiGet.mockResolvedValue({});
    await service.listMappingSets({ page: 0, size: 20, status: null });
    await service.listMappingSets({ page: 1, size: 10, status: 'APPROVED' });
    expect(apiGet.mock.calls.map(([path]) => String(path).split('?')[1])).toEqual([
      'page=0&size=20',
      'page=1&size=10&status=APPROVED',
    ]);
  });

  it('refuses a malformed id before any request', async () => {
    await expect(service.getMappingSet('../x')).rejects.toThrow();
    await expect(service.listMappings('../x')).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('offers usable accounts by code, and the ones a draft holds whatever their state', async () => {
    const index = [account('2'), account('1'), account('3', { usage: 'HEADER' })];
    getChartIndex.mockResolvedValue({
      accounts: new Map(index.map((entry) => [entry.id, entry])),
      truncated: true,
    });
    const held = account('9', { status: 'INACTIVE' });
    resolveJournalAccounts.mockResolvedValue(new Map([[held.id, held]]));
    const options = await service.mappingAccountOptions([held.id]);
    expect(options).toMatchObject({ ok: true, value: { truncated: true } });
    if (options.ok) {
      expect(options.value.accounts.map((entry) => [entry.code, entry.usable])).toEqual([
        ['1', true],
        ['2', true],
        ['9', false],
      ]);
    }
  });

  it('reads the sets on the wire and keeps a status it does not know', async () => {
    const { mappingSetSchema } = await import('./mapping-contract');
    const wire = {
      id: ID,
      code: 'KE-1',
      name: 'Kenya',
      description: null,
      status: 'FROZEN',
      status_reason: 'why',
      created_by: ID,
      submitted_by: ID,
      submitted_at: '2026-12-01T08:00:00Z',
      decided_by: null,
      decided_at: null,
      retired_by: null,
      retired_at: null,
      row_version: 2,
    };
    expect(mappingSetSchema.parse(wire)).toMatchObject({
      status: 'FROZEN',
      statusReason: 'why',
      submittedAt: '2026-12-01T08:00:00Z',
      rowVersion: 2,
    });
    expect(mappingSetSchema.safeParse({ ...wire, row_version: undefined }).success).toBe(false);
  });
});
