import { describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn();
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));

const { getFileLayout, listFileLayouts } = await import('./file-layout-service');
const { fileLayoutPageSchema, fileLayoutSchema } = await import('./file-layout-contract');

const ID = '5e000000-0000-4000-8000-000000000001';

describe('file layout service', () => {
  it('lists one bounded page, and reads one layout by its id', async () => {
    apiGet.mockResolvedValue('parsed');
    await expect(listFileLayouts({ page: 0, size: 20 })).resolves.toBe('parsed');
    expect(apiGet).toHaveBeenLastCalledWith(
      '/api/v1/tenant/payment-file-profiles?page=0&size=20',
      fileLayoutPageSchema,
    );
    await expect(getFileLayout(ID)).resolves.toBe('parsed');
    expect(apiGet).toHaveBeenLastCalledWith(
      `/api/v1/tenant/payment-file-profiles/${ID}`,
      fileLayoutSchema,
    );
  });

  it('never sends a malformed id', async () => {
    apiGet.mockClear();
    await expect(getFileLayout('../members')).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });
});
