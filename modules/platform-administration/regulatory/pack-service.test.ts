import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));

const service = await import('./pack-service');

describe('pack service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists one country's active packs at the backend's page maximum", async () => {
    apiGet.mockResolvedValueOnce({ items: [], page: {} });
    await service.listCountryPacks('KE', 'ACTIVE');
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/platform/regulatory-packs?market_code=KE&status=ACTIVE&size=100',
      expect.anything(),
    );
  });
});
