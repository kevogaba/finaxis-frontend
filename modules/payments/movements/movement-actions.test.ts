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

const { askMovement, cancelMovement, receiveMovement, sendMovement } =
  await import('./movement-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000001701';
const VAULT = '5f000000-0000-4000-8000-000000000001';
const LINE = '5f000000-0000-4000-8000-000000001781';
const at = (act: string) => `/api/v1/treasury-transfers/${ID}/${act}`;
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const receive = (fields: Record<string, string>) =>
  receiveMovement(null, form({ movementId: ID, currencyCode: 'KES', ...fields }));

beforeEach(() => {
  vi.clearAllMocks();
  apiPost.mockResolvedValue({ id: ID });
});

describe('movement actions', () => {
  it('asks and shows the request', async () => {
    const values = {
      ...{ from: `VAULT:${VAULT}`, to: `ACCOUNT:${VAULT}` },
      ...{ amount: '500', expectedOn: '2026-09-08', reason: 'To bank' },
    };
    const ask = () =>
      askMovement(null, form({ currencyCode: 'KES', values: JSON.stringify(values) }));
    await expect(ask()).rejects.toThrow(`REDIRECT:/payments/bank-movements/${ID}`);
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/treasury-transfers',
      expect.objectContaining({ from_till_id: VAULT, to_settlement_account_id: VAULT }),
      KEY,
    );
    apiPost.mockRejectedValue(new Refused('payments.transit_not_mapped'));
    await expect(ask()).resolves.toMatchObject({
      formError: expect.stringContaining('money in transit') as string,
    });
  });

  it('sends with the reference or without one', async () => {
    const send = (reference: string) => sendMovement(null, form({ movementId: ID, reference }));
    await expect(send(' SLIP 88 ')).resolves.toEqual({ ok: true });
    expect(apiPost).toHaveBeenLastCalledWith(at('send'), { external_reference: 'SLIP 88' }, KEY);
    await send('');
    expect(apiPost).toHaveBeenLastCalledWith(at('send'), { external_reference: null }, KEY);
  });

  it('confirms by a line of the statement or by what was counted, never by both', async () => {
    await expect(receive({ statementLineId: LINE, countedAmount: '5' })).resolves.toEqual({
      ok: true,
    });
    expect(apiPost).toHaveBeenLastCalledWith(at('receive'), { statement_line_id: LINE }, KEY);
    await receive({ countedAmount: '60000' });
    expect(apiPost).toHaveBeenLastCalledWith(at('receive'), { counted_amount: '60000' }, KEY);
  });

  it('refuses to confirm without a line or an amount of the currency', async () => {
    const refused: Record<string, string>[] = [
      { statementLineId: '' },
      { countedAmount: '5.001' },
      {},
    ];
    for (const fields of refused) {
      await expect(receive(fields)).resolves.toMatchObject({ code: 'validation_failed' });
    }
    expect(apiPost).not.toHaveBeenCalled();
    apiPost.mockRejectedValue(new Refused('payments.cash_transfer_miscounted'));
    await expect(receive({ countedAmount: '400' })).resolves.toMatchObject({
      fieldErrors: { countedAmount: expect.stringContaining('Not what was sent') as string },
    });
  });

  it('tells whoever sent it that somebody else calls it off', async () => {
    apiPost.mockRejectedValue(new Refused('accounting.journal_self_reversal'));
    await expect(
      cancelMovement(null, form({ movementId: ID, reason: 'The bank was closed' })),
    ).resolves.toMatchObject({
      formError: expect.stringContaining('somebody else must call it off') as string,
    });
  });
});
