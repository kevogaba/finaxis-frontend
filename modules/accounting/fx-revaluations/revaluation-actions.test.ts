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

const { runRevaluationAction } = await import('./revaluation-actions');

const KEY = '11111111-1111-4111-8111-111111111111';
const PERIOD = '22222222-2222-4222-8222-222222222222';
const RUN = 'eb000000-0000-4000-8000-000000000001';

function form(): FormData {
  const data = new FormData();
  data.set('idempotencyKey', KEY);
  data.set('periodId', PERIOD);
  return data;
}

describe('runRevaluationAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    refusal = null;
  });

  it("sends the period under the dialog's key, then opens the run", async () => {
    apiPost.mockResolvedValueOnce({ run: { id: RUN }, lines: [] });
    await expect(runRevaluationAction(null, form())).rejects.toThrow(
      `NEXT_REDIRECT:/accounting/fx-revaluations/${RUN}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/accounting/fx-revaluations',
      { fiscal_period_id: PERIOD },
      KEY,
    );
  });

  it.each([
    ['fx_revaluation_closing_rate_missing', /closing rate .* is missing/],
    ['fx_revaluation_account_missing', /FX revaluation designation/],
    ['fx_revaluation_period_not_ended', /hasn't ended/],
    ['fiscal_period_closed', /Reopen it/],
    ['fiscal_period_not_found', /no longer exists/],
  ])('%s says what to do', async (code, message) => {
    refusal = `accounting.${code}`;
    const result = await runRevaluationAction(null, form());
    expect(result).toMatchObject({
      ok: false,
      formError: expect.stringMatching(message) as string,
    });
    expect(redirect).not.toHaveBeenCalled();
  });
});
