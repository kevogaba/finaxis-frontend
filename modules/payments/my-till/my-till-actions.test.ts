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

const { closeDay, countTill, openTill, resumeTill } = await import('./my-till-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000000001';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const count = () =>
  countTill(
    null,
    form({
      ...{ sessionId: ID, currencyCode: 'KES' },
      values: JSON.stringify({ counts: [], total: '1200', reason: '' }),
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  apiPost.mockResolvedValue({ id: ID });
});

describe('my till actions', () => {
  it('opens a till and shows it', async () => {
    const open = openTill(null, form({ values: JSON.stringify({ tillId: ID }) }));
    await expect(open).rejects.toThrow('REDIRECT:/payments/till');
    expect(apiPost).toHaveBeenCalledWith(`/api/v1/tills/${ID}/sessions`, {}, KEY);
  });

  it('says at the field that somebody has the till', async () => {
    apiPost.mockRejectedValue(new Refused('payments.till_in_session'));
    const refused = await openTill(null, form({ values: JSON.stringify({ tillId: ID }) }));
    expect(refused).toMatchObject({ ok: false, fieldErrors: { tillId: expect.any(String) } });
  });

  it('leaves the difference to the platform, and asks for the reason it wants', async () => {
    await expect(count()).rejects.toThrow('REDIRECT:/payments/till');
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/till-sessions/${ID}/count`,
      { denominations: [{ value: '1200', count: 1 }], variance_reason: null },
      KEY,
    );
    apiPost.mockRejectedValue(new Refused('payments.reason_required'));
    await expect(count()).resolves.toMatchObject({ fieldErrors: { reason: expect.any(String) } });
  });

  it('counts again and closes the day', async () => {
    await expect(resumeTill(null, form({ sessionId: ID }))).resolves.toEqual({ ok: true });
    await expect(closeDay(null, form({ sessionId: ID }))).resolves.toEqual({ ok: true });
    expect(apiPost.mock.calls.map(([path]) => path)).toEqual([
      `/api/v1/till-sessions/${ID}/resume`,
      `/api/v1/till-sessions/${ID}/close`,
    ]);
    apiPost.mockRejectedValue(new Refused('payments.till_not_empty'));
    await expect(closeDay(null, form({ sessionId: ID }))).resolves.toMatchObject({
      formError: 'The till still holds cash. Send it to the vault first.',
    });
  });
});
