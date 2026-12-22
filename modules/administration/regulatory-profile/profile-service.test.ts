import { describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn();
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));

const { getRegulatoryProfile } = await import('./profile-service');
const { regulatoryProfileSchema } = await import('./profile-contract');

describe('regulatory profile service', () => {
  it('reads the tenant profile at its one path, parsed by the profile contract, naming no tenant', async () => {
    apiGet.mockResolvedValueOnce({ marker: 'parsed' });

    await expect(getRegulatoryProfile()).resolves.toEqual({ marker: 'parsed' });
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/tenant/regulatory-profile',
      regulatoryProfileSchema,
    );
  });
});
