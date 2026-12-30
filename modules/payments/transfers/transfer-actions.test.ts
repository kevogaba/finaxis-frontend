import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const { apiPost } = vi.hoisted(() => ({
  apiPost: vi.fn<Write>(),
}));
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

const { approveTransfer, askTransfer, cancelTransfer, receiveTransfer, rejectTransfer } =
  await import('./transfer-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000000201';
const FROM = '5f000000-0000-4000-8000-000000000001';
const TO = '5f000000-0000-4000-8000-000000000002';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const ask = () =>
  askTransfer(
    null,
    form({
      ...{ fromTillId: FROM, currencyCode: 'KES' },
      values: JSON.stringify({ toTillId: TO, amount: '500', reason: '' }),
    }),
  );
const receive = (countedAmount: string) =>
  receiveTransfer(null, form({ transferId: ID, currencyCode: 'KES', countedAmount }));

beforeEach(() => {
  vi.clearAllMocks();
  apiPost.mockResolvedValue({ id: ID });
});

describe('cash transfer actions', () => {
  it('asks and shows the request', async () => {
    await expect(ask()).rejects.toThrow(`REDIRECT:/payments/cash-transfers/${ID}`);
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/cash-transfers',
      { from_till_id: FROM, to_till_id: TO, amount: '500', reason: null },
      KEY,
    );
    apiPost.mockRejectedValue(new Refused('payments.till_limit_exceeded'));
    await expect(ask()).resolves.toMatchObject({ fieldErrors: { amount: expect.any(String) } });
  });

  it('receives only an amount of the currency', async () => {
    await expect(receive('500')).resolves.toEqual({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/cash-transfers/${ID}/receive`,
      { counted_amount: '500' },
      KEY,
    );
    await expect(receive('5.001')).resolves.toMatchObject({ code: 'validation_failed' });
    apiPost.mockRejectedValue(new Refused('payments.cash_transfer_miscounted'));
    await expect(receive('400')).resolves.toMatchObject({
      formError: 'This is not the amount that was sent, so nothing moved.',
    });
  });

  it('approves, and rejects or calls off with a reason alone', async () => {
    await expect(approveTransfer(null, form({ transferId: ID }))).resolves.toEqual({ ok: true });
    await expect(rejectTransfer(null, form({ transferId: ID, reason: '' }))).resolves.toMatchObject(
      { code: 'validation_failed' },
    );
    await cancelTransfer(null, form({ transferId: ID, reason: 'Never arrived.' }));
    expect(apiPost).toHaveBeenLastCalledWith(
      `/api/v1/cash-transfers/${ID}/cancel`,
      { reason: 'Never arrived.' },
      KEY,
    );
    apiPost.mockRejectedValue(new Refused('payments.authority_limit_exceeded'));
    await expect(approveTransfer(null, form({ transferId: ID }))).resolves.toMatchObject({
      formError: expect.stringContaining('higher limit') as string,
    });
  });
});
