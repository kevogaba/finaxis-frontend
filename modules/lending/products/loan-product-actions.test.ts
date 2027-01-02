import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const ID = '64000000-0000-4000-8000-000000000001';
const VERSION = '64000000-0000-4000-8000-000000000021';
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
        field: error.field,
      };
    }
    return { ok: true };
  },
}));
class Refused extends Error {
  field?: string;
}

const actions = await import('./loan-product-actions');
const { rulesDefaults } = await import('./loan-product-schemas');
const { versionFixture } = await import('./loan-product-fixtures');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const product = () => form({ values: JSON.stringify({ name: 'Normal loan', code: 'normal' }) });
const rules = (over: Record<string, unknown> = {}) =>
  form({
    productId: ID,
    currencyCode: 'KES',
    values: JSON.stringify({
      ...rulesDefaults(versionFixture(), { mappingSets: [ID], policies: [ID] }),
      effectiveFrom: '2027-01-01',
      ...over,
    }),
  });
const act = (fields: Record<string, string> = {}) => form({ versionId: ID, ...fields });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('createLoanProduct', () => {
  it('creates it under a code in capitals, and opens its record', async () => {
    apiPost.mockResolvedValue({ id: ID });
    await expect(actions.createLoanProduct(null, product())).rejects.toThrow(
      `REDIRECT:/loans/products/${ID}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/tenant/loan-products',
      { code: 'NORMAL', name: 'Normal loan' },
      KEY,
    );
  });

  it('puts a taken code at its field', async () => {
    apiPost.mockRejectedValue(new Refused('lending.product_code_taken'));
    expect(await actions.createLoanProduct(null, product())).toMatchObject({
      fieldErrors: { code: expect.stringMatching(/Another loan product/) },
    });
  });
});

describe('proposeLoanRules', () => {
  it('sends the whole rules and opens the version', async () => {
    apiPost.mockResolvedValue({ id: VERSION });
    await expect(actions.proposeLoanRules(null, rules())).rejects.toThrow(
      `REDIRECT:/loans/products/${ID}/rules/${VERSION}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/tenant/loan-products/${ID}/versions`,
      expect.objectContaining({ effective_from: '01-01-2027', amount_min: '5000' }),
      KEY,
    );
  });

  it('checks the values again before they leave', async () => {
    expect(await actions.proposeLoanRules(null, rules({ amountMin: '-1' }))).toMatchObject({
      fieldErrors: { amountMin: expect.any(String) },
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    ['lending.effective_from_past', 'effectiveFrom'],
    ['lending.term_too_long', 'instalmentsMax'],
    ['lending.security_insufficient', 'depositsCover'],
    ['lending.policy_not_in_force', 'policyId'],
    ['lending.control_account_wrong', 'mappingSetId'],
    ['accounting.mapping_role_missing', 'mappingSetId'],
  ])('takes %s to its field', async (code, field) => {
    apiPost.mockRejectedValue(new Refused(code));
    expect(await actions.proposeLoanRules(null, rules())).toMatchObject({
      ok: false,
      fieldErrors: { [field]: expect.any(String) },
    });
  });

  it.each([
    ['regulatory.parameter_missing', /regulatory pack.*platform administrator/],
    ['lending.receipts_required', /Settings, under Payments/],
    ['lending.looser_than_bylaw', /easier than your by-laws/],
  ])('says what to do about %s', async (code, words) => {
    apiPost.mockRejectedValue(new Refused(code));
    expect(await actions.proposeLoanRules(null, rules())).toMatchObject({
      formError: expect.stringMatching(words),
    });
  });

  it('takes a check that is easier than the by-laws to its field', async () => {
    const refused = Object.assign(new Refused('lending.looser_than_bylaw'), {
      field: 'appraisal.rules[1]',
    });
    apiPost.mockRejectedValue(refused);
    expect(
      await actions.proposeLoanRules(null, rules({ depositMultiple: '3', netPayPercent: '20' })),
    ).toMatchObject({ fieldErrors: { netPayPercent: expect.stringMatching(/by-laws/) } });
  });
});

describe('the decisions', () => {
  it('sends each to its own route', async () => {
    apiPost.mockResolvedValue({});
    expect(await actions.approveLoanRules(null, act())).toEqual({ ok: true });
    expect(await actions.withdrawLoanRules(null, act())).toEqual({ ok: true });
    expect(await actions.rejectLoanRules(null, act({ reason: 'Too high.' }))).toEqual({ ok: true });
    const path = `/api/v1/tenant/loan-product-versions/${ID}`;
    expect(apiPost.mock.calls).toEqual([
      [`${path}/approve`, {}, KEY],
      [`${path}/withdraw`, {}, KEY],
      [`${path}/reject`, { reason: 'Too high.' }, KEY],
    ]);
  });

  it('explains what changed since the proposal, without a field the dialog lacks', async () => {
    apiPost.mockRejectedValue(new Refused('lending.policy_not_in_force'));
    expect(await actions.approveLoanRules(null, act())).toMatchObject({
      formError: expect.stringMatching(/not in force/),
      fieldErrors: {},
    });
  });

  it('asks for a reason before it sends a rejection', async () => {
    expect(await actions.rejectLoanRules(null, act({ reason: ' ' }))).toMatchObject({ ok: false });
    expect(apiPost).not.toHaveBeenCalled();
  });
});
