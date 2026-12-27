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

const { applyHeldMoney } = await import('./held-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const MEMBER = '1e000000-0000-4000-8000-000000000004';
const BRANCH = '08000000-0000-4000-8000-000000000001';
const RECEIPT = '5f000000-0000-4000-8000-000000000001';
const pay = (amount: string) => {
  const data = new FormData();
  const values = {
    ...{ reference: '', arrivedOn: '', payer: '', changed: true },
    parts: [{ type: 'SHARES', reference: 'ordinary', amount }],
  };
  for (const [name, value] of Object.entries({
    ...{ idempotencyKey: KEY, memberId: MEMBER, branchId: BRANCH },
    ...{ currencyCode: 'KES', held: '2000', values: JSON.stringify(values) },
  })) {
    data.set(name, value);
  }
  return applyHeldMoney(null, data);
};

beforeEach(() => {
  vi.clearAllMocks();
  apiPost.mockResolvedValue({ receipt: { id: RECEIPT } });
});

describe('applyHeldMoney', () => {
  it('pays with the money and opens the receipt', async () => {
    await expect(pay('800')).rejects.toThrow(`REDIRECT:/payments/receipts/${RECEIPT}`);
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/members/${MEMBER}/held-money/applications`,
      expect.objectContaining({ branch_id: BRANCH, amount: '800' }),
      KEY,
    );
  });

  it('never sends more than was held', async () => {
    expect(await pay('2000.01')).toMatchObject({ ok: false, code: 'validation_failed' });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    ['payments.held_money_not_applied', /changed since this page opened/],
    ['payments.held_money_insufficient', /Less is held for the member now/],
    ['payments.receipt_member_left', /has left the institution/],
    ['accounting.period_closed', /didn't take the money/],
  ])('says what %s means', async (code, message) => {
    apiPost.mockRejectedValue(new Refused(code));
    expect(await pay('800')).toMatchObject({
      ok: false,
      formError: expect.stringMatching(message) as unknown,
    });
  });
});
