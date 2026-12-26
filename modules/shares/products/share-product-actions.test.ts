import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

type Write = (path: string, body: Record<string, unknown>, key: string) => Promise<unknown>;
const ID = '5a000000-0000-4000-8000-000000000001';
const SET = '5a000000-0000-4000-8000-000000000021';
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

const actions = await import('./share-product-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const product = form({
  values: JSON.stringify({ name: 'Ordinary shares', code: 'ordinary', shareClass: 'COMPULSORY' }),
});
const terms = (over: Record<string, string> = {}) =>
  form({
    productId: ID,
    currencyCode: 'KES',
    values: JSON.stringify({
      effectiveFrom: '2027-01-01',
      parValue: '100',
      minimumPaid: '20000',
      transferable: 'true',
      seizableOnDefault: 'false',
      mappingSetId: SET,
      regulatorApprovalReference: '',
      ...over,
    }),
  });
const act = (fields: Record<string, string> = {}) => form({ versionId: ID, ...fields });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('createShareProduct', () => {
  it('sends the product under the form key and opens its record', async () => {
    apiPost.mockResolvedValue({ id: ID });
    await expect(actions.createShareProduct(null, product)).rejects.toThrow(
      `REDIRECT:/shares/products/${ID}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/tenant/share-products',
      { code: 'ORDINARY', name: 'Ordinary shares', share_class: 'COMPULSORY' },
      KEY,
    );
  });

  it('puts a taken code at its field', async () => {
    apiPost.mockRejectedValue(new Refused('shares.product_code_taken'));
    expect(await actions.createShareProduct(null, product)).toMatchObject({
      fieldErrors: { code: 'Another share product has this code.' },
    });
  });
});

describe('proposeShareTerms', () => {
  it('sends the whole terms and opens the version', async () => {
    apiPost.mockResolvedValue({ id: SET });
    await expect(actions.proposeShareTerms(null, terms())).rejects.toThrow(
      `REDIRECT:/shares/products/${ID}/terms/${SET}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/tenant/share-products/${ID}/versions`,
      expect.objectContaining({ par_value: '100', refund_rule: 'NEVER' }),
      KEY,
    );
  });

  it('checks the values again in the currency the page named', async () => {
    expect(await actions.proposeShareTerms(null, terms({ parValue: '1.005' }))).toMatchObject({
      fieldErrors: { parValue: 'Use at most 2 decimals for KES.' },
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    ['shares.minimum_below_bylaws', 'minimumPaid'],
    ['shares.seizure_not_allowed', 'seizableOnDefault'],
    ['shares.approval_reference_required', 'regulatorApprovalReference'],
    ['shares.starts_before_predecessor', 'effectiveFrom'],
    ['accounting.mapping_role_missing', 'mappingSetId'],
  ])('takes %s to its field', async (code, field) => {
    apiPost.mockRejectedValue(new Refused(code));
    const result = await actions.proposeShareTerms(null, terms());
    expect(result).toMatchObject({ ok: false, fieldErrors: { [field]: expect.any(String) } });
  });

  it('says who can help when the regulatory pack is silent', async () => {
    apiPost.mockRejectedValue(new Refused('regulatory.parameter_missing'));
    expect(await actions.proposeShareTerms(null, terms())).toMatchObject({
      formError: expect.stringMatching(/regulatory pack.*platform administrator/),
    });
  });
});

describe('the decisions', () => {
  it('sends each to its own route', async () => {
    apiPost.mockResolvedValue({});
    expect(await actions.approveShareTerms(null, act())).toEqual({ ok: true });
    expect(await actions.withdrawShareTerms(null, act())).toEqual({ ok: true });
    expect(await actions.rejectShareTerms(null, act({ reason: 'Too high.' }))).toEqual({
      ok: true,
    });
    const root = `/api/v1/tenant/share-product-versions/${ID}`;
    expect(apiPost.mock.calls).toEqual([
      [`${root}/approve`, {}, KEY],
      [`${root}/withdraw`, {}, KEY],
      [`${root}/reject`, { reason: 'Too high.' }, KEY],
    ]);
  });

  it('explains what changed since the proposal, without a field the dialog lacks', async () => {
    apiPost.mockRejectedValue(new Refused('shares.minimum_below_bylaws'));
    expect(await actions.approveShareTerms(null, act())).toMatchObject({
      formError: expect.stringMatching(/by-laws/),
      fieldErrors: {},
    });
    apiPost.mockRejectedValue(new Refused('shares.version_self_decision'));
    expect(await actions.approveShareTerms(null, act())).toMatchObject({
      formError: 'You proposed these terms, so someone else must decide them.',
    });
  });

  it('asks for a reason before it sends a rejection', async () => {
    expect(await actions.rejectShareTerms(null, act({ reason: ' ' }))).toMatchObject({ ok: false });
    expect(apiPost).not.toHaveBeenCalled();
  });
});
