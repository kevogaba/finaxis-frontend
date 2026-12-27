import { beforeEach, describe, expect, it, vi } from 'vitest';

const { requireAuthenticatedUser, apiGetStream } = vi.hoisted(() => ({
  requireAuthenticatedUser: vi.fn(),
  apiGetStream: vi.fn(),
}));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/auth/require-authenticated-user', () => ({
  requireAuthenticatedUser,
  UnauthenticatedContextRequestError: class UnauthenticatedContextRequestError extends Error {},
}));
vi.mock('@/lib/api/tenant-api', () => ({ apiGetStream, apiGet: vi.fn() }));

const { GET } = await import('./route');
const { UnauthenticatedContextRequestError } = await import('@/auth/require-authenticated-user');

const BRANCH = '0196c8a2-7d2f-7b1e-8a55-000000000001';
const PERIOD = '22222222-2222-4222-8222-222222222222';
const PLATFORM = '/api/v1/accounting/reports/trial-balance/export';
const exportCsv = (query: string) =>
  GET(new Request(`http://localhost/api/tenant/accounting/trial-balance/export?${query}`));

describe('GET /api/tenant/accounting/trial-balance/export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAuthenticatedUser.mockResolvedValue({});
    apiGetStream.mockImplementation(() => Promise.resolve(new Response('csv')));
  });

  it('sends wire dates, the branch and the closing journals choice, and nothing else from the URL', async () => {
    const response = await exportCsv(
      `from=2026-01-01&to=2026-09-07&branch_id=${BRANCH}&exclude_closing_journals=true&evil=1`,
    );
    expect(response.status).toBe(200);
    expect(apiGetStream).toHaveBeenCalledWith(
      `${PLATFORM}?from=01-01-2026&to=07-09-2026&branch_id=${BRANCH}&exclude_closing_journals=true`,
    );
  });

  it('sends a period alone', async () => {
    await exportCsv(`fiscal_period_id=${PERIOD}`);
    expect(apiGetStream).toHaveBeenCalledWith(`${PLATFORM}?fiscal_period_id=${PERIOD}`);
  });

  it('refuses half a window, and a branch it cannot read, without asking the platform', async () => {
    expect((await exportCsv('from=2026-01-01')).status).toBe(400);
    expect((await exportCsv(`fiscal_period_id=${PERIOD}&branch_id=junk`)).status).toBe(400);
    expect(apiGetStream).not.toHaveBeenCalled();
  });

  it('refuses without a session', async () => {
    requireAuthenticatedUser.mockRejectedValueOnce(new UnauthenticatedContextRequestError());
    expect((await exportCsv(`fiscal_period_id=${PERIOD}`)).status).toBe(401);
    expect(apiGetStream).not.toHaveBeenCalled();
  });
});
