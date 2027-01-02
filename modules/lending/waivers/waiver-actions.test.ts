import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

const LOAN = '64100000-0000-4000-8000-000000000002';
const ID = '64900000-0000-4000-8000-000000000001';
const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
type Sent = (path: string, body: unknown, key: string) => Promise<unknown>;
const { apiPost } = vi.hoisted(() => ({ apiPost: vi.fn<Sent>() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet: vi.fn(), apiPost }));
class Refused extends Error {}
// Validates and runs as the real one does; a refusal carries its code.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ) => {
    const parsed = schema.safeParse(Object.fromEntries(formData));
    const failed = (code: string, fieldErrors = {}) => ({
      ...{ ok: false, formError: 'Generic.', fieldErrors, code, requestId: null },
    });
    if (!parsed.success) {
      return failed(
        'validation_failed',
        Object.fromEntries(parsed.error.issues.map((each) => [each.path.join('.'), each.message])),
      );
    }
    try {
      await run(parsed.data);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      return failed(error.message);
    }
    return { ok: true };
  },
}));

const { askWaiver } = await import('./waiver-actions');

const ask = (values: object) => {
  const data = new FormData();
  data.set('idempotencyKey', KEY);
  data.set('loanId', LOAN);
  data.set('currencyCode', 'KES');
  data.set('values', JSON.stringify(values));
  return askWaiver(null, data);
};
const VALUES = { kind: 'PENALTY_WAIVER', amount: '400', reason: ' Ill in July ' };

describe('askWaiver', () => {
  beforeEach(() => {
    apiPost.mockReset();
  });

  it('asks with the key of the form and opens the request', async () => {
    apiPost.mockResolvedValue({ id: ID });
    await expect(ask(VALUES)).rejects.toThrow(`REDIRECT:/loans/waivers/${ID}`);
    const [path, body, key] = apiPost.mock.calls[0] ?? [];
    expect(path).toBe(`/api/v1/loans/${LOAN}/waivers`);
    expect(body).toMatchObject({ kind: 'PENALTY_WAIVER', reason: 'Ill in July' });
    expect(Number((body as { amount: string }).amount)).toBe(400);
    expect(key).toBe(KEY);
  });

  it('sends nothing without a reason, a part or an amount', async () => {
    const result = await ask({ kind: '', amount: '0', reason: ' ' });
    expect(result.ok ? [] : Object.keys(result.fieldErrors).sort()).toEqual([
      ...['amount', 'kind', 'reason'],
    ]);
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('says it at the amount when it is more than can be waived', async () => {
    apiPost.mockRejectedValue(new Refused('lending.waiver_exceeds_waivable'));
    expect(await ask(VALUES)).toMatchObject({
      formError: 'This is more than can be waived of it now.',
      fieldErrors: { amount: expect.stringContaining('Enter less') as string },
    });
  });
});
