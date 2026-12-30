import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { derivedKey } from '@/lib/api/derived-key';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const { apiPost } = vi.hoisted(() => ({ apiPost: vi.fn<Write>() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (...args: Parameters<Write>) => apiPost(...args),
}));
// A failed read or write is a value to its caller, as in the real one.
vi.mock('@/lib/api/load', () => ({
  load: async (work: Promise<unknown>) => {
    try {
      return { ok: true, value: await work };
    } catch {
      return { ok: false };
    }
  },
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

const { closeMonth, makeList, startMonth } = await import('./cycle-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5f000000-0000-4000-8000-000000001801';
const EMPLOYER = '2a000000-0000-4000-8000-000000000001';
const LAYOUT = '5e000000-0000-4000-8000-000000000004';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const start = (values: Record<string, string> = {}) =>
  startMonth(
    null,
    form({
      values: JSON.stringify({
        ...{ employerId: EMPLOYER, month: '2026-10-01', layoutId: LAYOUT },
        ...values,
      }),
    }),
  );

beforeEach(() => {
  vi.resetAllMocks();
  apiPost.mockResolvedValue({ id: ID });
});

describe('starting a month', () => {
  it('opens it, then asks for the list under a key of its own', async () => {
    await expect(start()).rejects.toThrow(`REDIRECT:/payments/check-off/${ID}`);
    expect(apiPost.mock.calls).toEqual([
      ['/api/v1/checkoff-cycles', { employer_id: EMPLOYER, period: '01-10-2026' }, KEY],
      [
        `/api/v1/checkoff-cycles/${ID}/schedule`,
        { schedule_profile_id: LAYOUT },
        derivedKey(KEY, 'schedule'),
      ],
    ]);
  });

  it('still shows the month where its list is refused', async () => {
    apiPost.mockResolvedValueOnce({ id: ID }).mockRejectedValueOnce(new Refused('any'));
    await expect(start()).rejects.toThrow(`REDIRECT:/payments/check-off/${ID}`);
  });

  it('asks for no list where the month is refused, and says which field is wrong', async () => {
    apiPost.mockRejectedValue(new Refused('payments.checkoff_cycle_exists'));
    await expect(start()).resolves.toMatchObject({
      formError: expect.stringContaining('already started') as string,
      fieldErrors: { month: 'Already started.' },
    });
    expect(apiPost).toHaveBeenCalledTimes(1);
  });

  it('sends nothing that isn’t a month', async () => {
    await expect(start({ month: '2026-10-02' })).resolves.toMatchObject({ ok: false });
    expect(apiPost).not.toHaveBeenCalled();
  });
});

it('makes the list again', async () => {
  const again = () =>
    makeList(null, form({ cycleId: ID, values: JSON.stringify({ layoutId: LAYOUT }) }));
  await expect(again()).rejects.toThrow(`REDIRECT:/payments/check-off/${ID}`);
  expect(apiPost).toHaveBeenCalledWith(
    `/api/v1/checkoff-cycles/${ID}/schedule`,
    { schedule_profile_id: LAYOUT },
    KEY,
  );
  apiPost.mockRejectedValue(new Refused('payments.file_profile_not_usable'));
  await expect(again()).resolves.toMatchObject({ fieldErrors: { layoutId: 'No longer in use.' } });
});

it('closes the month', async () => {
  await expect(closeMonth(null, form({ cycleId: ID }))).resolves.toEqual({ ok: true });
  expect(apiPost).toHaveBeenCalledWith(`/api/v1/checkoff-cycles/${ID}/close`, {}, KEY);
});
