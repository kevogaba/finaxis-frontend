import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const ID = '64000000-0000-4000-8000-000000000031';
const { apiPost } = vi.hoisted(() => ({ apiPost: vi.fn<Write>() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: vi.fn(),
  apiPost: (...args: Parameters<Write>) => apiPost(...args),
}));
// Validates and runs as the real one does; a refusal carries its code.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ) => {
    const parsed = schema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      return {
        ok: false,
        formError: 'Check the highlighted fields and try again.',
        fieldErrors: Object.fromEntries(
          parsed.error.issues.map((issue) => [issue.path.join('.'), issue.message]),
        ),
        code: 'validation_failed',
        requestId: null,
      };
    }
    try {
      await run(parsed.data);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      return {
        ok: false,
        formError: 'Generic.',
        fieldErrors: {},
        code: error.message,
        requestId: 'r',
      };
    }
    return { ok: true };
  },
}));
class Refused extends Error {}

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

const { approveCapital, proposeCapital, rejectCapital, withdrawCapital } =
  await import('./capital-actions');

const FIGURES = '/api/v1/tenant/core-capital-figures';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const figure = (over: Record<string, unknown> = {}) =>
  form({
    currencyCode: 'KES',
    values: JSON.stringify({
      ...{ asOf: '2026-12-31', amount: '84000000', source: 'Audited accounts 2026' },
      ...over,
    }),
  });

beforeEach(() => {
  apiPost.mockReset();
});

describe('stating the core capital', () => {
  it('sends the figure once under the form key, and opens its record', async () => {
    apiPost.mockResolvedValue({ id: ID });
    await expect(proposeCapital(null, figure())).rejects.toThrow(
      `REDIRECT:/loans/core-capital/${ID}`,
    );
    expect(apiPost).toHaveBeenCalledExactlyOnceWith(
      FIGURES,
      { as_of: '31-12-2026', amount: '84000000', source_note: 'Audited accounts 2026' },
      KEY,
    );
  });

  it.each([
    ['amount', '0'],
    ['amount', '10.005'],
    ['amount', '84,000,000'],
    ['asOf', ''],
    ['source', '  '],
    ['source', 'x'.repeat(501)],
  ])('sends nothing when %s is %j', async (field, value) => {
    expect(await proposeCapital(null, figure({ [field]: value }))).toMatchObject({
      ok: false,
      fieldErrors: { [field]: expect.any(String) },
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('puts a day in the future beside its field', async () => {
    apiPost.mockRejectedValue(new Refused('lending.as_of_in_future'));
    expect(await proposeCapital(null, figure())).toMatchObject({
      fieldErrors: { asOf: 'Choose the business date or an earlier day.' },
    });
  });
});

describe('deciding on a figure', () => {
  it.each([
    ['approve', approveCapital, undefined],
    ['withdraw', withdrawCapital, undefined],
    ['reject', rejectCapital, { reason: 'Not audited' }],
  ] as const)('sends %s for the figure it names', async (verb, act, body) => {
    apiPost.mockResolvedValue({});
    expect(await act(null, form({ id: ID, ...(body ?? {}) }))).toMatchObject({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(
      `${FIGURES}/${ID}/${verb}`,
      body ?? expect.anything(),
      KEY,
    );
  });
});
