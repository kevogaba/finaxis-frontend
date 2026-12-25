import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const ID = '2a000000-0000-4000-8000-000000000001';
const { apiPost, apiPut } = vi.hoisted(() => ({
  apiPost: vi.fn<Write>(),
  apiPut: vi.fn<Write>(),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: vi.fn(),
  apiPost: (...args: Parameters<Write>) => apiPost(...args),
  apiPut: (...args: Parameters<Write>) => apiPut(...args),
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

const actions = await import('./employer-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const record = (over: Record<string, string> = {}) =>
  form({ employerId: ID, rowVersion: '3', ...over });
const values = (fields: Record<string, string>) => JSON.stringify(fields);

beforeEach(() => {
  vi.clearAllMocks();
  apiPost.mockResolvedValue({ id: ID });
  apiPut.mockResolvedValue({ id: ID });
});

describe('registerEmployer', () => {
  it('sends what the form holds, without an empty check-off code, and opens the record', async () => {
    const data = form({
      values: values({ code: 'tea-01', name: 'Sample Tea Factory', checkOffCode: '' }),
    });
    await expect(actions.registerEmployer(null, data)).rejects.toThrow(
      `REDIRECT:/members/employers/${ID}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/tenant/employers',
      { code: 'TEA-01', name: 'Sample Tea Factory' },
      KEY,
    );
  });

  it('puts a code another employer has at its field', async () => {
    apiPost.mockRejectedValueOnce(new Refused('member.employer_code_taken'));
    const data = form({ values: values({ code: 'TEA-01', name: 'Other', checkOffCode: '' }) });
    await expect(actions.registerEmployer(null, data)).resolves.toMatchObject({
      formError: 'Another employer has this code.',
      fieldErrors: { code: 'Another employer has this code.' },
    });
  });
});

describe('changeEmployer', () => {
  it('sends both values at the version the page was opened on', async () => {
    const data = record({ values: values({ name: 'Sample Tea', checkOffCode: 'tf/200' }) });
    await expect(actions.changeEmployer(null, data)).rejects.toThrow(
      `REDIRECT:/members/employers/${ID}`,
    );
    expect(apiPut).toHaveBeenCalledWith(
      `/api/v1/tenant/employers/${ID}`,
      { row_version: 3, name: 'Sample Tea', check_off_code: 'TF/200' },
      KEY,
    );
  });

  it('leaves out a cleared check-off code, which proposes to remove it', async () => {
    const data = record({ values: values({ name: 'Sample Tea', checkOffCode: ' ' }) });
    await expect(actions.changeEmployer(null, data)).rejects.toThrow('REDIRECT');
    expect(apiPut.mock.calls[0]?.[1]).toEqual({ row_version: 3, name: 'Sample Tea' });
  });

  it.each([
    [
      'member.employer_unchanged',
      'Nothing has changed. Change the name or the check-off code first.',
    ],
    [
      'member.employer_stale',
      'This employer changed after you opened this page. Nothing was saved.',
    ],
    [
      'member.employer_change_pending',
      'Another proposal for this employer is waiting for approval. Nothing was saved.',
    ],
  ])('names %s', async (code, formError) => {
    apiPut.mockRejectedValueOnce(new Refused(code));
    const data = record({ values: values({ name: 'Sample Tea', checkOffCode: '' }) });
    await expect(actions.changeEmployer(null, data)).resolves.toMatchObject({ code, formError });
  });
});

describe('the acts on a record', () => {
  it.each([
    ['deactivate', actions.deactivateEmployer],
    ['reactivate', actions.reactivateEmployer],
    ['approve', actions.approveEmployer],
    ['withdraw', actions.withdrawEmployer],
  ] as const)('%s sends the version alone', async (verb, act) => {
    await expect(act(null, record())).resolves.toEqual({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/tenant/employers/${ID}/${verb}`,
      { row_version: 3 },
      KEY,
    );
  });

  it('sends a rejection’s reason as one line', async () => {
    const data = record({ reason: ' Not an employer.\n Ask again. ' });
    await expect(actions.rejectEmployer(null, data)).resolves.toEqual({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/tenant/employers/${ID}/reject`,
      { row_version: 3, reason: 'Not an employer. Ask again.' },
      KEY,
    );
  });

  it('asks for a reason before it calls the platform', async () => {
    await expect(actions.rejectEmployer(null, record({ reason: ' ' }))).resolves.toMatchObject({
      fieldErrors: { reason: 'Give a reason of at least 3 characters.' },
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('says that the employer changed when somebody else has just decided it', async () => {
    apiPost.mockRejectedValueOnce(new Refused('member.employer_stale'));
    await expect(actions.approveEmployer(null, record())).resolves.toMatchObject({
      formError: 'This employer changed after you opened this page. Reload it and look again.',
    });
  });
});
