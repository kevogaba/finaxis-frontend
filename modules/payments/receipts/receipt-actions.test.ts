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

const { receiveMoney, startCash, startReceiving, takeCash } = await import('./receipt-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000000001';
const MEMBER = '1e000000-0000-4000-8000-000000000004';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  const all = { idempotencyKey: KEY, currencyCode: 'KES', memberId: MEMBER, ...fields };
  for (const [name, value] of Object.entries(all)) data.set(name, value);
  return data;
};
const start = (memberId: string, memberNumber = '') =>
  startCash(null, form({ memberId, values: JSON.stringify({ memberNumber, amount: '1200' }) }));
const take = (amount = '1200') =>
  takeCash(
    null,
    form({
      ...{ sessionId: ID, amount },
      values: JSON.stringify({
        reference: '',
        arrivedOn: '',
        payer: '',
        changed: false,
        parts: [],
      }),
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  apiPost.mockResolvedValue({ receipt: { id: ID } });
});

describe('taking cash', () => {
  it('finds the member by number, and puts only their id in the address', async () => {
    apiSearch.mockResolvedValue({ items: [{ id: MEMBER }] });
    await expect(start('', 'GF-000004')).rejects.toThrow(
      `REDIRECT:/payments/till/take?member=${MEMBER}&amount=1200`,
    );
    expect(apiSearch.mock.calls[0]?.[1]).toEqual({ member_number: 'GF-000004', page: 0, size: 2 });
    await expect(start(MEMBER)).rejects.toThrow('REDIRECT:');
    expect(apiSearch).toHaveBeenCalledTimes(1);
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('says at the field that nobody has the number', async () => {
    apiSearch.mockResolvedValue({ items: [] });
    await expect(start('', 'GF-9')).resolves.toMatchObject({
      ok: false,
      fieldErrors: { memberNumber: 'No member you can view has this number.' },
    });
  });

  it('takes the cash once, and opens its receipt', async () => {
    await expect(take()).rejects.toThrow(`REDIRECT:/payments/receipts/${ID}?taken=1`);
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/till-sessions/${ID}/receipts`,
      {
        ...{ member_id: MEMBER, amount: '1200', payer_reference: null },
        reference: 'COUNTER-0B6F2F3A1C2D',
      },
      KEY,
    );
  });

  it('sends no amount it cannot read, and explains a refusal', async () => {
    await expect(take('-5')).resolves.toMatchObject({ ok: false });
    expect(apiPost).not.toHaveBeenCalled();
    apiPost.mockRejectedValue(new Refused('payments.receipt_reference_conflict'));
    await expect(take()).resolves.toMatchObject({
      fieldErrors: { reference: expect.any(String) },
    });
    apiPost.mockRejectedValue(new Refused('payments.authority_limit_exceeded'));
    await expect(take()).resolves.toMatchObject({
      formError: expect.stringContaining('more than you may take') as string,
    });
  });
});

describe('recording money already in an account', () => {
  const begin = (values: Record<string, string>) =>
    startReceiving(
      null,
      form({
        values: JSON.stringify({
          ...{ accountId: ID, amount: '1200', memberNumber: '', employerId: '' },
          ...values,
        }),
      }),
    );
  const receive = (from: string, payerId: string, arrivedOn = '2026-09-04') =>
    receiveMoney(
      null,
      form({
        ...{ accountId: ID, amount: '1200', from, payerId },
        values: JSON.stringify({
          ...{ reference: 'FT1', arrivedOn, payer: '', changed: false, parts: [] },
        }),
      }),
    );

  it('goes on with ids only, searching for a member alone', async () => {
    const next = `REDIRECT:/payments/receipts/new?account=${ID}&amount=1200&from=`;
    await expect(begin({ from: 'unknown' })).rejects.toThrow(`${next}unknown`);
    await expect(begin({ from: 'employer', employerId: ID })).rejects.toThrow(
      `${next}employer&id=${ID}`,
    );
    expect(apiSearch).not.toHaveBeenCalled();
    apiSearch.mockResolvedValue({ items: [{ id: MEMBER }] });
    await expect(begin({ from: 'member', memberNumber: 'GF-4' })).rejects.toThrow(
      `${next}member&id=${MEMBER}`,
    );
    apiSearch.mockResolvedValue({ items: [] });
    await expect(begin({ from: 'member', memberNumber: 'GF-9' })).resolves.toMatchObject({
      fieldErrors: { memberNumber: expect.any(String) },
    });
  });

  it('goes on with the payer the page opened for, who may be an applicant with no number', async () => {
    await expect(
      startReceiving(
        null,
        form({
          payerId: MEMBER,
          values: JSON.stringify({
            ...{ accountId: ID, amount: '1200', from: 'member' },
            ...{ memberNumber: '', employerId: '' },
          }),
        }),
      ),
    ).rejects.toThrow(
      `REDIRECT:/payments/receipts/new?account=${ID}&amount=1200&from=member&id=${MEMBER}`,
    );
    expect(apiSearch).not.toHaveBeenCalled();
  });

  it('records it once, and opens its receipt', async () => {
    await expect(receive('member', MEMBER)).rejects.toThrow(`REDIRECT:/payments/receipts/${ID}`);
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/receipts',
      {
        ...{ settlement_account_id: ID, member_id: MEMBER, amount: '1200', reference: 'FT1' },
        ...{ value_date: '04-09-2026', payer_reference: null },
      },
      KEY,
    );
  });

  it('never records a payer it lost, and explains a refusal at its field', async () => {
    await expect(receive('member', '')).resolves.toMatchObject({ ok: false });
    expect(apiPost).not.toHaveBeenCalled();
    apiPost.mockRejectedValue(new Refused('payments.receipt_value_date_invalid'));
    await expect(receive('unknown', '', '2026-12-31')).resolves.toMatchObject({
      fieldErrors: { arrivedOn: expect.any(String) },
    });
    apiPost.mockRejectedValue(new Refused('payments.receipt_reference_conflict'));
    await expect(receive('unknown', '')).resolves.toMatchObject({
      fieldErrors: { reference: 'Recorded for this account already.' },
    });
  });
});
