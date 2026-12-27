import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const { apiGet, apiPost, getAuthenticatedUser, load, redirect } = vi.hoisted(() => ({
  apiGet: vi.fn<(path: string) => unknown>(),
  apiPost: vi.fn<Write>(),
  getAuthenticatedUser: vi.fn<() => Promise<unknown>>(),
  load: vi.fn<(read: unknown) => Promise<unknown>>(),
  redirect: vi.fn<(path: string) => never>(),
}));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', () => ({ redirect }));
vi.mock('@/auth/get-authenticated-user', () => ({ getAuthenticatedUser }));
vi.mock('@/lib/api/load', () => ({ load }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (path: string) => apiGet(path),
  apiPost: (...args: Parameters<Write>) => apiPost(...args),
}));
// Validates and runs as the real one does; a refusal carries its code.
class Refused extends Error {}
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ) => {
    const parsed = schema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return { ok: false, code: 'validation_failed', fieldErrors: {} };
    try {
      await run(parsed.data);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      return { ok: false, formError: 'Generic.', fieldErrors: {}, code: error.message };
    }
    return { ok: true };
  },
}));

const {
  approvePayoutAccount,
  endPayoutAccount,
  openPayoutAccount,
  proposePayoutAccount,
  rejectPayoutAccount,
  withdrawPayoutAccount,
} = await import('./payout-account-actions');
const { PAYOUT_ACCOUNT_DEFAULTS } = await import('./payout-account-form');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000001001';
const MEMBER = '5f000000-0000-4000-8000-000000000101';
const API = `/api/v1/members/${MEMBER}/payout-accounts`;
const VALUES = {
  ...PAYOUT_ACCOUNT_DEFAULTS,
  ...{ channel: 'BANK', holderName: 'Daudi Sample', number: '0110234567', bankCode: '01' },
};
const form = (fields: Record<string, string> = {}) => {
  const data = new FormData();
  const all = { idempotencyKey: KEY, memberId: MEMBER, accountId: ID, ...fields };
  for (const [name, value] of Object.entries(all)) data.set(name, value);
  return data;
};

beforeEach(() => {
  vi.clearAllMocks();
  apiPost.mockResolvedValue({ id: ID });
  getAuthenticatedUser.mockResolvedValue({ id: 'me' });
});

it('proposes an account and opens it, with no number in the address', async () => {
  await proposePayoutAccount(null, form({ values: JSON.stringify(VALUES) }));
  expect(apiPost).toHaveBeenCalledWith(
    API,
    expect.objectContaining({ channel: 'BANK', account: '0110234567' }),
    KEY,
  );
  expect(redirect).toHaveBeenCalledWith(`/members/${MEMBER}/payout-accounts/${ID}`);
});

it('approves, rejects with the reason, withdraws and ends', async () => {
  await approvePayoutAccount(null, form());
  await rejectPayoutAccount(null, form({ reason: 'Another name' }));
  await withdrawPayoutAccount(null, form());
  await endPayoutAccount(null, form());
  expect(apiPost.mock.calls).toEqual([
    [`${API}/${ID}/approve`, {}, KEY],
    [`${API}/${ID}/reject`, { reason: 'Another name' }, KEY],
    [`${API}/${ID}/withdraw`, {}, KEY],
    [`${API}/${ID}/end`, {}, KEY],
  ]);
});

it.each([
  [proposePayoutAccount, 'payments.payout_account_already_proposed', /already waits/],
  [proposePayoutAccount, 'payments.payout_account_member_not_active', /has left/],
  [proposePayoutAccount, 'payments.payout_account_invalid', /wasn't accepted/],
  [approvePayoutAccount, 'payments.payout_account_self_decision', /someone else must decide/],
  [approvePayoutAccount, 'payments.payout_account_wrong_status', /Reload the page/],
  [withdrawPayoutAccount, 'payments.payout_account_not_proposer', /Only the person who proposed/],
])('explains a refusal (%#)', async (act, code, message) => {
  apiPost.mockRejectedValue(new Refused(code));
  await expect(act(null, form({ values: JSON.stringify(VALUES) }))).resolves.toMatchObject({
    formError: expect.stringMatching(message) as string,
  });
});

describe('opening the whole account', () => {
  const input = { memberId: MEMBER, accountId: ID };

  it('answers it to who asked', async () => {
    const details = { holderName: 'Daudi Sample', account: '0110234567' };
    load.mockResolvedValue({ ok: true, value: details });
    await expect(openPayoutAccount(input)).resolves.toEqual({ details });
    expect(apiGet).toHaveBeenCalledWith(`${API}/${ID}/details`);
  });

  it('says when it was decided meanwhile', async () => {
    const problem = { code: 'payments.payout_account_wrong_status', message: 'Generic.' };
    load.mockResolvedValue({ ok: false, problem });
    await expect(openPayoutAccount(input)).resolves.toEqual({
      problem: expect.stringMatching(/already decided/) as string,
    });
  });

  it('sends nobody signed out to the platform', async () => {
    getAuthenticatedUser.mockResolvedValue(null);
    redirect.mockImplementation(() => {
      throw new Error('redirected');
    });
    await expect(openPayoutAccount(input)).rejects.toThrow('redirected');
    expect(apiGet).not.toHaveBeenCalled();
  });
});
