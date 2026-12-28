import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import type { ActionResult } from '@/lib/api/action-result';

const { apiPost, redirect } = vi.hoisted(() => ({
  apiPost: vi.fn((_path: string, _body: unknown, _key: string) => Promise.resolve<unknown>({})),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
}));

vi.mock('next/navigation', () => ({
  redirect: (to: string) => redirect(to) as unknown,
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (path: string, body: unknown, key: string) => apiPost(path, body, key),
}));

/** The code the backend refuses with on the next call, or null to accept. */
let refusal: string | null = null;
/** The part of the request that refusal names. */
let refusedField: string | undefined;
// The real runServerAction validates the form and maps a refusal to a result; this does the same.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ): Promise<ActionResult> => {
    const failed = (code: string, fieldErrors: Record<string, string> = {}): ActionResult => ({
      ok: false,
      formError: 'generic',
      fieldErrors,
      code,
      requestId: 'r-1',
    });
    const parsed = schema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      return failed(
        'validation_failed',
        Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])),
      );
    }
    if (refusal !== null) return { ...failed(refusal), field: refusedField } as ActionResult;
    await run(parsed.data);
    return { ok: true };
  },
}));

const {
  approveRateAction,
  approveRatesAction,
  proposeRatesAction,
  rejectRateAction,
  rejectRatesAction,
  revokeRateAction,
  withdrawRateAction,
} = await import('./rate-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = 'ea000000-0000-4000-8000-000000000001';
const OTHER_ID = 'ea000000-0000-4000-8000-000000000002';
const USD = { currencyCode: 'USD', rateType: 'DAILY', rateDate: '2026-09-04', rate: '129.50' };
const EUR = { ...USD, currencyCode: 'EUR', rate: '151.2' };

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  Object.entries({ idempotencyKey: KEY, ...fields }).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
}
const batch = (rows: unknown[]) => form({ ratesJson: JSON.stringify(rows) });

const messageOf = (result: ActionResult) => {
  if (result.ok) throw new Error('expected a failure');
  return result.formError;
};

beforeEach(() => {
  vi.clearAllMocks();
  refusal = null;
  refusedField = undefined;
});

describe('proposeRatesAction', () => {
  it('sends every row in order with wire dates and rates as typed, then opens the pending rates', async () => {
    await expect(proposeRatesAction(null, batch([USD, EUR]))).rejects.toThrow(
      'NEXT_REDIRECT:/accounting/exchange-rates?status=PENDING',
    );
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/accounting/exchange-rates',
      {
        rates: [
          { currency_code: 'USD', rate_type: 'DAILY', rate_date: '04-09-2026', rate: '129.50' },
          { currency_code: 'EUR', rate_type: 'DAILY', rate_date: '04-09-2026', rate: '151.2' },
        ],
      },
      KEY,
    );
  });

  it('refuses a repeated row before it reaches the backend', async () => {
    const result = await proposeRatesAction(null, batch([USD, USD]));
    expect(result).toMatchObject({ ok: false, code: 'validation_failed' });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    ['accounting.exchange_rate_pending', /already has a proposal waiting for approval/],
    ['accounting.currency_invalid', /This currency can't be used/],
    ['accounting.exchange_rate_currency_functional', /This is your functional currency/],
    ['accounting.exchange_rate_batch_invalid', /Another rate here has the same currency/],
  ])('says %s on the row the platform named', async (code, message) => {
    refusal = code;
    refusedField = 'rates[1]';
    expect(await proposeRatesAction(null, batch([USD, EUR]))).toMatchObject({
      formError: 'None were proposed. Check rate 2.',
      fieldErrors: { 'rates.1.currencyCode': expect.stringMatching(message) as string },
    });
    refusedField = undefined;
    expect(messageOf(await proposeRatesAction(null, batch([USD, EUR])))).toMatch(message);
  });

  it.each([
    ['accounting.functional_currency_unavailable', /no functional currency yet/],
    ['idempotency_key_reused', /already sent with different rates/],
    ['accounting.posting_retries_exhausted', /safe to retry/],
    ['forbidden', /don't have permission to propose/],
  ])('names %s', async (code, message) => {
    refusal = code;
    expect(messageOf(await proposeRatesAction(null, batch([USD])))).toMatch(message);
  });
});

describe('decisions', () => {
  it.each([
    ['approve', approveRateAction],
    ['withdraw', withdrawRateAction],
  ])('sends %s with the dialog key and no reason', async (verb, action) => {
    expect(await action(null, form({ rateId: ID }))).toEqual({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/accounting/exchange-rates/${ID}/${verb}`,
      {},
      KEY,
    );
  });

  it('sends reject with its reason', async () => {
    await rejectRateAction(null, form({ rateId: ID, reason: ' Wrong day ' }));
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/accounting/exchange-rates/${ID}/reject`,
      { reason: 'Wrong day' },
      KEY,
    );
  });

  it('sends a revocation with its reason, and needs one', async () => {
    await revokeRateAction(null, form({ rateId: ID, reason: ' Wrong source ' }));
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/accounting/exchange-rates/${ID}/revoke`,
      { reason: 'Wrong source' },
      KEY,
    );
    const result = await revokeRateAction(null, form({ rateId: ID, reason: '' }));
    expect(result).toMatchObject({ ok: false, fieldErrors: { reason: 'Give a reason.' } });
  });

  it('decides several at once, and keeps the rate a refusal names', async () => {
    const rateIds = JSON.stringify([ID, OTHER_ID]);
    await approveRatesAction(null, form({ rateIds }));
    expect(apiPost).toHaveBeenLastCalledWith(
      '/api/v1/accounting/exchange-rates/approve',
      { rate_ids: [ID, OTHER_ID] },
      KEY,
    );
    await rejectRatesAction(null, form({ rateIds, reason: 'Wrong day' }));
    expect(apiPost).toHaveBeenLastCalledWith(
      '/api/v1/accounting/exchange-rates/reject',
      { rate_ids: [ID, OTHER_ID], reason: 'Wrong day' },
      KEY,
    );
    refusal = 'accounting.exchange_rate_not_pending';
    refusedField = 'rate_ids[1]';
    const refused = await approveRatesAction(null, form({ rateIds }));
    refusedField = undefined;
    expect(refused).toMatchObject({ field: 'rate_ids[1]' });
    expect(messageOf(refused)).toMatch(/already been decided/);
  });

  it('sends nothing without a rate', async () => {
    for (const rateIds of ['[]', 'nonsense', '["nope"]']) {
      expect((await approveRatesAction(null, form({ rateIds }))).ok).toBe(false);
    }
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('needs a reason to reject', async () => {
    const result = await rejectRateAction(null, form({ rateId: ID, reason: '  ' }));
    expect(result).toMatchObject({ ok: false, fieldErrors: { reason: 'Give a reason.' } });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    ['exchange_rate_not_found', /no longer exists/],
    ['exchange_rate_not_pending', /already been decided/],
    ['exchange_rate_self_approval', /someone else must approve or reject it/],
    ['exchange_rate_not_approved', /no longer in force/],
    ['exchange_rate_revoker_is_approver', /someone else must revoke it/],
    ['exchange_rate_not_the_proposer', /Only the person who proposed this rate can withdraw it/],
    ['posting_retries_exhausted', /safe to retry/],
  ])('names %s, with or without the prefix', async (code, message) => {
    refusal = `accounting.${code}`;
    expect(messageOf(await approveRateAction(null, form({ rateId: ID })))).toMatch(message);
    refusal = code;
    expect(messageOf(await withdrawRateAction(null, form({ rateId: ID })))).toMatch(message);
  });

  it.each([
    ['exchange_rate_reason_required', 'Give a reason.'],
    ['exchange_rate_reason_too_long', 'Keep the reason under 500 characters.'],
  ])('puts %s on the reason', async (code, message) => {
    refusal = `accounting.${code}`;
    const result = await rejectRateAction(null, form({ rateId: ID, reason: 'Wrong' }));
    expect(result).toMatchObject({ ok: false, fieldErrors: { reason: message } });
  });

  it('keeps a generic message for a code it does not know', async () => {
    refusal = 'accounting.something_new';
    expect(messageOf(await approveRateAction(null, form({ rateId: ID })))).toBe('generic');
  });
});
