import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const ID = '60000000-0000-4000-8000-000000000001';
const SET = '60000000-0000-4000-8000-000000000021';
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

const actions = await import('./deposit-product-actions');
const { rulesDefaults } = await import('./deposit-product-schemas');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const product = (family: string, productType: string) =>
  form({
    family,
    values: JSON.stringify({ name: 'Everyday savings', code: 'every', productType }),
  });
const rules = (over: Record<string, unknown> = {}, sent: Record<string, string> = {}) =>
  form({
    family: 'savings',
    productId: ID,
    productType: 'ORDINARY',
    currencyCode: 'KES',
    values: JSON.stringify({
      ...rulesDefaults(null, []),
      effectiveFrom: '2027-01-01',
      mappingSetId: SET,
      interestPayment: 'MONTHLY',
      tiers: [{ from: '0', rate: '3' }],
      dormancyMonths: '12',
      ...over,
    }),
    ...sent,
  });
const act = (fields: Record<string, string> = {}) =>
  form({ family: 'savings', versionId: ID, ...fields });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('createDepositProduct', () => {
  it('sends each family to its own route, and a kind for savings alone', async () => {
    apiPost.mockResolvedValue({ id: ID });
    await expect(
      actions.createDepositProduct(null, product('savings', 'ORDINARY')),
    ).rejects.toThrow(`REDIRECT:/deposits/products/savings/${ID}`);
    await expect(actions.createDepositProduct(null, product('bosa', ''))).rejects.toThrow(
      `REDIRECT:/deposits/products/member-deposits/${ID}`,
    );
    const sent = { code: 'EVERY', name: 'Everyday savings' };
    expect(apiPost.mock.calls).toEqual([
      ['/api/v1/tenant/savings-products', { ...sent, product_type: 'ORDINARY' }, KEY],
      ['/api/v1/tenant/bosa-products', sent, KEY],
    ]);
  });

  it('puts a taken code at its field', async () => {
    apiPost.mockRejectedValue(new Refused('deposits.product_code_taken'));
    expect(await actions.createDepositProduct(null, product('savings', 'ORDINARY'))).toMatchObject({
      fieldErrors: { code: expect.stringMatching(/Another product/) },
    });
  });
});

describe('proposeProductRules', () => {
  it('sends the whole rules and opens the version', async () => {
    apiPost.mockResolvedValue({ id: SET });
    await expect(actions.proposeProductRules(null, rules())).rejects.toThrow(
      `REDIRECT:/deposits/products/savings/${ID}/rules/${SET}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/tenant/savings-products/${ID}/versions`,
      expect.objectContaining({ interest_payment: 'MONTHLY', dormancy_months: 12 }),
      KEY,
    );
  });

  it('checks the values again for the kind the page named', async () => {
    expect(
      await actions.proposeProductRules(null, rules({}, { productType: 'FIXED' })),
    ).toMatchObject({ fieldErrors: { termMonthsMin: expect.any(String) } });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    ['deposits.effective_from_past', 'effectiveFrom'],
    ['deposits.starts_before_predecessor', 'effectiveFrom'],
    ['deposits.control_account_wrong', 'mappingSetId'],
    ['accounting.mapping_role_missing', 'mappingSetId'],
  ])('takes %s to its field', async (code, field) => {
    apiPost.mockRejectedValue(new Refused(code));
    expect(await actions.proposeProductRules(null, rules())).toMatchObject({
      ok: false,
      fieldErrors: { [field]: expect.any(String) },
    });
  });

  it.each([
    ['regulatory.parameter_missing', /regulatory pack.*platform administrator/],
    ['deposits.receipts_required', /Settings, under Payments/],
  ])('says what to do about %s', async (code, words) => {
    apiPost.mockRejectedValue(new Refused(code));
    expect(await actions.proposeProductRules(null, rules())).toMatchObject({
      formError: expect.stringMatching(words),
    });
  });
});

describe('the decisions', () => {
  it('sends each to its own route', async () => {
    apiPost.mockResolvedValue({});
    expect(await actions.approveProductRules(null, act())).toEqual({ ok: true });
    expect(await actions.withdrawProductRules(null, act({ family: 'bosa' }))).toEqual({ ok: true });
    expect(await actions.rejectProductRules(null, act({ reason: 'Too high.' }))).toEqual({
      ok: true,
    });
    expect(apiPost.mock.calls).toEqual([
      [`/api/v1/tenant/savings-product-versions/${ID}/approve`, {}, KEY],
      [`/api/v1/tenant/bosa-product-versions/${ID}/withdraw`, {}, KEY],
      [`/api/v1/tenant/savings-product-versions/${ID}/reject`, { reason: 'Too high.' }, KEY],
    ]);
  });

  it('explains what changed since the proposal, without a field the dialog lacks', async () => {
    apiPost.mockRejectedValue(new Refused('deposits.control_account_wrong'));
    expect(await actions.approveProductRules(null, act())).toMatchObject({
      formError: expect.stringMatching(/account kept for this money/),
      fieldErrors: {},
    });
  });

  it('asks for a reason before it sends a rejection', async () => {
    expect(await actions.rejectProductRules(null, act({ reason: ' ' }))).toMatchObject({
      ok: false,
    });
    expect(apiPost).not.toHaveBeenCalled();
  });
});
