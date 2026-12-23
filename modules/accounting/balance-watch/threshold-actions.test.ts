import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import type { ActionResult } from '@/lib/api/action-result';

const { apiPost, redirect } = vi.hoisted(() => ({
  apiPost: vi.fn((_path: string, _body: unknown, _key: string) => Promise.resolve<unknown>({})),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
}));

vi.mock('next/navigation', () => ({
  redirect: (to: string) => redirect(to) as unknown,
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (path: string, body: unknown, key: string) => apiPost(path, body, key),
}));

/** The code the backend refuses with on the next call, or null to accept. */
let refusal: string | null = null;
// The real runServerAction validates the form and maps a refusal to a result; this does the same.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: async (
    schema: z.ZodType,
    formData: FormData,
    run: (input: unknown) => Promise<unknown>,
  ): Promise<ActionResult> => {
    const failed = (code: string, fieldErrors: Record<string, string> = {}): ActionResult => ({
      ok: false,
      formError: 'generic',
      fieldErrors,
      code,
      requestId: 'r-1',
    });
    const parsed = schema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      return failed(
        'validation_failed',
        Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])),
      );
    }
    if (refusal !== null) return failed(refusal);
    await run(parsed.data);
    return { ok: true };
  },
}));

const {
  approveThresholdAction,
  proposeThresholdAction,
  rejectThresholdAction,
  withdrawThresholdAction,
} = await import('./threshold-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ID = 'ea000000-0000-4000-8000-000000000001';
const BASE = '/api/v1/accounting/balance-watch-thresholds';

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  Object.entries({ idempotencyKey: KEY, ...fields }).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
}
const proposal = () => form({ watchKind: 'CLEARING', amount: ' 5000.50 ' });

beforeEach(() => {
  refusal = null;
  vi.clearAllMocks();
});

describe('threshold actions', () => {
  it('proposes the amount as typed, as a string, and opens the record', async () => {
    apiPost.mockResolvedValueOnce({
      id: ID,
      watch_kind: 'CLEARING',
      threshold_amount: '5000.500000',
      status: 'PENDING',
      proposed_by: ID,
      proposed_at: '2026-09-07T07:00:00Z',
      decided_by: null,
      decided_at: null,
      decision_reason: null,
      row_version: 0,
    });
    await expect(proposeThresholdAction(null, proposal())).rejects.toThrow(
      `NEXT_REDIRECT:/accounting/accounts/balance-watch/${ID}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      BASE,
      { watch_kind: 'CLEARING', threshold_amount: '5000.50' },
      KEY,
    );
  });

  it('names a refused proposal', async () => {
    refusal = 'accounting.balance_watch_threshold_pending';
    expect(await proposeThresholdAction(null, proposal())).toMatchObject({
      formError: expect.stringContaining('already waiting for approval') as string,
    });
    refusal = 'accounting.balance_watch_threshold_invalid';
    expect(await proposeThresholdAction(null, proposal())).toMatchObject({
      fieldErrors: { amount: "This amount can't be used." },
    });
  });

  it('sends each decision to its own route with the dialog key', async () => {
    await approveThresholdAction(null, form({ thresholdId: ID }));
    await withdrawThresholdAction(null, form({ thresholdId: ID }));
    await rejectThresholdAction(null, form({ thresholdId: ID, reason: 'Too low' }));
    expect(apiPost.mock.calls).toEqual([
      [`${BASE}/${ID}/approve`, {}, KEY],
      [`${BASE}/${ID}/withdraw`, {}, KEY],
      [`${BASE}/${ID}/reject`, { reason: 'Too low' }, KEY],
    ]);
  });

  it.each([
    ['not_found', /no longer exists/],
    ['not_pending', /already been decided/],
    ['self_approval', /someone else must approve/],
    ['not_the_proposer', /Only the person who proposed/],
  ])('names the refusal %s', async (suffix, message) => {
    refusal = `accounting.balance_watch_threshold_${suffix}`;
    const result = await approveThresholdAction(null, form({ thresholdId: ID }));
    expect(result.ok ? '' : result.formError).toMatch(message);
  });
});
