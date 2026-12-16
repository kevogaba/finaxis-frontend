import { beforeEach, describe, expect, it, vi } from 'vitest';

const { headersMock, requireAuthenticatedUser, searchTenant } = vi.hoisted(() => ({
  headersMock: vi.fn(),
  requireAuthenticatedUser: vi.fn(),
  searchTenant: vi.fn(),
}));
vi.mock('next/headers', () => ({ headers: headersMock }));
vi.mock('@/auth/require-authenticated-user', () => ({
  requireAuthenticatedUser,
  UnauthenticatedContextRequestError: class UnauthenticatedContextRequestError extends Error {},
}));
vi.mock('@/modules/administration/search/search-service', () => ({ searchTenant }));

const { GET } = await import('./route');
const { UnauthenticatedContextRequestError } = await import('@/auth/require-authenticated-user');
const { BackendApiError } = await import('@/auth/backend-api');

const search = (query: string) => GET(new Request(`http://localhost/api/tenant/search${query}`));

describe('GET /api/tenant/search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    headersMock.mockResolvedValue(new Headers());
    requireAuthenticatedUser.mockResolvedValue({});
  });

  it('passes the trimmed query on and forbids caching', async () => {
    searchTenant.mockResolvedValueOnce({ roles: [] });
    const response = await search('?q=%20gr%20');
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ roles: [] });
    expect(searchTenant).toHaveBeenCalledWith('gr');
  });

  it('refuses a short query before authenticating', async () => {
    const response = await search('?q=g');
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: 'invalid_parameter', requestId: null });
    expect(requireAuthenticatedUser).not.toHaveBeenCalled();
  });

  it('refuses without a session', async () => {
    requireAuthenticatedUser.mockRejectedValueOnce(new UnauthenticatedContextRequestError());
    expect((await search('?q=gr')).status).toBe(401);
    expect(searchTenant).not.toHaveBeenCalled();
  });

  it('passes a backend refusal on by code, and maps the rest to 502', async () => {
    searchTenant.mockRejectedValueOnce(new BackendApiError(403, { code: 'forbidden' }));
    const refused = await search('?q=gr');
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ code: 'forbidden', requestId: null });
    searchTenant.mockRejectedValueOnce(new Error('schema drift'));
    expect((await search('?q=gr')).status).toBe(502);
  });
});
