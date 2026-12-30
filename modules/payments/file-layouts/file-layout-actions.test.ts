import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { LAYOUT_DEFAULTS } from './file-layout-form';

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

const { createFileLayout, retireFileLayout } = await import('./file-layout-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = '5e000000-0000-4000-8000-000000000001';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const values = (over = {}) =>
  form({
    values: JSON.stringify({
      ...LAYOUT_DEFAULTS,
      kind: 'STATEMENT',
      format: 'MT940',
      name: 'Standard',
      code: 'standard',
      ...over,
    }),
  });

beforeEach(() => {
  apiPost.mockReset().mockResolvedValue({ id: ID });
});

describe('createFileLayout', () => {
  it('sends the layout, and opens its record', async () => {
    await expect(createFileLayout(null, values())).rejects.toThrow(
      `REDIRECT:/payments/file-layouts/${ID}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/tenant/payment-file-profiles',
      { code: 'STANDARD', name: 'Standard', kind: 'STATEMENT', format: 'MT940', layout: null },
      KEY,
    );
  });

  it('checks it again, and sends nothing that the form would refuse', async () => {
    await expect(createFileLayout(null, values({ format: 'CSV' }))).resolves.toMatchObject({
      ok: false,
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('puts a code that is taken at its field', async () => {
    apiPost.mockRejectedValueOnce(new Refused('payments.file_profile_code_taken'));
    await expect(createFileLayout(null, values())).resolves.toMatchObject({
      fieldErrors: { code: 'Another file layout has this code.' },
    });
  });
});

describe('retireFileLayout', () => {
  it('retires it, or says what still uses it', async () => {
    await expect(retireFileLayout(null, form({ layoutId: ID }))).resolves.toEqual({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/tenant/payment-file-profiles/${ID}/retire`,
      {},
      KEY,
    );
    apiPost.mockRejectedValueOnce(new Refused('payments.file_profile_in_use'));
    await expect(retireFileLayout(null, form({ layoutId: ID }))).resolves.toMatchObject({
      formError: expect.stringContaining('still uses this layout') as string,
    });
  });
});
