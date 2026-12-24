import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn();
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));

const { getBylawVersion, latestBylawVersion, listBylawVersions } = await import('./bylaw-service');
const { bylawPageSchema, bylawVersionSchema } = await import('./bylaw-contract');

const ID = '0195f2a0-1111-7000-8000-000000000001';

beforeEach(() => {
  apiGet.mockReset();
});

describe('by-law service', () => {
  it('lists one bounded page', async () => {
    apiGet.mockResolvedValueOnce({ marker: 'page' });
    await expect(listBylawVersions({ status: 'PENDING', page: 0, size: 10 })).resolves.toEqual({
      marker: 'page',
    });
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/tenant/bylaws?status=PENDING&page=0&size=10',
      bylawPageSchema,
    );
  });

  it('reads one version by its id, and never sends a malformed one', async () => {
    apiGet.mockResolvedValueOnce({ marker: 'one' });
    await expect(getBylawVersion(ID)).resolves.toEqual({ marker: 'one' });
    expect(apiGet).toHaveBeenCalledWith(`/api/v1/tenant/bylaws/${ID}`, bylawVersionSchema);

    apiGet.mockClear();
    await expect(getBylawVersion('../users')).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('reads the newest version of a status, or null', async () => {
    apiGet.mockResolvedValueOnce({ items: [{ id: ID }] });
    await expect(latestBylawVersion('APPROVED')).resolves.toEqual({ id: ID });
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/tenant/bylaws?status=APPROVED&page=0&size=1',
      bylawPageSchema,
    );

    apiGet.mockResolvedValueOnce({ items: [] });
    await expect(latestBylawVersion('PENDING')).resolves.toBeNull();
  });
});
