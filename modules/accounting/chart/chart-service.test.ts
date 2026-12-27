import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WHOLE_CHART } from './chart-query';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));

const service = await import('./chart-service');

const ID = '0c000000-0000-4000-8000-000000000001';
const base = WHOLE_CHART;

describe('chart service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists the first page with only the size when no cursor or control is set', async () => {
    apiGet.mockResolvedValueOnce({ items: [], next_cursor: null, page_size: 20 });
    await service.listGlAccounts(base);
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/accounting/gl-accounts?size=20',
      expect.anything(),
    );
  });

  it('adds the cursor and the control filter when they are set', async () => {
    apiGet.mockResolvedValueOnce({ items: [], next_cursor: null, page_size: 50 });
    await service.listGlAccounts({ ...base, cursor: '1000.01', size: 50, control: true });
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/accounting/gl-accounts?cursor=1000.01&size=50&control=true',
      expect.anything(),
    );
  });

  it('sends the status, class and balance watch', async () => {
    apiGet.mockResolvedValueOnce({ items: [], nextCursor: null, pageSize: 20 });
    await service.listGlAccounts({
      ...base,
      status: 'ACTIVE',
      accountClass: 'ASSET',
      balanceWatch: 'SUSPENSE',
    });
    expect(apiGet).toHaveBeenLastCalledWith(
      '/api/v1/accounting/gl-accounts?size=20&status=ACTIVE&account_class=ASSET&balance_watch=SUSPENSE',
      expect.anything(),
    );
  });

  it('sends the search with its spaces', async () => {
    apiGet.mockResolvedValueOnce({ items: [], nextCursor: null, pageSize: 20 });
    await service.listGlAccounts({ ...base, search: 'petty cash' });
    expect(apiGet).toHaveBeenLastCalledWith(
      '/api/v1/accounting/gl-accounts?size=20&q=petty+cash',
      expect.anything(),
    );
  });

  it('sends control=false, not an absent filter, when only non-control accounts are asked for', async () => {
    apiGet.mockResolvedValueOnce({ items: [], next_cursor: null, page_size: 20 });
    await service.listGlAccounts({ ...base, control: false });
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/accounting/gl-accounts?size=20&control=false',
      expect.anything(),
    );
  });

  it('reads one account by a validated id only; a malformed id rejects', async () => {
    apiGet.mockResolvedValueOnce({});
    await service.getGlAccount(ID);
    expect(apiGet).toHaveBeenCalledWith(`/api/v1/accounting/gl-accounts/${ID}`, expect.anything());
    await expect(service.getGlAccount('../../tenant')).rejects.toThrow();
    expect(apiGet).toHaveBeenCalledTimes(1);
  });

  it('returns the ancestry items, root first', async () => {
    apiGet.mockResolvedValueOnce({ items: [] });
    await expect(service.getAncestry(ID)).resolves.toEqual([]);
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/accounting/gl-accounts/${ID}/ancestry`,
      expect.anything(),
    );
  });
});
