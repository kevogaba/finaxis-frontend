import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { SHARE_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PRODUCTS = '/tenant/share-products';
const VERSIONS = '/tenant/share-product-versions';

const TERMS = {
  effective_from: '01-01-2027',
  par_value: '100',
  minimum_paid: '20000',
  transferable: true,
  refund_rule: 'NEVER',
  seizable_on_default: false,
  mapping_set_id: SHARE_IDS.mappingSet,
};

async function client(request: APIRequestContext, scenario: ScenarioName) {
  const headers = await contextFor(request, scenario, null);
  const get = async (path: string) => {
    const response = await request.get(api(path), { headers });
    return { status: response.status(), body: (await response.json()) as Record<string, unknown> };
  };
  const post = async (path: string, data: unknown = {}) => {
    const response = await request.post(api(path), {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data,
    });
    return { status: response.status(), body: (await response.json()) as Record<string, unknown> };
  };
  return {
    get,
    post,
    propose: (productId: string, over: Record<string, unknown> = {}) =>
      post(`${PRODUCTS}/${productId}/versions`, { ...TERMS, ...over }),
  };
}

test.describe('fake API share products (platform #553, V101)', () => {
  test('lists products by code, and a version in the wire shape', async ({ request }) => {
    const { get } = await client(request, 'shares');
    const list = await get(PRODUCTS);
    expect((list.body.items as { code: string }[]).map(({ code }) => code)).toEqual([
      'ORDINARY',
      'SAVERS',
      'SCHOOL',
    ]);
    const version = await get(`${VERSIONS}/${SHARE_IDS.ordinaryApproved}`);
    expect(version.body).toMatchObject({
      share_product_id: SHARE_IDS.ordinary,
      version_number: 2,
      status: 'APPROVED',
      effective_from: '01-01-2026',
      par_value: '100.00',
      minimum_paid: '20000.00',
      refund_rule: 'NEVER',
    });
    expect((await get(`${PRODUCTS}/${randomUUID()}/versions`)).status).toBe(404);
  });

  test('creates a product once for a code', async ({ request }) => {
    const { post } = await client(request, 'shares');
    const product = { code: 'YOUTH', name: 'Youth shares', share_class: 'VOLUNTARY' };
    expect(await post(PRODUCTS, product)).toMatchObject({
      status: 201,
      body: { code: 'YOUTH', currency_code: 'KES' },
    });
    expect(await post(PRODUCTS, product)).toMatchObject({
      status: 409,
      body: { code: 'shares.product_code_taken' },
    });
    expect(await post(PRODUCTS, { ...product, code: 'a-1' })).toMatchObject({
      status: 422,
      body: { code: 'shares.product_invalid' },
    });
  });

  test('refuses terms in the platform’s order', async ({ request }) => {
    const { propose } = await client(request, 'shares');
    const cases: [Record<string, unknown>, string][] = [
      [{ effective_from: '01-01-2020', par_value: '0' }, 'shares.effective_from_past'],
      [{ effective_from: '01-01-2099' }, 'shares.effective_from_too_far'],
      [{ par_value: '0' }, 'shares.terms_invalid'],
      [{ refund_rule: 'AT_EXIT' }, 'shares.refund_not_allowed'],
      [{ seizable_on_default: true }, 'shares.seizure_not_allowed'],
      [{ par_value: '150' }, 'shares.approval_reference_required'],
      [{ minimum_paid: '19999.99' }, 'shares.minimum_below_bylaws'],
      [{ mapping_set_id: randomUUID() }, 'accounting.mapping_set_not_found'],
    ];
    for (const [over, code] of cases) {
      expect((await propose(SHARE_IDS.ordinary, over)).body.code, code).toBe(code);
    }
    expect((await propose(SHARE_IDS.ordinary)).status).toBe(201);
    expect((await propose(SHARE_IDS.ordinary)).body.code).toBe('shares.version_pending_exists');
  });

  test('reads the pack only for a term it bounds', async ({ request }) => {
    const { propose } = await client(request, 'shares-pack-unset');
    expect((await propose(SHARE_IDS.ordinary, { par_value: '150' })).body.code).toBe(
      'regulatory.parameter_missing',
    );
    const unbounded = { minimum_paid: '0', seizable_on_default: true };
    expect((await propose(SHARE_IDS.savers, unbounded)).status).toBe(201);
  });

  test('approves, and ends the terms before them the day before', async ({ request }) => {
    const { get, post } = await client(request, 'shares-pending');
    expect(await post(`${VERSIONS}/${SHARE_IDS.ordinaryPending}/withdraw`)).toMatchObject({
      status: 403,
      body: { code: 'shares.version_not_proposer' },
    });
    expect((await post(`${VERSIONS}/${SHARE_IDS.ordinaryPending}/approve`)).status).toBe(200);
    expect((await get(`${VERSIONS}/${SHARE_IDS.ordinaryApproved}`)).body).toMatchObject({
      status: 'SUPERSEDED',
      effective_to: '31-12-2026',
    });
    expect((await post(`${VERSIONS}/${SHARE_IDS.ordinaryPending}/approve`)).body.code).toBe(
      'shares.version_not_pending',
    );
  });

  test('holds the proposer to the setting, and never lets them reject', async ({ request }) => {
    const on = await client(request, 'shares-own-pending');
    const path = `${VERSIONS}/${SHARE_IDS.ordinaryPending}`;
    expect((await on.post(`${path}/approve`)).body.code).toBe('shares.version_self_decision');
    const off = await client(request, 'shares-self-approval');
    expect((await off.post(`${path}/reject`, { reason: 'No.' })).body.code).toBe(
      'shares.version_self_decision',
    );
    expect((await off.post(`${path}/approve`)).status).toBe(200);
  });

  test('refuses a caller without the permission', async ({ request }) => {
    const { get, propose } = await client(request, 'bylaws');
    expect((await get(PRODUCTS)).status).toBe(403);
    expect((await propose(SHARE_IDS.ordinary)).status).toBe(403);
  });
});
