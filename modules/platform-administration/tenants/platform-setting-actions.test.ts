import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';

const { apiPut, apiDelete } = vi.hoisted(() => ({
  apiPut: vi.fn((_path: string, _body: Record<string, unknown>, _key: string) =>
    Promise.resolve<unknown>({}),
  ),
  apiDelete: vi.fn((_path: string, _key: string, _body?: Record<string, unknown>) =>
    Promise.resolve<unknown>(undefined),
  ),
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPut: (path: string, body: Record<string, unknown>, key: string) => apiPut(path, body, key),
  apiDelete: (path: string, key: string, body?: Record<string, unknown>) =>
    apiDelete(path, key, body),
}));
// Pass-through that mirrors runServerAction's validation failure and a backend failure's code.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ) => {
    const parsed = schema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        fieldErrors[issue.path.map(String).join('.')] ??= issue.message;
      }
      return {
        ok: false,
        formError: 'Check the highlighted fields and try again.',
        fieldErrors,
        code: 'validation_failed',
        requestId: null,
      };
    }
    try {
      await run(parsed.data);
    } catch (error) {
      return {
        ok: false,
        formError: 'Backend failure.',
        fieldErrors: {},
        code: error instanceof BackendApiError ? error.code : null,
        requestId: 'req-1',
      };
    }
    return { ok: true };
  },
}));
vi.mock('@/config/env.server', () => ({
  serverEnv: { PLATFORM_ORGANISATION_ID: '00000000-0000-0000-0000-000000000000' },
}));

const { resetPlatformSetting, updatePlatformSetting } = await import('./platform-setting-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const TENANT = '16000000-0000-4000-8000-000000000001';
const PATH = `/api/v1/platform/tenants/${TENANT}/settings/audit_retention_days`;
const RANGE = 'Enter 2555 to 36500 days.';

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  Object.entries(fields).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
}

describe('platform setting actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('puts the days with the form key, and the reason only when there is one', async () => {
    await expect(
      updatePlatformSetting(
        null,
        form({ idempotencyKey: KEY, tenantId: TENANT, value: ' 3000 ', reason: '' }),
      ),
    ).resolves.toEqual({ ok: true });
    expect(apiPut).toHaveBeenLastCalledWith(PATH, { value: '3000' }, KEY);

    await updatePlatformSetting(
      null,
      form({ idempotencyKey: KEY, tenantId: TENANT, value: '36500', reason: ' Policy ' }),
    );
    expect(apiPut).toHaveBeenLastCalledWith(PATH, { value: '36500', reason: 'Policy' }, KEY);
  });

  it('reuses the minted key on a retry after a failure', async () => {
    apiPut.mockRejectedValueOnce(new Error('network'));
    const fields = form({ idempotencyKey: KEY, tenantId: TENANT, value: '3000' });
    await expect(updatePlatformSetting(null, fields)).resolves.toMatchObject({ ok: false });
    await expect(updatePlatformSetting(null, fields)).resolves.toEqual({ ok: true });
    expect(apiPut.mock.calls.map((call) => call[2])).toEqual([KEY, KEY]);

    apiDelete.mockRejectedValueOnce(new Error('network'));
    const reset = form({ idempotencyKey: KEY, tenantId: TENANT });
    await resetPlatformSetting(null, reset);
    await resetPlatformSetting(null, reset);
    expect(apiDelete.mock.calls.map((call) => call[1])).toEqual([KEY, KEY]);
  });

  it.each(['2554', '36501', '0', '-5', '30.5', 'abc', '', '1e4'])(
    'refuses %j before any call, on the value field',
    async (value) => {
      await expect(
        updatePlatformSetting(null, form({ idempotencyKey: KEY, tenantId: TENANT, value })),
      ).resolves.toMatchObject({ ok: false, fieldErrors: { value: expect.any(String) } });
      expect(apiPut).not.toHaveBeenCalled();
    },
  );

  it('accepts the bounds 2555 and 36500', async () => {
    for (const value of ['2555', '36500']) {
      await expect(
        updatePlatformSetting(null, form({ idempotencyKey: KEY, tenantId: TENANT, value })),
      ).resolves.toEqual({ ok: true });
    }
  });

  it('refuses the platform organisation, a malformed id or a missing key before any call', async () => {
    for (const tenantId of ['00000000-0000-0000-0000-000000000000', '../x']) {
      await expect(
        updatePlatformSetting(null, form({ idempotencyKey: KEY, tenantId, value: '3000' })),
      ).resolves.toMatchObject({ ok: false, fieldErrors: { tenantId: expect.any(String) } });
      await expect(
        resetPlatformSetting(null, form({ idempotencyKey: KEY, tenantId })),
      ).resolves.toMatchObject({ ok: false });
    }
    await expect(resetPlatformSetting(null, form({ tenantId: TENANT }))).resolves.toMatchObject({
      ok: false,
      fieldErrors: { idempotencyKey: expect.any(String) },
    });
    expect(apiPut).not.toHaveBeenCalled();
    expect(apiDelete).not.toHaveBeenCalled();
  });

  it('explains a 409 as an institution that is not active, and a 422 on the value field', async () => {
    apiPut.mockRejectedValueOnce(new BackendApiError(409, { code: 'conflict' }));
    await expect(
      updatePlatformSetting(null, form({ idempotencyKey: KEY, tenantId: TENANT, value: '3000' })),
    ).resolves.toMatchObject({
      ok: false,
      formError: 'Settings can be changed only for an active institution.',
    });
    apiPut.mockRejectedValueOnce(new BackendApiError(422, { code: 'invalid_operation' }));
    await expect(
      updatePlatformSetting(null, form({ idempotencyKey: KEY, tenantId: TENANT, value: '3000' })),
    ).resolves.toMatchObject({ formError: RANGE, fieldErrors: { value: RANGE } });
    apiDelete.mockRejectedValueOnce(new BackendApiError(409, { code: 'conflict' }));
    await expect(
      resetPlatformSetting(null, form({ idempotencyKey: KEY, tenantId: TENANT })),
    ).resolves.toMatchObject({
      formError: 'Settings can be changed only for an active institution.',
    });
  });

  it('resets with {} or {reason}', async () => {
    await resetPlatformSetting(null, form({ idempotencyKey: KEY, tenantId: TENANT, reason: ' ' }));
    expect(apiDelete).toHaveBeenLastCalledWith(PATH, KEY, {});
    await resetPlatformSetting(
      null,
      form({ idempotencyKey: KEY, tenantId: TENANT, reason: 'Typo' }),
    );
    expect(apiDelete).toHaveBeenLastCalledWith(PATH, KEY, { reason: 'Typo' });
  });
});
