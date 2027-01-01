import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const ID = '64000000-0000-4000-8000-000000000031';
const { apiPost } = vi.hoisted(() => ({ apiPost: vi.fn<Write>() }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: vi.fn(),
  apiPost: (...args: Parameters<Write>) => apiPost(...args),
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

const { approvePolicy, proposePolicy, rejectPolicy, withdrawPolicy } =
  await import('./policy-actions');
const { policyDefaults } = await import('./policy-schemas');
const { policyFixture } = await import('./policy-fixtures');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const POLICIES = '/api/v1/tenant/loan-approval-policies';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const rules = (over: Record<string, unknown> = {}) =>
  form({
    currencyCode: 'KES',
    values: JSON.stringify({
      ...policyDefaults(policyFixture()),
      effectiveFrom: '2027-01-01',
      ...over,
    }),
  });

beforeEach(() => {
  apiPost.mockReset();
});

describe('proposing approval rules', () => {
  it('sends the whole version once under the form key, and opens its record', async () => {
    apiPost.mockResolvedValue({ id: ID });
    await expect(proposePolicy(null, rules())).rejects.toThrow(
      `REDIRECT:/loans/approval-rules/${ID}`,
    );
    expect(apiPost).toHaveBeenCalledOnce();
    expect(apiPost).toHaveBeenCalledWith(
      POLICIES,
      expect.objectContaining({ code: 'STANDARD', effective_from: '01-01-2027' }),
      KEY,
    );
  });

  it('sends nothing while some amount has nobody who decides', async () => {
    const answer = await proposePolicy(null, rules({ stages: [] }));
    expect(answer).toMatchObject({ ok: false, fieldErrors: { stages: expect.any(String) } });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('puts what the platform refuses beside its field', async () => {
    apiPost.mockRejectedValue(new Refused('lending.starts_before_predecessor'));
    expect(await proposePolicy(null, rules())).toMatchObject({
      fieldErrors: { effectiveFrom: expect.stringContaining('after the approved rules') },
    });
    apiPost.mockRejectedValue(new Refused('lending.policy_stages_invalid'));
    expect(await proposePolicy(null, rules())).toMatchObject({
      fieldErrors: { stages: expect.stringContaining('credit committee') },
    });
  });
});

describe('deciding on approval rules', () => {
  it.each([
    ['approve', approvePolicy, undefined],
    ['withdraw', withdrawPolicy, undefined],
    ['reject', rejectPolicy, { reason: 'Too few people' }],
  ] as const)('sends %s for the version it names', async (verb, act, body) => {
    apiPost.mockResolvedValue({});
    const data = form({ id: ID, ...(body ?? {}) });
    expect(await act(null, data)).toMatchObject({ ok: true });
    expect(apiPost).toHaveBeenCalledWith(
      `${POLICIES}/${ID}/${verb}`,
      body ?? expect.anything(),
      KEY,
    );
  });

  it('explains a refusal without naming a field that the dialog lacks', async () => {
    apiPost.mockRejectedValue(new Refused('lending.effective_from_past'));
    expect(await approvePolicy(null, form({ id: ID }))).toMatchObject({
      ok: false,
      formError: 'The start date is before the business date.',
      fieldErrors: {},
    });
  });
});
