import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn<(path: string) => Promise<unknown>>();
const getBusinessDate = vi.fn();
vi.mock('@/lib/api/tenant-api', () => ({ apiGet: (path: string) => apiGet(path) }));
vi.mock('@/lib/api/load', () => ({
  load: async (read: Promise<unknown>) => {
    try {
      return { ok: true, value: await read };
    } catch {
      return { ok: false, problem: { code: 'x' } };
    }
  },
}));
vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('Africa/Nairobi'),
}));
vi.mock('@/modules/administration/business-date/business-date-service', () => ({
  getBusinessDate: () => getBusinessDate() as unknown,
}));

const service = await import('./deposit-product-service');
const { rulesFixture } = await import('./deposit-product-fixtures');

const A = '60000000-0000-4000-8000-0000000000a1';
const B = '60000000-0000-4000-8000-0000000000b2';
const holder = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('rulesOf', () => {
  it('reads one product a row on the business date, and leaves out one it cannot read', async () => {
    getBusinessDate.mockResolvedValue({ date: '31-12-2026' });
    const old = rulesFixture({ id: 'old', status: 'SUPERSEDED', effectiveTo: '31-12-2026' });
    const next = rulesFixture({ id: 'next', effectiveFrom: '01-01-2027' });
    apiGet.mockImplementation((path) =>
      path.includes(A) ? Promise.resolve({ items: [next, old] }) : Promise.reject(new Error('no')),
    );
    const rules = await service.rulesOf('savings', [A, B], holder('business_date.view'));
    expect([...rules.keys()]).toEqual([A]);
    expect(rules.get(A)?.inForce?.id).toBe('old');
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/tenant/savings-products/${A}/versions?page=0&size=100`,
    );
  });

  it('asks for no business date a reader may not see', async () => {
    apiGet.mockResolvedValue({ items: [] });
    await service.rulesOf('bosa', [A], holder());
    expect(getBusinessDate).not.toHaveBeenCalled();
    expect(apiGet).toHaveBeenCalledWith(expect.stringContaining('/bosa-products/'));
  });
});

describe('a malformed id', () => {
  it('rejects instead of reaching the platform', async () => {
    await expect(service.getDepositProduct('savings', '../x')).rejects.toThrow();
    await expect(service.getProductRules('bosa', 'nope')).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });
});
