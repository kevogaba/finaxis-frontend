import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { SHARES_CSV_HEADER } from './opening-shares-csv';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const { apiPost, apiPut } = vi.hoisted(() => ({ apiPost: vi.fn<Write>(), apiPut: vi.fn<Write>() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({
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

const { amendMemberShares, importMemberShares, removeMemberShares, stateMemberShares } =
  await import('./opening-shares-actions');

const BATCH = 'ed000000-0000-4000-8000-000000000001';
const MEMBER = '1e000000-0000-4000-8000-000000000001';
const PRODUCT = '5a000000-0000-4000-8000-000000000001';
const KEY = '3f0a1f8e-3c4d-4b9a-9d0e-0123456789ab';
const TAB = `/accounting/opening-balances/${BATCH}/member-shares`;

const report = (more: object = {}) => ({
  loaded: false,
  row_count: 1,
  problem_count: 0,
  problems: [],
  over_cap_count: 0,
  over_cap_rows: [],
  cap_checked: true,
  totals: [],
  ...more,
});
const atFault = (code: string) => report({ problem_count: 1, problems: [{ row: 2, code }] });
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  Object.entries({ idempotencyKey: KEY, batchId: BATCH, ...fields }).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
};
const member = form({
  values: JSON.stringify({
    memberNumber: 'GF-000005',
    productCode: 'ORDINARY',
    amount: '5000',
    firstPaidOn: '',
  }),
});

describe('opening shares actions', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('checks a member under a key of its own, then loads them under the form’s', async () => {
    apiPost.mockResolvedValueOnce(report()).mockResolvedValueOnce(report({ loaded: true }));
    await expect(stateMemberShares(null, member)).rejects.toThrow(`REDIRECT:${TAB}`);
    const [check, load] = apiPost.mock.calls;
    const csv = `${SHARES_CSV_HEADER}\nGF-000005,ORDINARY,5000,`;
    expect(check?.[1]).toEqual({ csv, check_only: true });
    expect(check?.[2]).not.toBe(KEY);
    expect(load).toEqual([
      `/api/v1/share-openings/${BATCH}/import`,
      { csv, check_only: false },
      KEY,
    ]);
  });

  it.each([
    ['member_unknown', 'memberNumber'],
    ['product_unknown', 'productCode'],
    ['amount_invalid', 'amount'],
    ['first_paid_after_opening', 'firstPaidOn'],
  ])('puts %s on its field, and loads nothing', async (code, field) => {
    apiPost.mockResolvedValueOnce(atFault(code));
    const result = await stateMemberShares(null, member);
    expect(result).toMatchObject({ ok: false });
    expect(result.ok ? {} : result.fieldErrors).toHaveProperty(field);
    expect(apiPost).toHaveBeenCalledTimes(1);
  });

  it('replaces one line, and takes one out with zero', async () => {
    apiPut.mockResolvedValue(undefined);
    const ids = { memberId: MEMBER, productId: PRODUCT };
    const line = { member_id: MEMBER, share_product_id: PRODUCT };
    await amendMemberShares(null, form({ ...ids, amount: '12.50', firstPaidOn: '2019-02-14' }));
    await removeMemberShares(null, form(ids));
    expect(apiPut.mock.calls.map((call) => call[1] as unknown)).toEqual([
      { lines: [{ ...line, amount: '12.50', first_paid_on: '14-02-2019' }] },
      { lines: [{ ...line, amount: '0' }] },
    ]);
  });

  it('checks a file afresh each time, and keeps its line breaks', async () => {
    apiPost.mockResolvedValue(atFault('member_unknown'));
    const csv = `${SHARES_CSV_HEADER}\r\nGF-9,ORDINARY,1,\r\n`;
    const check = () =>
      importMemberShares(null, form({ checkOnly: 'true', csv: JSON.stringify(csv) }));
    const result = await check();
    await check();
    expect(result).toMatchObject({ ok: true, report: { problemCount: 1 } });
    expect(apiPost.mock.calls[0]?.[1]).toEqual({ csv, check_only: true });
    expect(apiPost.mock.calls[0]?.[2]).not.toBe(apiPost.mock.calls[1]?.[2]);
  });

  it('opens the tab once a file is loaded', async () => {
    apiPost.mockResolvedValue(report({ loaded: true }));
    const load = form({ checkOnly: 'false', csv: JSON.stringify(SHARES_CSV_HEADER) });
    await expect(importMemberShares(null, load)).rejects.toThrow(`REDIRECT:${TAB}`);
    expect(apiPost.mock.calls[0]?.[2]).toBe(KEY);
  });

  it('says in words why the batch cannot change', async () => {
    apiPost.mockRejectedValue(new Refused('accounting.opening_batch_not_editable'));
    const result = await stateMemberShares(null, member);
    expect(result.ok ? '' : result.formError).toMatch(/no longer a draft/);
  });
});
