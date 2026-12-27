import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const { apiPost, apiSearch } = vi.hoisted(() => ({
  apiPost: vi.fn<Write>(),
  apiSearch: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (...args: Parameters<Write>) => apiPost(...args),
  apiSearch: (...args: unknown[]) => apiSearch(...args),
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

vi.mock('server-only', () => ({}));

const { bounceCheque, clearCheque, recordCheque, startCheque } = await import('./cheque-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000000001';
const MEMBER = '1e000000-0000-4000-8000-000000000004';
const PAIR = '5e000000-0000-4000-8000-000000000001:5e000000-0000-4000-8000-000000000002';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const record = () =>
  recordCheque(
    null,
    form({
      ...{ memberId: MEMBER, currencyCode: 'KES' },
      values: JSON.stringify({
        ...{ amount: '45000', chequeNumber: '000184', bankCode: '01', drawer: '' },
        ...{ chequeDate: '2026-09-03', accounts: PAIR },
      }),
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  apiPost.mockResolvedValue({ id: ID });
});

describe('recording a cheque', () => {
  it('finds the member by number, and puts only their id in the address', async () => {
    const start = () =>
      startCheque(null, form({ values: JSON.stringify({ memberNumber: 'GF-000004' }) }));
    apiSearch.mockResolvedValueOnce({ items: [{ id: MEMBER }] });
    await expect(start()).rejects.toThrow(`REDIRECT:/payments/cheques/new?member=${MEMBER}`);
    apiSearch.mockResolvedValueOnce({ items: [] });
    await expect(start()).resolves.toMatchObject({
      fieldErrors: { memberNumber: 'No member you can view has this number.' },
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('sends it once under the form’s key, and opens it', async () => {
    await expect(record()).rejects.toThrow(`REDIRECT:/payments/cheques/${ID}`);
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/cheques',
      expect.objectContaining({ member_id: MEMBER, cheque_number: '000184' }),
      KEY,
    );
  });

  it('says at the field that it was recorded before', async () => {
    apiPost.mockRejectedValue(new Refused('payments.receipt_reference_conflict'));
    await expect(record()).resolves.toMatchObject({
      ok: false,
      fieldErrors: { chequeNumber: 'Recorded for this member already.' },
    });
  });
});

describe('what the bank did', () => {
  it('clears without a reason, and bounces with one', async () => {
    await clearCheque(null, form({ chequeId: ID }));
    expect(apiPost).toHaveBeenLastCalledWith(`/api/v1/cheques/${ID}/clear`, {}, KEY);
    await bounceCheque(null, form({ chequeId: ID, bounceReason: 'ACCOUNT_CLOSED' }));
    expect(apiPost).toHaveBeenLastCalledWith(
      `/api/v1/cheques/${ID}/bounce`,
      { reason: 'ACCOUNT_CLOSED' },
      KEY,
    );
    await expect(bounceCheque(null, form({ chequeId: ID }))).resolves.toMatchObject({ ok: false });
    expect(apiPost).toHaveBeenCalledTimes(2);
  });

  it('names who can’t, and one that is settled', async () => {
    const bounce = () => bounceCheque(null, form({ chequeId: ID, bounceReason: 'OTHER' }));
    apiPost.mockRejectedValueOnce(new Refused('accounting.journal_self_reversal'));
    await expect(bounce()).resolves.toMatchObject({
      formError: expect.stringContaining('someone else') as string,
    });
    apiPost.mockRejectedValueOnce(new Refused('payments.cheque_state_invalid'));
    await expect(bounce()).resolves.toMatchObject({
      formError: expect.stringContaining('already') as string,
    });
  });
});
