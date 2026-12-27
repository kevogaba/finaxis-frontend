import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const { apiPost } = vi.hoisted(() => ({ apiPost: vi.fn<Write>() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({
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

vi.mock('server-only', () => ({}));

const { cancelCheque, markPresented, writeCheque } = await import('./written-cheque-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000000001';
const ACCOUNT = '5e000000-0000-4000-8000-000000000001';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const write = () =>
  writeCheque(
    null,
    form({
      payoutId: ID,
      values: JSON.stringify({ accountId: ACCOUNT, chequeNumber: '000 912' }),
    }),
  );

beforeEach(() => {
  apiPost.mockReset();
});

describe('writing a cheque', () => {
  it('records it under the form’s key and opens it', async () => {
    apiPost.mockResolvedValue({ id: ACCOUNT });
    await expect(write()).rejects.toThrow(`REDIRECT:/payments/cheques-written/${ACCOUNT}`);
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/payouts/${ID}/cheque`,
      { settlement_account_id: ACCOUNT, cheque_number: '000912' },
      KEY,
    );
  });

  it('says which number was used, and not to hand the cheque over', async () => {
    apiPost.mockRejectedValue(new Refused('payments.cheque_number_already_used'));
    expect(await write()).toMatchObject({
      formError: expect.stringContaining('don’t hand the cheque over') as string,
      fieldErrors: { chequeNumber: 'Used before on this account.' },
    });
  });
});

describe('what became of a cheque', () => {
  it('is told to the platform', async () => {
    apiPost.mockResolvedValue({});
    await markPresented(null, form({ chequeId: ID }));
    await cancelCheque(null, form({ chequeId: ID }));
    expect(apiPost.mock.calls).toEqual([
      [`/api/v1/cheques/${ID}/present`, {}, KEY],
      [`/api/v1/cheques/${ID}/cancel`, {}, KEY],
    ]);
  });

  it('explains the ledger’s refusal', async () => {
    apiPost.mockRejectedValue(new Refused('accounting.journal_self_reversal'));
    expect(await cancelCheque(null, form({ chequeId: ID }))).toMatchObject({
      formError: 'You wrote this cheque, so somebody else must cancel it.',
    });
  });
});
