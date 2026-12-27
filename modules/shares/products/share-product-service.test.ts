import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn<(path: string) => Promise<unknown>>();
const readMakerCheckerSwitch = vi.fn();
const getMappingSet = vi.fn();
const approvedMappingSets = vi.fn();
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
vi.mock('@/modules/administration/settings/settings-service', () => ({
  readMakerCheckerSwitch: (...args: unknown[]) => readMakerCheckerSwitch(...args) as unknown,
}));
vi.mock('@/modules/accounting/mapping-sets/mapping-service', () => ({
  getMappingSet: (id: string) => getMappingSet(id) as unknown,
}));
vi.mock('@/modules/accounting/posting-rules/posting-rule-service', () => ({
  approvedMappingSets: () => approvedMappingSets() as unknown,
}));

const service = await import('./share-product-service');

const A = '5a000000-0000-4000-8000-000000000001';
const B = '5a000000-0000-4000-8000-000000000002';
const holder = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('newestTerms', () => {
  it('reads one version a product, and leaves out one it cannot read', async () => {
    apiGet.mockImplementation((path) =>
      path.includes(A)
        ? Promise.resolve({ items: [{ id: 'v' }] })
        : Promise.reject(new Error('no')),
    );
    expect([...(await service.newestTerms([A, B]))]).toEqual([[A, { id: 'v' }]]);
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/tenant/share-products/${A}/versions?page=0&size=1`,
    );
  });
});

describe('mappingSetNames', () => {
  it('names each set once, and falls back to a short id', async () => {
    getMappingSet.mockImplementation((id: string) =>
      id === A ? Promise.resolve({ name: 'Shares', code: 'SH' }) : Promise.reject(new Error('no')),
    );
    const name = await service.mappingSetNames([A, A, B], holder('account_mapping.view'));
    expect(name(A)).toBe('Shares (SH)');
    expect(name(B)).toMatch(/^Set /);
    expect(getMappingSet).toHaveBeenCalledTimes(2);
  });

  it('reads nothing without the permission', async () => {
    const name = await service.mappingSetNames([A], holder());
    expect(name(A)).toMatch(/^Set /);
    expect(getMappingSet).not.toHaveBeenCalled();
    expect(await service.mappingSetOptions(holder())).toBeNull();
    expect(approvedMappingSets).not.toHaveBeenCalled();
  });
});

describe('readTermsSwitch', () => {
  it('reads the setting for the proposer of pending terms alone', async () => {
    readMakerCheckerSwitch.mockResolvedValue('off');
    const pending = { status: 'PENDING', proposedBy: A } as const;
    expect(await service.readTermsSwitch(pending, B, holder())).toBe('on');
    expect(await service.readTermsSwitch({ ...pending, status: 'APPROVED' }, A, holder())).toBe(
      'on',
    );
    expect(readMakerCheckerSwitch).not.toHaveBeenCalled();
    expect(await service.readTermsSwitch(pending, A, holder())).toBe('off');
    expect(readMakerCheckerSwitch).toHaveBeenCalledWith('share_products', holder());
  });
});

describe('a malformed id', () => {
  it('rejects instead of reaching the platform', async () => {
    await expect(service.getShareProduct('../x')).rejects.toThrow();
    await expect(service.getShareTerms('nope')).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });
});
