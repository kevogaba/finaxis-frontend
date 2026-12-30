import { beforeEach, describe, expect, it, vi } from 'vitest';

const listDepositProducts = vi.fn();
const rulesOf = vi.fn();
const listDepositAccounts = vi.fn();
vi.mock('@/lib/api/load', () => ({
  load: async (read: Promise<unknown>) => {
    try {
      return { ok: true, value: await read };
    } catch {
      return { ok: false, problem: { code: 'x' } };
    }
  },
}));
vi.mock('../products/deposit-product-service', () => ({
  listDepositProducts: (...args: unknown[]) => listDepositProducts(...args) as unknown,
  rulesOf: (...args: unknown[]) => rulesOf(...args) as unknown,
}));
vi.mock('./deposit-account-service', () => ({
  listDepositAccounts: (...args: unknown[]) => listDepositAccounts(...args) as unknown,
}));

const { openingOptions } = await import('./opening-service');

const codes = ['bosa_product.view', 'savings_product.view'];
const holder = { permissions: codes, tenantPermissions: codes };
const product = (id: string, type = 'ORDINARY') => ({ id, name: id, type, currencyCode: 'KES' });
const productPage = (items: unknown[], totalItems = items.length) =>
  Promise.resolve({ items, page: { totalItems } });

beforeEach(() => {
  vi.clearAllMocks();
  listDepositProducts.mockImplementation((family: string) =>
    productPage(
      family === 'bosa'
        ? [product('held', 'MEMBER_DEPOSIT'), product('extra', 'MEMBER_DEPOSIT')]
        : [product('everyday'), product('without-rules'), product('unread')],
    ),
  );
  listDepositAccounts.mockReturnValue(productPage([{ productId: 'held' }]));
  rulesOf.mockResolvedValue(
    new Map([
      ['extra', { inForce: {} }],
      ['everyday', { inForce: {} }],
      ['without-rules', { inForce: null }],
    ]),
  );
});

describe('openingOptions', () => {
  it('offers what has rules in force, less the member deposits already held', async () => {
    const { options, note } = await openingOptions(['savings', 'bosa'], 'member', holder);
    // Rules that couldn't be read don't hide a product: the platform decides.
    expect(options.map(({ productId }) => productId)).toEqual(['everyday', 'unread', 'extra']);
    expect(note).toBeNull();
  });

  it('says when some are missing', async () => {
    listDepositProducts.mockReturnValue(productPage([product('everyday')], 21));
    expect((await openingOptions(['savings'], 'member', holder)).note).toMatch(/first 20/);
    listDepositProducts.mockReturnValue(Promise.reject(new Error('no')));
    expect(await openingOptions(['savings'], 'member', holder)).toEqual({
      options: [],
      note: expect.stringMatching(/could not be read/) as unknown,
    });
    const nobody = { permissions: [], tenantPermissions: [] };
    expect((await openingOptions(['savings'], 'member', nobody)).note).toMatch(/missing/);
  });
});
