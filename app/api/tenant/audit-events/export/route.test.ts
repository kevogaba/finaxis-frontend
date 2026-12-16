import { beforeEach, describe, expect, it, vi } from 'vitest';

const { headersMock, requireAuthenticatedUser, apiGetStream } = vi.hoisted(() => ({
  headersMock: vi.fn(),
  requireAuthenticatedUser: vi.fn(),
  apiGetStream: vi.fn(),
}));
vi.mock('next/headers', () => ({ headers: headersMock }));
vi.mock('@/auth/require-authenticated-user', () => ({
  requireAuthenticatedUser,
  UnauthenticatedContextRequestError: class UnauthenticatedContextRequestError extends Error {},
}));
vi.mock('@/lib/api/tenant-api', () => ({ apiGetStream }));

const { GET } = await import('./route');
const { UnauthenticatedContextRequestError } = await import('@/auth/require-authenticated-user');
const { BackendApiError } = await import('@/auth/backend-api');

const exportCsv = (query: string) =>
  GET(new Request(`http://localhost/api/tenant/audit-events/export${query}`));

describe('GET /api/tenant/audit-events/export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    headersMock.mockResolvedValue(new Headers());
    requireAuthenticatedUser.mockResolvedValue({});
  });

  it('forwards only whitelisted filters and streams the platform file through', async () => {
    apiGetStream.mockResolvedValueOnce(
      new Response('occurred_at,action\r\n', {
        headers: {
          'Content-Type': 'text/csv; charset=UTF-8',
          'Content-Disposition': 'attachment; filename="audit-events-07-09-2026.csv"',
          'Set-Cookie': 'leak=1',
        },
      }),
    );
    const response = await exportCsv('?occurred_from=2026-09-01T00:00:00Z&page=2&evil=1');
    expect(apiGetStream).toHaveBeenCalledWith(
      '/api/v1/tenant/audit-events/export?occurred_from=2026-09-01T00%3A00%3A00Z',
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('occurred_at,action\r\n');
    expect(response.headers.get('Content-Type')).toBe('text/csv; charset=UTF-8');
    expect(response.headers.get('Content-Disposition')).toContain('audit-events-07-09-2026.csv');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Set-Cookie')).toBeNull();
  });

  it('refuses without a server-side session, before any platform call', async () => {
    requireAuthenticatedUser.mockRejectedValueOnce(new UnauthenticatedContextRequestError());
    expect((await exportCsv('')).status).toBe(401);
    expect(apiGetStream).not.toHaveBeenCalled();
  });

  it("passes a refusal on as its code and request id, never the platform's detail", async () => {
    apiGetStream.mockRejectedValueOnce(
      new BackendApiError(400, { code: 'audit.export_too_large', requestId: 'req-9' }),
    );
    const response = await exportCsv('?occurred_from=2026-09-01T00:00:00Z');
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: 'audit.export_too_large', requestId: 'req-9' });
  });

  it('answers 502 for anything else', async () => {
    apiGetStream.mockRejectedValueOnce(new Error('boom'));
    const response = await exportCsv('');
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ code: null, requestId: null });
  });
});
