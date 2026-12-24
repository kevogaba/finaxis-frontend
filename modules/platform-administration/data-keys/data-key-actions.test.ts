import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

const { apiPostMock } = vi.hoisted(() => ({ apiPostMock: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (...args: unknown[]) => apiPostMock(...args) as unknown,
}));
// Parses the form with the action's own schema and maps a refusal as the real runner does.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ) => {
    const failure = { ok: false, formError: 'Refused.', fieldErrors: {}, requestId: 'req-1' };
    const parsed = schema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      const [issue] = parsed.error.issues;
      return { ...failure, code: 'validation_failed', field: issue?.path[0] };
    }
    try {
      await run(parsed.data);
      return { ok: true };
    } catch (error) {
      return { ...failure, code: (error as { code?: string }).code ?? null };
    }
  },
}));

const { destroyDataKeyVersion, rewrapDataKeys } = await import('./data-key-actions');

const TENANT = '11111111-1111-4111-8111-111111111111';
const KEY = '5f0c8e3a-1b2d-4c6e-9f70-8a9b0c1d2e3f';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const DESTROY = { tenantId: TENANT, version: '2', confirmation: '2', reason: 'Re-encryption done' };

beforeEach(() => {
  apiPostMock.mockReset();
});

describe('destroyDataKeyVersion', () => {
  it('destroys the named version with its reason, under the key of the dialog', async () => {
    apiPostMock.mockResolvedValue(undefined);
    expect(await destroyDataKeyVersion(null, form({ ...DESTROY, confirmation: ' 2 ' }))).toEqual({
      ok: true,
    });
    expect(apiPostMock).toHaveBeenCalledExactlyOnceWith(
      `/api/v1/platform/tenants/${TENANT}/data-keys/2/destroy`,
      { reason: 'Re-encryption done' },
      KEY,
    );
  });

  it.each([
    ['another version typed', { confirmation: '3' }, 'confirmation'],
    ['nothing typed', { confirmation: '' }, 'confirmation'],
    ['a blank reason', { reason: '   ' }, 'reason'],
    ['a version that is not a number', { version: '../1', confirmation: '../1' }, 'version'],
    ['an institution that is not an id', { tenantId: '../x' }, 'tenantId'],
  ])('sends nothing for %s', async (_name, fields, field) => {
    expect(await destroyDataKeyVersion(null, form({ ...DESTROY, ...fields }))).toMatchObject({
      ok: false,
      field,
    });
    expect(apiPostMock).not.toHaveBeenCalled();
  });
});

describe('rewrapDataKeys', () => {
  it('re-wraps one batch and hands back its counts', async () => {
    apiPostMock.mockResolvedValue({ rewrapped: 500, remaining: 704 });
    expect(await rewrapDataKeys(null, form({ reason: 'New key' }))).toEqual({
      ok: true,
      rewrapped: 500,
      remaining: 704,
    });
    expect(apiPostMock).toHaveBeenCalledExactlyOnceWith(
      '/api/v1/platform/data-keys/kek-rewrap',
      { reason: 'New key' },
      KEY,
    );
  });

  it('says a missing key-encryption key stopped the whole batch', async () => {
    apiPostMock.mockRejectedValue(
      Object.assign(new Error('no'), { code: 'data_keys.unavailable' }),
    );
    expect(await rewrapDataKeys(null, form({ reason: 'New key' }))).toMatchObject({
      ok: false,
      formError:
        'This batch was not re-wrapped, because a key-encryption key could not be used. The platform team must check that the current and earlier keys are configured, then try again.',
      requestId: 'req-1',
    });
  });

  it('keeps any other refusal as it is', async () => {
    apiPostMock.mockRejectedValue(Object.assign(new Error('no'), { code: 'forbidden' }));
    expect(await rewrapDataKeys(null, form({ reason: 'New key' }))).toMatchObject({
      formError: 'Refused.',
    });
  });
});
