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

const actions = await import('./status-actions');

const KEY = '0f000000-0000-4000-8000-000000000001';
const MEMBER = '1e000000-0000-4000-8000-000000000001';
const REQUEST = '1ed00000-0000-4000-8000-000000000001';
const PATH = `/api/v1/members/${MEMBER}/status-requests`;
const sent = (fields: Record<string, string>) => {
  const formData = new FormData();
  const all = { idempotencyKey: KEY, memberId: MEMBER, rowVersion: '3', ...fields };
  for (const [name, value] of Object.entries(all)) formData.set(name, value);
  return formData;
};

beforeEach(() => vi.resetAllMocks());

describe('status changes', () => {
  it('are asked for with a reason, on the member’s version', async () => {
    apiPost.mockResolvedValue({});
    await actions.askStatusChange(null, sent({ kind: 'SUSPEND', reason: ' Fraud is suspected. ' }));
    expect(apiPost).toHaveBeenCalledWith(
      PATH,
      { kind: 'SUSPEND', reason: 'Fraud is suspected.', row_version: 3 },
      KEY,
    );
    await expect(
      actions.askStatusChange(null, sent({ kind: 'SUSPEND', reason: 'no' })),
    ).resolves.toMatchObject({ ok: false });
    expect(apiPost).toHaveBeenCalledTimes(1);
  });

  it('are decided on the request’s own version', async () => {
    apiPost.mockResolvedValue({});
    const at = { requestId: REQUEST };
    await actions.approveStatusChange(null, sent(at));
    expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/${REQUEST}/approve`, { row_version: 3 }, KEY);
    await actions.withdrawStatusChange(null, sent(at));
    expect(apiPost).toHaveBeenLastCalledWith(
      `${PATH}/${REQUEST}/withdraw`,
      { row_version: 3 },
      KEY,
    );
    await actions.rejectStatusChange(null, sent({ ...at, reason: 'Not proven.' }));
    expect(apiPost).toHaveBeenLastCalledWith(
      `${PATH}/${REQUEST}/reject`,
      { row_version: 3, reason: 'Not proven.' },
      KEY,
    );
  });

  it.each([
    [409, 'member.status_request_not_allowed', /status changed/],
    [409, 'member.status_request_pending', /already waiting/],
    [409, 'member.status_request_not_pending', /already decided or withdrawn/],
    [409, 'member.status_request_stale', /reload the page/],
    [403, 'member.status_checker_is_requester', /somebody else/],
    [403, 'member.status_request_not_requester', /Only the person who asked/],
    [409, 'member.stale', /reload the page/],
    [409, 'member.erased', /erased/],
  ])('explain a refusal (%i %s)', async (status, code, message) => {
    apiPost.mockRejectedValue(new BackendApiError(status, { code, requestId: 'req-1' }));
    const result = await actions.approveStatusChange(null, sent({ requestId: REQUEST }));
    if (result.ok) throw new Error('refused');
    expect(result.formError).toMatch(message);
  });
});
