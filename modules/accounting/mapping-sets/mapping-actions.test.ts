import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';

const { apiGet, apiPatch, apiPost, redirect } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPatch: vi.fn(),
  apiPost: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
}));

vi.mock('next/navigation', () => ({
  redirect,
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
  },
}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => Promise.resolve({ id: 'u' }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet, apiPatch, apiPost }));

const actions = await import('./mapping-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '0c000000-0000-4000-8000-000000000001';
const CASH = '0c000000-0000-4000-8000-0000000000aa';
const FEES = '0c000000-0000-4000-8000-0000000000bb';
const PATH = '/api/v1/accounting/account-mapping-sets';

const WIRE = {
  id: ID,
  code: 'KE-1',
  name: 'Kenya',
  description: null,
  status: 'DRAFT',
  status_reason: null,
  created_by: ID,
  submitted_by: null,
  submitted_at: null,
  decided_by: null,
  decided_at: null,
  retired_by: null,
  retired_at: null,
  row_version: 0,
};

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const FIELDS = {
  code: 'KE-1',
  name: ' Kenya ',
  description: '',
  accounts: JSON.stringify({ FEES, CASH }),
};
const refuse = (status: number, code: string) => new BackendApiError(status, { code });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('createMappingSetAction', () => {
  it("posts the set with its accounts in the platform's role order, then opens it", async () => {
    apiPost.mockResolvedValue(WIRE);
    await expect(actions.createMappingSetAction(null, form(FIELDS))).rejects.toThrow(
      `NEXT_REDIRECT:/accounting/mapping-sets/${ID}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      PATH,
      {
        code: 'KE-1',
        name: 'Kenya',
        description: null,
        mappings: [
          { account_role: 'CASH', account_id: CASH },
          { account_role: 'FEES', account_id: FEES },
        ],
      },
      KEY,
    );
  });

  it('refuses no accounts, an unknown role and text that is not JSON before any call', async () => {
    for (const accounts of ['{}', JSON.stringify({ OTHER: CASH }), 'nope']) {
      const result = await actions.createMappingSetAction(null, form({ ...FIELDS, accounts }));
      expect(result.ok, accounts).toBe(false);
    }
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('puts a code already taken on the code field', async () => {
    apiPost.mockRejectedValue(refuse(409, 'accounting.mapping_set_duplicate'));
    expect(await actions.createMappingSetAction(null, form(FIELDS))).toMatchObject({
      ok: false,
      fieldErrors: { code: expect.stringContaining('Another set has this code') as string },
    });
  });
});

describe('amendMappingSetAction', () => {
  it('sends the version the form was opened with and every account', async () => {
    apiPatch.mockResolvedValue(WIRE);
    await expect(
      actions.amendMappingSetAction(ID, null, form({ ...FIELDS, rowVersion: '4' })),
    ).rejects.toThrow('NEXT_REDIRECT');
    expect(apiPatch).toHaveBeenCalledWith(
      `${PATH}/${ID}`,
      expect.objectContaining({ row_version: 4, name: 'Kenya' }),
      KEY,
    );
    expect(apiPatch.mock.calls[0]?.[1]).not.toHaveProperty('code');
  });
});

describe('transitionMappingSetAction', () => {
  const run = (action: string, fields: Record<string, string> = {}) =>
    actions.transitionMappingSetAction(ID, action, null, form({ rowVersion: '1', ...fields }));

  it('sends a reason only where the platform takes one', async () => {
    apiPost.mockResolvedValue(WIRE);
    expect(await run('submit')).toEqual({ ok: true });
    expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/${ID}/submit`, {}, KEY);
    expect(await run('retire', { reason: ' Replaced ' })).toEqual({ ok: true });
    expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/${ID}/retire`, { reason: 'Replaced' }, KEY);
  });

  it('asks for a reason before any call, and refuses a verb it does not know', async () => {
    expect(await run('return', { reason: '' })).toMatchObject({
      ok: false,
      fieldErrors: { reason: 'Give a reason of at least 3 characters.' },
    });
    expect((await run('../delete')).ok).toBe(false);
    expect((await run('toString')).ok).toBe(false);
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('approves only the version shown', async () => {
    apiPost.mockResolvedValue(WIRE);
    apiGet.mockResolvedValueOnce({ status: 'PENDING_APPROVAL', rowVersion: 3 });
    expect(await run('approve')).toMatchObject({
      ok: false,
      formError: 'This set changed since you opened it. Refresh the page and check it again.',
    });
    expect(apiPost).not.toHaveBeenCalled();
    apiGet.mockResolvedValueOnce({ status: 'PENDING_APPROVAL', rowVersion: 1 });
    expect(await run('approve')).toEqual({ ok: true });
    // A retry after a lost answer: the set is already approved, and the key replays.
    apiGet.mockResolvedValueOnce({ status: 'APPROVED', rowVersion: 2 });
    expect(await run('approve')).toEqual({ ok: true });
    expect(apiPost).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['submit', 403, 'mapping_set_not_the_maker', 'Only the person who created this draft'],
    ['submit', 422, 'mapping_account_invalid', 'Edit the set, then submit it.'],
    ['approve', 403, 'mapping_set_self_approval', 'someone else must approve it'],
    ['approve', 422, 'mapping_account_invalid', 'Return the set'],
    ['approve', 409, 'mapping_set_shape_conflict', 'A posting rule could not post'],
    ['approve', 409, 'functional_currency_unavailable', 'no functional currency'],
    ['cancel', 403, 'forbidden', 'or an approver, can cancel it'],
    ['retire', 403, 'mapping_set_retirer_is_approver', 'someone else must retire it'],
    ['retire', 409, 'mapping_set_transition_not_allowed', 'status has changed'],
    ['retire', 409, 'mapping_set_stale', 'changed since you opened it'],
    ['retire', 404, 'mapping_set_not_found', 'no longer exists'],
  ])('names the refusal of %s: %i %s', async (action, status, code, text) => {
    apiGet.mockResolvedValue({ status: 'PENDING_APPROVAL', rowVersion: 1 });
    const prefixed = code === 'forbidden' ? code : `accounting.${code}`;
    apiPost.mockRejectedValue(refuse(status, prefixed));
    const result = await run(action, { reason: 'Because' });
    expect(result).toMatchObject({ ok: false, code: prefixed });
    if (!result.ok) expect(result.formError).toContain(text);
  });
});
