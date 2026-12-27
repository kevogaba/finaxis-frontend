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
    if (refusal !== null) return failed(refusal);
    await run(parsed.data);
    return { ok: true };
  },
}));

const actions = await import('./tolerance-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = 'eb000000-0000-4000-8000-000000000001';
const BASE = '/api/v1/accounting/exchange-rate-tolerances';
const CREATED = {
  id: ID,
  currency_code: null,
  band_bps: 50,
  max_rate_age_days: 3,
  status: 'PENDING',
  proposed_by: 'd1000000-0000-4000-8000-000000000001',
  proposed_at: '2026-09-07T05:00:00Z',
  decided_by: null,
  decided_at: null,
  decision_reason: null,
  retired_by: null,
  retired_at: null,
  retirement_reason: null,
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  Object.entries({ idempotencyKey: KEY, ...fields }).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
}
const PROPOSAL = { scope: 'default', currencyCode: 'usd', bandBps: '50', maxRateAgeDays: '3' };
const failed = (result: ActionResult) => {
  if (result.ok) throw new Error('expected a failure');
  return result;
};

beforeEach(() => {
  vi.clearAllMocks();
  refusal = null;
  apiPost.mockResolvedValue(CREATED);
});

describe('proposeToleranceAction', () => {
  it('sends the default as no currency, whatever was typed, and opens the record', async () => {
    await expect(actions.proposeToleranceAction(null, form(PROPOSAL))).rejects.toThrow(
      `NEXT_REDIRECT:/accounting/exchange-rates/tolerances/${ID}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      BASE,
      { currency_code: null, band_bps: 50, max_rate_age_days: 3 },
      KEY,
    );
  });

  it('sends one currency in capitals', async () => {
    await expect(
      actions.proposeToleranceAction(null, form({ ...PROPOSAL, scope: 'currency' })),
    ).rejects.toThrow('NEXT_REDIRECT');
    expect(apiPost.mock.calls[0]?.[1]).toMatchObject({ currency_code: 'USD' });
  });

  it.each([
    ['exchange_rate_tolerance_pending', /already waiting for approval/],
    ['exchange_rate_tolerance_invalid', /from 0 to 10000 basis points/],
    ['functional_currency_unavailable', /no functional currency yet/],
    ['posting_retries_exhausted', /safe to retry/],
  ])('names %s', async (code, message) => {
    refusal = `accounting.${code}`;
    expect(failed(await actions.proposeToleranceAction(null, form(PROPOSAL))).formError).toMatch(
      message,
    );
  });

  it('puts a currency refusal on the currency', async () => {
    refusal = 'accounting.exchange_rate_currency_functional';
    expect(
      failed(await actions.proposeToleranceAction(null, form(PROPOSAL))).fieldErrors.currencyCode,
    ).toBe('This is your functional currency, so it needs no tolerance.');
  });
});

describe('decisions', () => {
  it.each([
    ['approve', 'approveToleranceAction', {}],
    ['withdraw', 'withdrawToleranceAction', {}],
    ['retire', 'retireToleranceAction', { reason: 'Too wide' }],
    ['reject', 'rejectToleranceAction', { reason: 'Too wide' }],
  ] as const)('%s posts to its route with the key', async (verb, name, body) => {
    expect(await actions[name](null, form({ toleranceId: ID, ...body }))).toEqual({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(`${BASE}/${ID}/${verb}`, body, KEY);
  });

  it.each(['rejectToleranceAction', 'retireToleranceAction'] as const)(
    '%s needs a reason',
    async (name) => {
      const result = failed(await actions[name](null, form({ toleranceId: ID, reason: '  ' })));
      expect(result.fieldErrors.reason).toBe('Give a reason.');
      expect(apiPost).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['not_found', /no longer exists/],
    ['not_pending', /already been decided/],
    ['not_approved', /no longer in force/],
    ['self_approval', /You proposed this tolerance/],
    ['not_the_proposer', /Only the person who proposed/],
    ['retirer_is_approver', /You approved the tolerance in force/],
  ])('names %s', async (code, message) => {
    refusal = `accounting.exchange_rate_tolerance_${code}`;
    expect(
      failed(await actions.approveToleranceAction(null, form({ toleranceId: ID }))).formError,
    ).toMatch(message);
  });
});
