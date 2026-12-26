import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';

const { apiPost, apiPut } = vi.hoisted(() => ({
  apiPost: vi.fn<(path: string, body: unknown, key: string) => Promise<unknown>>(),
  apiPut: vi.fn<(path: string, body: unknown, key: string) => Promise<unknown>>(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/lib/api/tenant-api', () => ({ apiPost, apiPut }));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => Promise.resolve({ id: 'u-1' }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile: vi.fn() }));

const actions = await import('./switch-request-actions');

const KEY = '0f000000-0000-4000-8000-000000000001';
const ID = '1f000000-0000-4000-8000-000000000001';
const SWITCH = 'require_maker_checker_for_member_status';
const PATH = '/api/v1/tenant/maker-checker-switch-requests';
const sent = (fields: Record<string, string>) => {
  const formData = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    formData.set(name, value);
  }
  return formData;
};

beforeEach(() => vi.resetAllMocks());

describe('second-person checks', () => {
  it('are turned on at once', async () => {
    apiPut.mockResolvedValue({});
    await expect(actions.turnSwitchOn(null, sent({ key: SWITCH }))).resolves.toEqual({ ok: true });
    expect(apiPut).toHaveBeenCalledWith(
      `/api/v1/tenant/settings/${SWITCH}`,
      { value: 'true' },
      KEY,
    );
  });

  it('are asked off with a reason, and only the ones a request can turn off', async () => {
    apiPost.mockResolvedValue({});
    await expect(
      actions.askSwitchOff(null, sent({ key: SWITCH, reason: 'no' })),
    ).resolves.toMatchObject({ ok: false });
    await expect(
      actions.askSwitchOff(
        null,
        sent({ key: 'require_maker_checker_for_user_invites', reason: 'One officer.' }),
      ),
    ).resolves.toMatchObject({ ok: false });
    expect(apiPost).not.toHaveBeenCalled();
    await actions.askSwitchOff(null, sent({ key: SWITCH, reason: ' One officer. ' }));
    expect(apiPost).toHaveBeenCalledWith(PATH, { setting: SWITCH, reason: 'One officer.' }, KEY);
  });

  it('are decided by the request’s id', async () => {
    apiPost.mockResolvedValue({});
    await actions.approveSwitchOff(null, sent({ requestId: ID }));
    expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/${ID}/approve`, {}, KEY);
    await actions.withdrawSwitchOff(null, sent({ requestId: ID }));
    expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/${ID}/withdraw`, {}, KEY);
    await actions.rejectSwitchOff(null, sent({ requestId: ID, reason: 'Two are on duty.' }));
    expect(apiPost).toHaveBeenLastCalledWith(
      `${PATH}/${ID}/reject`,
      { reason: 'Two are on duty.' },
      KEY,
    );
  });

  it.each([
    [409, 'lifecycle.maker_checker_switch_already_off', /already off/],
    [409, 'lifecycle.maker_checker_switch_request_pending', /already asked/],
    [409, 'lifecycle.maker_checker_switch_request_not_pending', /already decided or withdrawn/],
    [409, 'lifecycle.maker_checker_switch_request_stale', /no longer.*Reject it/],
    [403, 'lifecycle.maker_checker_switch_self_decision', /somebody else/],
    [403, 'lifecycle.maker_checker_switch_not_requester', /Only the person who asked/],
  ])('explain a refusal (%i %s)', async (status, code, message) => {
    apiPost.mockRejectedValue(new BackendApiError(status, { code, requestId: 'req-1' }));
    const result = await actions.approveSwitchOff(null, sent({ requestId: ID }));
    if (result.ok) throw new Error('refused');
    expect(result.formError).toMatch(message);
  });
});
