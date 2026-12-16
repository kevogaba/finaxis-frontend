import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

const apiPost = vi.fn((path: string, _body: Record<string, unknown>, _key: string) =>
  path.endsWith('/advance') ? Promise.reject(new Error('advance refused')) : Promise.resolve({}),
);
const refresh = vi.fn();
vi.mock('next/cache', () => ({
  refresh: () => {
    refresh();
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (path: string, body: Record<string, unknown>, key: string) => apiPost(path, body, key),
}));
// Fails the way runServerAction does: a safe result, never the exception.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ) => {
    try {
      await run(schema.parse(Object.fromEntries(formData)));
      return { ok: true };
    } catch {
      return { ok: false, formError: 'It failed.', fieldErrors: {}, code: null, requestId: null };
    }
  },
}));

const { openNextBusinessDate } = await import('./business-date-actions');

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  Object.entries(fields).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
};
const input = {
  idempotencyKey: '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b',
  newBusinessDate: '2026-09-08',
  reason: '',
};

describe('open next business date, when the advance fails', () => {
  beforeEach(() => {
    apiPost.mockClear();
    refresh.mockClear();
  });

  it('says the date was reopened, and refreshes so the page shows it', async () => {
    const result = await openNextBusinessDate(null, form(input));
    expect(result).toMatchObject({ ok: false });
    expect(result.ok ? '' : result.formError).toBe(
      'The business date was reopened but not advanced. It failed. Retrying is safe.',
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('adds nothing when the reopen itself fails', async () => {
    apiPost.mockRejectedValueOnce(new Error('reopen refused'));
    const result = await openNextBusinessDate(null, form(input));
    expect(result.ok ? '' : result.formError).toBe('It failed.');
    expect(refresh).not.toHaveBeenCalled();
    expect(apiPost).toHaveBeenCalledTimes(1);
  });
});
