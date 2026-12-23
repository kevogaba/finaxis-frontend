import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import type { ActionResult } from '@/lib/api/action-result';

const { apiPut, readClassifications } = vi.hoisted(() => ({
  apiPut: vi.fn((_path: string, _body: unknown, _key: string) => Promise.resolve<unknown>([])),
  readClassifications: vi.fn((_id: string) => Promise.resolve<unknown>([])),
}));

vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPut: (path: string, body: unknown, key: string) => apiPut(path, body, key),
}));
vi.mock('./classification-service', () => ({
  classificationsPath: (id: string) => `/lines/${id}`,
  readClassifications: (id: string) => readClassifications(id),
}));

/** The code the backend refuses with on the next call, or null to accept. */
let refusal: string | null = null;
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ): Promise<ActionResult> => {
    const failed = (code: string): ActionResult => ({
      ok: false,
      formError: 'generic',
      fieldErrors: {},
      code,
      requestId: 'r-1',
    });
    const parsed = schema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return failed('validation_failed');
    if (refusal !== null) return failed(refusal);
    await run(parsed.data);
    return { ok: true };
  },
}));

const { classifyAccountAction } = await import('./classification-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ACCOUNT = 'e4000000-0000-4000-8000-000000000004';
const item = (n: number) => ({
  scheme: 'CASH_FLOW',
  statementCode: 'CASH_FLOW',
  lineId: `0c1a0000-0000-4000-8000-00000000000${n}`,
});
function form(opened: unknown, items: unknown): FormData {
  const data = new FormData();
  data.set('idempotencyKey', KEY);
  data.set('accountId', ACCOUNT);
  data.set('opened', JSON.stringify(opened));
  data.set('items', typeof items === 'string' ? items : JSON.stringify(items));
  return data;
}

beforeEach(() => {
  refusal = null;
  apiPut.mockClear();
  readClassifications.mockReset();
  readClassifications.mockResolvedValue([item(1)]);
});

describe('classifyAccountAction', () => {
  it('replaces the whole set with the form key and opens the record', async () => {
    await expect(classifyAccountAction(null, form([item(1)], [item(2)]))).rejects.toThrow(
      `NEXT_REDIRECT:/accounting/accounts/${ACCOUNT}`,
    );
    expect(apiPut).toHaveBeenCalledWith(
      `/lines/${ACCOUNT}`,
      {
        classifications: [
          {
            scheme: 'CASH_FLOW',
            statement_code: 'CASH_FLOW',
            reporting_line_id: item(2).lineId,
          },
        ],
      },
      KEY,
    );
  });

  it('sends nothing when the set changed after the page opened', async () => {
    readClassifications.mockResolvedValue([item(3)]);
    const result = await classifyAccountAction(null, form([item(1)], [item(2)]));
    expect(result).toMatchObject({ ok: false, code: 'classification_changed' });
    expect(apiPut).not.toHaveBeenCalled();
  });

  it('replays a save that already landed', async () => {
    readClassifications.mockResolvedValue([item(2)]);
    await expect(classifyAccountAction(null, form([item(1)], [item(2)]))).rejects.toThrow(
      'NEXT_REDIRECT',
    );
    expect(apiPut).toHaveBeenCalledTimes(1);
  });

  it('refuses a list it cannot read', async () => {
    expect(await classifyAccountAction(null, form([], 'not json'))).toMatchObject({
      code: 'validation_failed',
    });
    expect(apiPut).not.toHaveBeenCalled();
  });

  it.each([
    ['accounting.gl_account_unclassified', /marked as required/],
    ['accounting.classification_line_invalid', /no longer in force/],
    ['accounting.gl_account_not_the_maker', /Only the author/],
  ])('names %s', async (code, message) => {
    refusal = code;
    const result = await classifyAccountAction(null, form([item(1)], []));
    expect(result.ok ? '' : result.formError).toMatch(message);
  });
});
