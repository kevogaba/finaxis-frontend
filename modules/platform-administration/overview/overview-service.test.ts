import { beforeEach, describe, expect, it, vi } from 'vitest';
import { platformPendingCountSchema } from '../tenants/tenant-contract';

const { apiGet, listGlobalUsers, listTenants } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  listGlobalUsers: vi.fn(),
  listTenants: vi.fn(),
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));
vi.mock('../tenants/tenant-service', () => ({
  listTenants: (...args: unknown[]) => listTenants(...args) as unknown,
}));
// A literal: vi.mock is hoisted above the constants.
vi.mock('@/config/env.server', () => ({
  serverEnv: { PLATFORM_ORGANISATION_ID: '00000000-0000-0000-0000-00000000000A' },
}));
vi.mock('../users/global-user-service', () => ({
  listGlobalUsers: (...args: unknown[]) => listGlobalUsers(...args) as unknown,
}));

const service = await import('./overview-service');

const page = (totalItems: number) => ({ items: [], page: { totalItems } });

describe('overview service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('previews a status oldest first', async () => {
    const read = page(7);
    listTenants.mockResolvedValueOnce(read);
    await expect(service.listTenantsInStatus('PENDING_APPROVAL', 5)).resolves.toBe(read);
    expect(listTenants).toHaveBeenCalledTimes(1);
    expect(listTenants).toHaveBeenCalledWith({
      status: 'PENDING_APPROVAL',
      sort: { by: 'createdAt', dir: 'ASC' },
      page: 0,
      size: 5,
    });
  });

  it('counts a status from one size=1 read', async () => {
    listTenants.mockResolvedValueOnce(page(12));
    await expect(service.countTenantsInStatus('ACTIVE')).resolves.toBe(12);
    expect(listTenants).toHaveBeenCalledTimes(1);
    expect(listTenants).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'ACTIVE', page: 0, size: 1 }),
    );
  });

  it("counts platform operators with the directory's own filters for the platform organisation", async () => {
    listGlobalUsers.mockResolvedValueOnce(page(4));
    await expect(service.countPlatformOperators()).resolves.toBe(4);
    expect(listGlobalUsers).toHaveBeenCalledTimes(1);
    // The tile's link opens the same filters, so its count and the list are one set.
    expect(listGlobalUsers).toHaveBeenCalledWith({
      userStatus: 'ACTIVE',
      organisationId: '00000000-0000-0000-0000-00000000000a',
      sort: { by: 'createdAt', dir: 'DESC' },
      page: 0,
      size: 1,
    });
  });

  // BG-22: the bell's count, from the platform's count route.
  it('reads the pending institutions the caller could approve from the count route', async () => {
    apiGet.mockResolvedValueOnce(1);
    await expect(service.readPlatformPendingCount()).resolves.toBe(1);
    expect(apiGet).toHaveBeenCalledExactlyOnceWith(
      '/api/v1/platform/approvals/pending-count',
      platformPendingCountSchema,
    );
  });

  it('rejects when the read fails (the page shows the failure)', async () => {
    listTenants.mockRejectedValueOnce(new Error('service unavailable'));
    await expect(service.listTenantsInStatus('DRAFT', 5)).rejects.toThrow('service unavailable');
    listTenants.mockRejectedValueOnce(new Error('service unavailable'));
    await expect(service.countTenantsInStatus('SUSPENDED')).rejects.toThrow('service unavailable');
    listGlobalUsers.mockRejectedValueOnce(new Error('service unavailable'));
    await expect(service.countPlatformOperators()).rejects.toThrow('service unavailable');
    apiGet.mockRejectedValueOnce(new Error('service unavailable'));
    await expect(service.readPlatformPendingCount()).rejects.toThrow('service unavailable');
  });
});
