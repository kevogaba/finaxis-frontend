import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';

const { apiPost } = vi.hoisted(() => ({
  apiPost: vi.fn<(path: string, body: unknown, key: string) => Promise<unknown>>(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/lib/api/tenant-api', () => ({ apiPost }));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => Promise.resolve({ id: 'u-1' }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile: vi.fn() }));

const { withdrawApplication } = await import('./act-actions');

const MEMBER = '1e000000-0000-4000-8000-000000000001';
const KEY = '0f000000-0000-4000-8000-000000000001';
const sent = (fields: Record<string, string> = {}) => {
  const formData = new FormData();
  for (const [name, value] of Object.entries({
    idempotencyKey: KEY,
    memberId: MEMBER,
    rowVersion: '4',
    reason: ' They moved away. ',
    ...fields,
  })) {
    formData.set(name, value);
  }
  return formData;
};
const refused = (status: number, code: string) => {
  apiPost.mockRejectedValue(new BackendApiError(status, { code, requestId: 'req-1' }));
};

beforeEach(() => vi.resetAllMocks());

describe('withdrawApplication', () => {
  it('sends the reason and the version the page showed, with the form’s key', async () => {
    apiPost.mockResolvedValue({});
    await expect(withdrawApplication(null, sent())).resolves.toMatchObject({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/members/${MEMBER}/withdraw`,
      { row_version: 4, reason: 'They moved away.' },
      KEY,
    );
  });

  it('needs a reason', async () => {
    await expect(withdrawApplication(null, sent({ reason: '  ' }))).resolves.toMatchObject({
      ok: false,
      fieldErrors: { reason: 'Give a reason of at least 3 characters.' },
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    [409, 'member.not_withdrawable', /can no longer be withdrawn/],
    [409, 'member.stale', /changed after you opened this page/],
    [409, 'member.erased', /details were erased/],
  ])('explains a refusal (%i %s)', async (status, code, message) => {
    refused(status, code);
    const result = await withdrawApplication(null, sent());
    expect(result).toMatchObject({ ok: false, code });
    expect(result.ok ? '' : result.formError).toMatch(message);
  });
});
