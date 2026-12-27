import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn();
const getEmployer = vi.fn();
const getShareProduct = vi.fn();
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));
vi.mock('@/lib/api/load', () => ({
  load: async (read: Promise<unknown>) => {
    try {
      return { ok: true, value: await read };
    } catch {
      return { ok: false, problem: { code: 'unavailable' } };
    }
  },
}));
vi.mock('@/modules/members/employers/employer-service', () => ({
  getEmployer: (id: string) => getEmployer(id) as unknown,
}));
vi.mock('@/modules/shares/products/share-product-service', () => ({
  getShareProduct: (id: string) => getShareProduct(id) as unknown,
}));

const { employerNames, getObligations, getReceipt, getSlip, namedParts } =
  await import('./receipt-service');

const ID = '5f000000-0000-4000-8000-000000000101';
const everywhere = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('receipt service', () => {
  it('never sends a malformed id', async () => {
    await getSlip(ID);
    await getObligations(ID, '1200.50');
    expect(apiGet.mock.calls.map(([path]: unknown[]) => path)).toEqual([
      `/api/v1/receipts/${ID}/slip`,
      `/api/v1/members/${ID}/obligations?amount=1200.50`,
    ]);
    await expect(getReceipt('../x')).rejects.toThrow();
    await expect(getObligations('../x', '1')).rejects.toThrow();
    expect(apiGet).toHaveBeenCalledTimes(2);
  });

  it('reads each employer once, and only for who may view them', async () => {
    getEmployer.mockImplementation((id: string) =>
      id === 'a' ? Promise.resolve({ name: 'Tea Factory' }) : Promise.reject(new Error('no')),
    );
    await expect(employerNames(['a'], everywhere())).resolves.toEqual(new Map());
    expect(getEmployer).not.toHaveBeenCalled();
    const names = await employerNames(['a', 'a', 'b'], everywhere('employer.view'));
    expect(names).toEqual(new Map([['a', 'Tea Factory']]));
    expect(getEmployer).toHaveBeenCalledTimes(2);
  });

  it('names shares by their product, where the reader may see it', async () => {
    getShareProduct.mockResolvedValue({ name: 'Ordinary shares' });
    const parts = [
      { type: 'SHARES' as const, reference: 'p' },
      { type: 'HELD' as const, reference: 'm' },
    ];
    const names = async (...codes: string[]) =>
      (await namedParts(parts, everywhere(...codes))).map(({ name }) => name);
    await expect(names()).resolves.toEqual(['Shares', 'Held for the member']);
    await expect(names('share_product.view')).resolves.toEqual([
      'Ordinary shares',
      'Held for the member',
    ]);
    getShareProduct.mockRejectedValue(new Error('down'));
    await expect(names('share_product.view')).resolves.toEqual(['Shares', 'Held for the member']);
  });
});
