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

const { rerunFailedJob, rerunFailedJobKind } = await import('./failed-job-actions');

const JOB = '1c000000-0000-4000-8000-000000000001';
const KEY = '5f0c8e3a-1b2d-4c6e-9f70-8a9b0c1d2e3f';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};

beforeEach(() => {
  apiPostMock.mockReset();
});

describe('failed job actions', () => {
  it('runs one job again with its reason, under the key of the dialog', async () => {
    expect(await rerunFailedJob(null, form({ jobId: JOB, reason: ' Mail is back ' }))).toEqual({
      ok: true,
    });
    expect(apiPostMock).toHaveBeenCalledExactlyOnceWith(
      `/api/v1/platform/failed-jobs/${JOB}/rerun`,
      { reason: 'Mail is back' },
      KEY,
    );
  });

  it.each(['conflict', 'resource_not_found'])(
    'names a job that has moved on (%s)',
    async (code) => {
      apiPostMock.mockRejectedValue(Object.assign(new Error('no'), { code }));
      expect(
        await rerunFailedJob(null, form({ jobId: JOB, reason: 'Mail is back' })),
      ).toMatchObject({
        ok: false,
        formError: 'This job is no longer failed. Refresh the list to see what is left.',
        requestId: 'req-1',
      });
    },
  );

  it('keeps any other refusal as it is', async () => {
    apiPostMock.mockRejectedValue(Object.assign(new Error('no'), { code: 'forbidden' }));
    expect(await rerunFailedJob(null, form({ jobId: JOB, reason: 'Mail is back' }))).toMatchObject({
      formError: 'Refused.',
    });
  });

  it.each([
    ['a path for an id', { jobId: '../rerun', reason: 'Mail is back' }, 'jobId'],
    ['a blank reason', { jobId: JOB, reason: '   ' }, 'reason'],
    ['a long reason', { jobId: JOB, reason: 'x'.repeat(501) }, 'reason'],
  ])('sends nothing for %s', async (_name, fields, field) => {
    expect(await rerunFailedJob(null, form(fields))).toMatchObject({ ok: false, field });
    expect(apiPostMock).not.toHaveBeenCalled();
  });

  it('runs a kind again and hands back what was queued', async () => {
    apiPostMock.mockResolvedValue({ requeued: 1000, more: true });
    expect(
      await rerunFailedJobKind(null, form({ kind: 'SendWelcomeEmail', reason: 'Mail is back' })),
    ).toEqual({ ok: true, requeued: 1000, more: true });
    expect(apiPostMock).toHaveBeenCalledExactlyOnceWith(
      '/api/v1/platform/failed-jobs/rerun',
      { kind: 'SendWelcomeEmail', reason: 'Mail is back' },
      KEY,
    );
  });

  it('hands back a refusal of a kind', async () => {
    apiPostMock.mockRejectedValue(Object.assign(new Error('no'), { code: 'forbidden' }));
    expect(
      await rerunFailedJobKind(null, form({ kind: 'SendWelcomeEmail', reason: 'Mail is back' })),
    ).toMatchObject({ ok: false, code: 'forbidden' });
  });
});
