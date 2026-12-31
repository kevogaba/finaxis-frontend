import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const { apiPost, apiSearch } = vi.hoisted(() => ({
  apiPost: vi.fn<Write>(),
  apiSearch: vi.fn<(path: string, body: unknown) => Promise<{ items: { id: string }[] }>>(),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (...args: Parameters<Write>) => apiPost(...args),
  apiSearch: (path: string, body: unknown) => apiSearch(path, body),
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

const { findPayee, payCash } = await import('./cash-out-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const SESSION = '5f000000-0000-4000-8000-000000000101';
const PAYOUT = '5f000000-0000-4000-8000-000000001107';
const APPROVAL = '5f000000-0000-4000-8000-000000000805';
const MEMBER = '5f000000-0000-4000-8000-000000000301';
const form = (values: object, fields: Record<string, string> = {}) => {
  const data = new FormData();
  data.set('idempotencyKey', KEY);
  data.set('values', JSON.stringify(values));
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const pay = (values: object = { identity: 'PASSPORT' }, fields: Record<string, string> = {}) =>
  payCash(null, form(values, { sessionId: SESSION, payoutId: PAYOUT, ...fields }));

beforeEach(() => {
  vi.clearAllMocks();
  apiPost.mockResolvedValue({});
});

describe('finding who is paid', () => {
  it('searches in the body and puts only the id in the address', async () => {
    apiSearch.mockResolvedValue({ items: [{ id: MEMBER }] });
    await expect(
      findPayee(null, form({ memberNumber: 'GF-000001' }, { to: 'cash' })),
    ).rejects.toThrow(`REDIRECT:/payments/till/pay?member=${MEMBER}`);
    await expect(
      findPayee(null, form({ memberNumber: 'GF-000001' }, { to: 'savings' })),
    ).rejects.toThrow(`REDIRECT:/payments/till/savings?member=${MEMBER}`);
  });

  it('says when nobody has the number', async () => {
    apiSearch.mockResolvedValue({ items: [] });
    await expect(
      findPayee(null, form({ memberNumber: 'X' }, { to: 'cash' })),
    ).resolves.toMatchObject({
      fieldErrors: { memberNumber: expect.any(String) as string },
    });
  });
});

describe('paying cash', () => {
  it('sends the payout, and the approval where there is one, never the document seen', async () => {
    await expect(pay()).rejects.toThrow(`REDIRECT:/payments/payouts/${PAYOUT}?paid=1`);
    await expect(pay(undefined, { approvalId: APPROVAL })).rejects.toThrow('REDIRECT:');
    const path = `/api/v1/till-sessions/${SESSION}/payouts`;
    expect(apiPost.mock.calls).toEqual([
      [path, { payout_id: PAYOUT }, KEY],
      [path, { payout_id: PAYOUT, teller_approval_id: APPROVAL }, KEY],
    ]);
  });

  it('pays nobody whose document wasn’t seen', async () => {
    await expect(pay({ identity: '' })).resolves.toMatchObject({ code: 'validation_failed' });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    ['payments.till_cash_insufficient', /holds less/],
    ['payments.payout_wrong_status', /paid or changed/],
    ['payments.authority_limit_exceeded', /Ask for approval/],
    ['payments.teller_approval_not_usable', /good once/],
    ['accounting.period_closed', /nothing was booked/],
  ])('explains %s', async (code, message) => {
    apiPost.mockRejectedValue(new Refused(code));
    await expect(pay()).resolves.toMatchObject({
      formError: expect.stringMatching(message) as string,
    });
  });
});
