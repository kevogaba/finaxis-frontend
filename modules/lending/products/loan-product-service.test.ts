import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn<(path: string) => Promise<unknown>>();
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

const service = await import('./loan-product-service');
const { versionFixture } = await import('./loan-product-fixtures');

const A = '64000000-0000-4000-8000-0000000000a1';
const B = '64000000-0000-4000-8000-0000000000b2';
const NOW = '64000000-0000-4000-8000-0000000000c3';
const product = (id: string) => ({
  id,
  code: 'NORMAL',
  name: 'Normal loan',
  currencyCode: 'KES',
  inForceId: NOW,
  pendingId: null,
});
const reader = { permissions: ['loan_policy.view'], tenantPermissions: ['loan_policy.view'] };
const nobody = { permissions: [], tenantPermissions: [] };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('rulesOf', () => {
  it('reads one product a row, and leaves out one it cannot read', async () => {
    apiGet.mockImplementation((path) =>
      path.includes(A)
        ? Promise.resolve({ items: [versionFixture({ id: NOW })] })
        : Promise.reject(new Error('no')),
    );
    const rules = await service.rulesOf([product(A), product(B)]);
    expect([...rules.keys()]).toEqual([A]);
    expect(rules.get(A)?.inForce?.id).toBe(NOW);
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/tenant/loan-products/${A}/versions?page=0&size=100`,
    );
  });

  it('reads the version in force when 100 later ones came to nothing', async () => {
    apiGet.mockImplementation((path) =>
      Promise.resolve(
        path.includes(NOW)
          ? versionFixture({ id: NOW })
          : { items: [versionFixture({ id: 'refused', status: 'REJECTED' })] },
      ),
    );
    const rules = await service.rulesOf([product(A)]);
    expect(rules.get(A)).toMatchObject({ inForce: { id: NOW }, approved: { id: NOW } });
  });
});

describe('the approval rules', () => {
  it('are named once each, with a short id for one that cannot be read', async () => {
    apiGet.mockImplementation((path) =>
      path.endsWith(A)
        ? Promise.resolve({ id: A, code: 'STANDARD', name: 'Standard loans' })
        : Promise.reject(new Error('no')),
    );
    const name = await service.policyNames([A, A, B], reader);
    expect(apiGet).toHaveBeenCalledTimes(2);
    expect(name(A)).toBe('Standard loans (STANDARD)');
    expect(name(B)).toMatch(/^Approval rules /);
  });

  it('are not asked for without the permission', async () => {
    expect((await service.policyNames([A], nobody))(A)).toMatch(/^Approval rules /);
    expect(await service.policyOptions(nobody)).toBeNull();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('say when there are more than the picker holds', async () => {
    apiGet.mockResolvedValue({ items: [], page: { totalPages: 2 } });
    expect(await service.policyOptions(reader)).toEqual({ policies: [], truncated: true });
    expect(apiGet).toHaveBeenCalledWith(expect.stringContaining('status=APPROVED'));
  });
});

describe('a malformed id', () => {
  it('rejects instead of reaching the platform', async () => {
    await expect(service.getLoanProduct('../x')).rejects.toThrow();
    await expect(service.getLoanVersion('nope')).rejects.toThrow();
    await expect(service.listLoanVersions('nope', { page: 0, size: 20 })).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });
});
