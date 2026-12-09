import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ZodType } from 'zod';
import { tenantPageSchema } from '@/modules/platform-administration/tenants/tenant-contract';
import { globalUserDetailSchema, globalUserPageSchema } from './global-user-contract';
import { parseGlobalUserListQuery } from './global-user-query';

const { apiGet } = vi.hoisted(() => ({
  apiGet: vi.fn<(path: string, schema: ZodType) => Promise<unknown>>(),
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (path: string, schema: ZodType) => apiGet(path, schema),
}));

const service = await import('./global-user-service');

// Lettered, so its upper case differs from it.
const USER = '17000000-0000-4000-8000-0000000000a5';

describe('global user service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists the accounts across institutions', async () => {
    apiGet.mockResolvedValueOnce({ items: [], page: {} });

    await service.listGlobalUsers(parseGlobalUserListQuery(new URLSearchParams('q=esi')));

    expect(apiGet).toHaveBeenCalledTimes(1);
    expect(apiGet.mock.calls[0]?.[0]).toBe(
      '/api/v1/platform/users?q=esi&sort_by=createdAt&sort_dir=DESC&page=0&size=10',
    );
    expect(apiGet.mock.calls[0]?.[1]).toBe(globalUserPageSchema);
  });

  it('reads one account by its lower-case id', async () => {
    apiGet.mockResolvedValueOnce({});

    await service.getGlobalUser(USER.toUpperCase());

    expect(apiGet.mock.calls[0]?.[0]).toBe(`/api/v1/platform/users/${USER}`);
    expect(apiGet.mock.calls[0]?.[1]).toBe(globalUserDetailSchema);
  });

  it('rejects a malformed id before any call', async () => {
    await expect(service.getGlobalUser('../x')).rejects.toThrow();
    await expect(service.getGlobalUser('not-a-uuid')).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('reads one page of 100 institutions by name, the platform organisation included', async () => {
    apiGet.mockResolvedValueOnce({ items: [], page: {} });

    await service.listInstitutionOptions();

    expect(apiGet.mock.calls[0]?.[0]).toBe(
      '/api/v1/platform/tenants?include_platform=true&sort_by=displayName&sort_dir=ASC&page=0&size=100',
    );
    expect(apiGet.mock.calls[0]?.[1]).toBe(tenantPageSchema);
  });
});
