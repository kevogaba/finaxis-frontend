import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { ACCOUNT_DEFAULTS } from './settlement-account-form';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const { apiPost, apiPut } = vi.hoisted(() => ({
  apiPost: vi.fn<Write>(),
  apiPut: vi.fn<Write>(),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (...args: Parameters<Write>) => apiPost(...args),
  apiPut: (...args: Parameters<Write>) => apiPut(...args),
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

const { approveAccount, proposeAccount, rejectAccount, updateAccountSettings } =
  await import('./settlement-account-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000000001';
const PATH = '/api/v1/tenant/settlement-accounts';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const VALUES = {
  ...ACCOUNT_DEFAULTS,
  name: 'Main',
  code: 'main',
  kind: 'BANK',
  branchId: '22222222-2222-4222-8222-222222222222',
  mappingSetId: '5f000000-0000-4000-8000-000000000011',
};
const proposal = (over = {}) =>
  form({ currencyCode: 'KES', values: JSON.stringify({ ...VALUES, ...over }) });

beforeEach(() => {
  apiPost.mockReset().mockResolvedValue({ id: ID });
  apiPut.mockReset().mockResolvedValue({});
});

describe('settlement account actions', () => {
  it('proposes an account, and opens its record', async () => {
    await expect(proposeAccount(null, proposal())).rejects.toThrow(
      `REDIRECT:/payments/accounts/${ID}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      PATH,
      expect.objectContaining({ code: 'MAIN', kind: 'BANK' }),
      KEY,
    );
  });

  it('checks it again, and sends nothing that the form would refuse', async () => {
    await expect(proposeAccount(null, proposal({ kind: '' }))).resolves.toMatchObject({
      ok: false,
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('puts a refusal beside the field it is about', async () => {
    apiPost.mockRejectedValue(new Refused('payments.settlement_account_gl_account_taken'));
    const result = await proposeAccount(null, proposal());
    expect(result).toMatchObject({
      ok: false,
      formError: 'Another account already uses the ledger account of this mapping set.',
    });
    expect(Object.keys((result as { fieldErrors: object }).fieldErrors)).toEqual(['mappingSetId']);
  });

  it('sends the settings with the version they were read at', async () => {
    const data = form({
      accountId: ID,
      rowVersion: '3',
      currencyCode: 'KES',
      values: JSON.stringify({ ...VALUES, floatMinimum: '100' }),
    });
    await expect(updateAccountSettings(null, data)).rejects.toThrow(`REDIRECT:`);
    expect(apiPut).toHaveBeenCalledWith(
      `${PATH}/${ID}/settings`,
      {
        row_version: 3,
        name: 'Main',
        statement_expected: false,
        statement_profile_id: null,
        payout_profile_id: null,
        float_minimum: '100',
        float_maximum: null,
      },
      KEY,
    );
  });

  it('decides an account, a rejection with its reason only', async () => {
    await expect(approveAccount(null, form({ accountId: ID }))).resolves.toEqual({ ok: true });
    expect(apiPost).toHaveBeenLastCalledWith(`${PATH}/${ID}/approve`, {}, KEY);
    await expect(rejectAccount(null, form({ accountId: ID, reason: ' ' }))).resolves.toMatchObject({
      ok: false,
    });
    await rejectAccount(null, form({ accountId: ID, reason: 'Wrong branch' }));
    expect(apiPost).toHaveBeenLastCalledWith(
      `${PATH}/${ID}/reject`,
      { reason: 'Wrong branch' },
      KEY,
    );
  });

  it('explains a refused decision without naming a field its dialog lacks', async () => {
    apiPost.mockRejectedValue(new Refused('payments.settlement_account_branch_not_active'));
    await expect(approveAccount(null, form({ accountId: ID }))).resolves.toMatchObject({
      formError: "The branch isn't active.",
      fieldErrors: {},
    });
  });
});
