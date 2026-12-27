import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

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

const { approveDifference, closeTill, createTill, reopenDay, updateTill } =
  await import('./till-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000000001';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const NEW = {
  kind: 'TILL',
  branchId: '22222222-2222-4222-8222-222222222222',
  name: 'Front counter',
  code: 'till-1',
  cashLimit: '1000',
};
const create = (over = {}) =>
  createTill(null, form({ currencyCode: '', values: JSON.stringify({ ...NEW, ...over }) }));

beforeEach(() => {
  apiPost.mockReset().mockResolvedValue({ id: ID });
  apiPut.mockReset().mockResolvedValue({});
});

describe('till actions', () => {
  it('adds a till, and opens its record', async () => {
    await expect(create()).rejects.toThrow(`REDIRECT:/payments/tills/${ID}`);
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/tills',
      expect.objectContaining({ code: 'TILL-1', cash_limit: '1000' }),
      KEY,
    );
  });

  it('checks it again, and sends nothing that the form would refuse', async () => {
    await expect(create({ cashLimit: '' })).resolves.toMatchObject({ ok: false });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('puts a second vault beside the kind', async () => {
    apiPost.mockRejectedValue(new Refused('payments.vault_exists'));
    const result = await create({ kind: 'VAULT' });
    expect(result).toMatchObject({
      ok: false,
      fieldErrors: { kind: expect.any(String) as string },
    });
  });

  it('changes a name and a limit against the version that was read', async () => {
    const change = form({
      ...{ tillId: ID, rowVersion: '4', kind: 'VAULT', currencyCode: 'KES' },
      values: JSON.stringify({ name: 'Vault', cashLimit: '' }),
    });
    await expect(updateTill(null, change)).rejects.toThrow(`REDIRECT:/payments/tills/${ID}`);
    expect(apiPut).toHaveBeenCalledWith(
      `/api/v1/tills/${ID}`,
      { row_version: 4, name: 'Vault', cash_limit: null },
      KEY,
    );
  });

  it('says why a till stays open', async () => {
    apiPost.mockRejectedValue(new Refused('payments.till_not_empty'));
    const result = await closeTill(null, form({ tillId: ID }));
    expect(result).toMatchObject({
      formError: expect.stringContaining('still holds cash') as string,
    });
  });

  it('approves a difference, and names what the accounts refused', async () => {
    await expect(approveDifference(null, form({ sessionId: ID }))).resolves.toEqual({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(`/api/v1/till-sessions/${ID}/variance/approve`, {}, KEY);
    const refusal = async (code: string) => {
      apiPost.mockRejectedValue(new Refused(code));
      const result = await approveDifference(null, form({ sessionId: ID }));
      return result.ok ? '' : result.formError;
    };
    await expect(refusal('payments.cash_count_outdated')).resolves.toContain('count again');
    await expect(refusal('accounting.context_mismatch')).resolves.toContain('Select its branch');
    await expect(refusal('payments.mapping_set_missing')).resolves.toContain('Settings');
    await expect(refusal('accounting.period_closed')).resolves.toContain(
      "The accounts didn't take the difference",
    );
    await expect(refusal('unavailable')).resolves.toBe('Generic.');
  });

  it('opens a day again with a reason', async () => {
    await expect(reopenDay(null, form({ sessionId: ID, reason: ' ' }))).resolves.toMatchObject({
      ok: false,
    });
    expect(apiPost).not.toHaveBeenCalled();
    await reopenDay(null, form({ sessionId: ID, reason: 'A late payment came in.' }));
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/till-sessions/${ID}/reopen`,
      { reason: 'A late payment came in.' },
      KEY,
    );
  });
});
