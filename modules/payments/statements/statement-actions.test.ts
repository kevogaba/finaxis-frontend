import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: unknown, key: string) => Promise<unknown>;
const { apiPost, apiPostFile } = vi.hoisted(() => ({
  apiPost: vi.fn<Write>(),
  apiPostFile: vi.fn<Write>(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (...args: Parameters<Write>) => apiPost(...args),
  apiPostFile: (...args: Parameters<Write>) => apiPostFile(...args),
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
    if (!parsed.success) {
      const fieldErrors = Object.fromEntries(
        parsed.error.issues.map(({ path, message }) => [path.join('.'), message]),
      );
      return { ok: false, code: 'validation_failed', fieldErrors };
    }
    try {
      await run(parsed.data);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      return { ok: false, formError: 'Generic.', fieldErrors: {}, code: error.message };
    }
    return { ok: true };
  },
}));

const { importStatement, matchAgain } = await import('./statement-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ACCOUNT = '5f000000-0000-4000-8000-000000000001';
const ID = '5f000000-0000-4000-8000-000000001401';
const submit = (values: Record<string, string> = {}, file = new File(['a,b'], 'Jane.csv')) => {
  const data = new FormData();
  data.set('idempotencyKey', KEY);
  data.set(
    'values',
    JSON.stringify({ accountId: ACCOUNT, from: '2026-09-05', to: '2026-09-07', ...values }),
  );
  data.set('file', file);
  return importStatement(null, data);
};

beforeEach(() => {
  vi.resetAllMocks();
  apiPostFile.mockResolvedValue({ id: ID });
  apiPost.mockResolvedValue({});
});

describe('importing a statement', () => {
  it('sends the bytes for the account and the days, without the file’s own name', async () => {
    await expect(submit()).rejects.toThrow(`REDIRECT:/payments/statements/${ID}`);
    const [path, file, key] = apiPostFile.mock.lastCall ?? [];
    expect(path).toBe(
      `/api/v1/tenant/settlement-accounts/${ACCOUNT}/statement-imports?period_from=05-09-2026&period_to=07-09-2026`,
    );
    expect(file).toBeInstanceOf(File);
    expect((file as File).name).toBe('statement');
    expect((file as File).type).toBe('application/octet-stream');
    expect(key).toBe(KEY);
  });

  it('refuses days that make no sense before it sends anything', async () => {
    expect(await submit({ to: '2026-09-04' })).toMatchObject({
      fieldErrors: { to: 'This is before the first day.' },
    });
    expect(await submit({ from: '2025-09-06' })).toMatchObject({
      fieldErrors: { to: 'A file covers at most a year.' },
    });
    expect(await submit({}, new File([], 'empty.csv'))).toMatchObject({
      fieldErrors: { file: 'This file is empty. Choose another.' },
    });
    expect(apiPostFile).not.toHaveBeenCalled();
  });

  it.each([
    ['payments.statement_duplicate', { file: 'Imported before.' }],
    [
      'payments.statement_profile_missing',
      { accountId: 'Give this account a statement layout first.' },
    ],
    ['request_body_too_large', { file: 'Import a shorter period at a time.' }],
  ])('says what is wrong on its field: %s', async (code, fieldErrors) => {
    apiPostFile.mockRejectedValue(new Refused(code));
    expect(await submit()).toMatchObject({ ok: false, fieldErrors });
  });
});

describe('comparing again', () => {
  it('asks for the statement, and says when no line waits', async () => {
    const data = new FormData();
    data.set('idempotencyKey', KEY);
    data.set('statementId', ID);
    expect(await matchAgain(null, data)).toEqual({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(`/api/v1/tenant/statement-imports/${ID}/match`, {}, KEY);
    apiPost.mockRejectedValue(new Refused('payments.statement_not_waiting'));
    const refused = await matchAgain(null, data);
    expect(refused).toMatchObject({ ok: false });
    expect(JSON.stringify(refused)).toContain('No line of this statement waits');
  });
});
