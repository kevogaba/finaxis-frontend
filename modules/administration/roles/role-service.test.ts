import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));

const service = await import('./role-service');

const ROLE = '09000000-0000-4000-8000-000000000007';
const USER = '09000000-0000-4000-8000-000000000004';

describe('role service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads by validated ids only; a malformed id rejects (a load() failure)', async () => {
    apiGet.mockResolvedValueOnce({});
    await service.getRole(ROLE);
    expect(apiGet).toHaveBeenCalledWith(`/api/v1/tenant/roles/${ROLE}`, expect.anything());
    await expect(service.getRole('../../tenant')).rejects.toThrow();
    await expect(service.listRolePermissions('../x', { page: 0, size: 10 })).rejects.toThrow();
    await expect(
      service.listRoleAssignments({ userId: 'not-a-uuid' }, { page: 0, size: 10 }),
    ).rejects.toThrow();
    expect(apiGet).toHaveBeenCalledTimes(1);
  });

  it('lists role assignments with snake_case filters (10 and 12 read by user)', async () => {
    apiGet.mockResolvedValueOnce({ items: [], page: {} });
    await service.listRoleAssignments(
      { userId: USER, scopeType: 'BRANCH', status: 'ACTIVE' },
      { page: 1, size: 20 },
    );
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/tenant/role-assignments?user_id=${USER}&scope_type=BRANCH&status=ACTIVE&page=1&size=20`,
      expect.anything(),
    );
  });

  it('counts with one size=1 read each, or null when unreadable (BG-15)', async () => {
    apiGet.mockResolvedValueOnce({ items: [], page: { totalItems: 4 } });
    await expect(service.countRolePermissions(ROLE)).resolves.toBe(4);
    expect(apiGet).toHaveBeenLastCalledWith(
      `/api/v1/tenant/roles/${ROLE}/permissions?page=0&size=1`,
      expect.anything(),
    );
    apiGet.mockResolvedValueOnce({ items: [], page: { totalItems: 2 } });
    await expect(service.countActiveRoleAssignments(ROLE)).resolves.toBe(2);
    expect(apiGet).toHaveBeenLastCalledWith(
      `/api/v1/tenant/role-assignments?role_id=${ROLE}&status=ACTIVE&page=0&size=1`,
      expect.anything(),
    );
    apiGet.mockRejectedValueOnce(new Error('forbidden'));
    await expect(service.countRolePermissions(ROLE)).resolves.toBeNull();
  });

  it('answers whether a user holds a role with one size=1 ACTIVE read, null when unreadable', async () => {
    apiGet.mockResolvedValueOnce({ items: [{}], page: { totalItems: 1 } });
    await expect(service.holdsRole(ROLE, USER)).resolves.toBe(true);
    expect(apiGet).toHaveBeenLastCalledWith(
      `/api/v1/tenant/role-assignments?user_id=${USER}&role_id=${ROLE}&status=ACTIVE&page=0&size=1`,
      expect.anything(),
    );
    apiGet.mockResolvedValueOnce({ items: [], page: { totalItems: 0 } });
    await expect(service.holdsRole(ROLE, USER)).resolves.toBe(false);
    apiGet.mockRejectedValueOnce(new Error('forbidden'));
    // Not knowing is not "no".
    await expect(service.holdsRole(ROLE, USER)).resolves.toBeNull();
  });

  it('reads the catalogue page by page, code-sorted — or null', async () => {
    const path = (n: number) =>
      `/api/v1/tenant/permissions?page=${n}&size=100&sort_by=permissionCode&sort_dir=ASC`;
    apiGet.mockResolvedValueOnce({ items: [{ code: 'a' }], page: { hasNext: true } });
    apiGet.mockResolvedValueOnce({ items: [{ code: 'b' }], page: { hasNext: false } });
    await expect(service.getPermissionCatalogue()).resolves.toEqual({
      items: [{ code: 'a' }, { code: 'b' }],
      page: { hasNext: false },
    });
    expect(apiGet).toHaveBeenCalledWith(path(0), expect.anything());
    expect(apiGet).toHaveBeenCalledWith(path(1), expect.anything());
  });

  it('stops at the ceiling and says the catalogue is truncated', async () => {
    apiGet.mockResolvedValue({ items: [{ code: 'x' }], page: { hasNext: true } });
    const catalogue = await service.getPermissionCatalogue();
    expect(apiGet).toHaveBeenCalledTimes(5);
    expect(catalogue?.items).toHaveLength(5);
    expect(catalogue?.page.hasNext).toBe(true);
    apiGet.mockReset();
  });

  it('answers null when any catalogue page is unreadable', async () => {
    apiGet.mockResolvedValueOnce({ items: [], page: { hasNext: true } });
    apiGet.mockRejectedValueOnce(new Error('forbidden'));
    await expect(service.getPermissionCatalogue()).resolves.toBeNull();
  });

  it('collects every granted code in one bounded read', async () => {
    apiGet.mockResolvedValueOnce({
      items: [{ permissionCode: 'cob.start' }, { permissionCode: 'branch.view' }],
      page: {},
    });
    await expect(service.listGrantedCodes(ROLE)).resolves.toEqual(
      new Set(['cob.start', 'branch.view']),
    );
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/tenant/roles/${ROLE}/permissions?page=0&size=100`,
      expect.anything(),
    );
  });

  it('answers null, not a partial set, when the grants do not fit one page', async () => {
    apiGet.mockResolvedValueOnce({
      items: [{ permissionCode: 'cob.start' }],
      page: { hasNext: true },
    });
    await expect(service.listGrantedCodes(ROLE)).resolves.toBeNull();
  });
});
