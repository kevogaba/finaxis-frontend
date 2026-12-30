import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { DEPOSIT_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const SAVINGS = '/tenant/savings-products';
const SAVINGS_VERSIONS = '/tenant/savings-product-versions';
const BOSA = '/tenant/bosa-products';

const START = {
  effective_from: '01-01-2027',
  day_count: 'ACTUAL_365',
  mapping_set_id: DEPOSIT_IDS.mappingSet,
};
const RULES = {
  ...START,
  interest_payment: 'MONTHLY',
  rate_tiers: [{ from: '0', rate: '3' }],
  tier_method: 'WHOLE',
  dormancy_months: 12,
};
const TERM = {
  ...START,
  interest_payment: 'AT_MATURITY',
  rate_tiers: [{ from: '0', rate: '7' }],
  tier_method: 'WHOLE',
  term_months_min: 3,
  term_months_max: 12,
  early_interest_percent: '50',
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
  return { get, post };
}

test.describe('fake API deposit products (platform #587, V126)', () => {
  test('keeps the families apart, in the wire shape', async ({ request }) => {
    const { get } = await client(request, 'deposits');
    const codes = async (path: string) =>
      ((await get(path)).body.items as { code: string }[]).map(({ code }) => code);
    expect(await codes(BOSA)).toEqual(['DEPOSITS']);
    expect(await codes(SAVINGS)).toEqual(['FIXED', 'HOLIDAY', 'ORDINARY']);
    expect((await get(`${BOSA}/${DEPOSIT_IDS.ordinary}`)).status).toBe(404);
    expect((await get(`${BOSA}/${DEPOSIT_IDS.deposits}`)).body).toMatchObject({
      product_type: 'MEMBER_DEPOSIT',
      currency_code: 'KES',
    });
    const version = await get(`${SAVINGS_VERSIONS}/${DEPOSIT_IDS.ordinaryApproved}`);
    expect(version.body).toMatchObject({
      savings_product_id: DEPOSIT_IDS.ordinary,
      version_number: 2,
      status: 'APPROVED',
      effective_from: '01-01-2026',
      minimum_balance: '500.00',
      rate_tiers: [
        { from: '0.00', rate: '2' },
        { from: '50000.00', rate: '4' },
      ],
      charges: { withdrawal: '30.00', monthly: null, below_minimum: '50.00' },
    });
    const deposits = await get(`/tenant/bosa-product-versions/${DEPOSIT_IDS.depositsApproved}`);
    expect(deposits.body).not.toHaveProperty('rate_tiers');
  });

  test('creates a product once for a code, whichever its family', async ({ request }) => {
    const { post } = await client(request, 'deposits');
    const taken = { code: 'ORDINARY', name: 'Monthly' };
    expect(await post(BOSA, taken)).toMatchObject({
      status: 409,
      body: { code: 'deposits.product_code_taken' },
    });
    const target = { code: 'SCHOOL', name: 'School fees', product_type: 'TARGET' };
    expect(await post(SAVINGS, target)).toMatchObject({
      status: 201,
      body: { product_type: 'TARGET' },
    });
    expect((await post(SAVINGS, { ...target, product_type: 'MEMBER_DEPOSIT' })).status).toBe(400);
  });

  test('refuses rules in the platform’s order', async ({ request }) => {
    const { post } = await client(request, 'deposits');
    const propose = (id: string, body: Record<string, unknown>) =>
      post(`${SAVINGS}/${id}/versions`, body);
    const cases: [Record<string, unknown>, string][] = [
      [{ effective_from: '01-01-2020', rate_tiers: [] }, 'deposits.effective_from_past'],
      [{ effective_from: '01-01-2099' }, 'deposits.effective_from_too_far'],
      [{ rate_tiers: [] }, 'deposits.terms_invalid'],
      [{ dormancy_months: undefined }, 'deposits.terms_invalid'],
      [{ term_months_min: 3, term_months_max: 6 }, 'deposits.terms_invalid'],
      [{ charges: { withdrawal: '0' } }, 'deposits.terms_invalid'],
      [{ withdrawals_from: 11, withdrawals_to: 12 }, 'deposits.terms_invalid'],
      [{ mapping_set_id: randomUUID() }, 'accounting.mapping_set_not_found'],
      [{ mapping_set_id: DEPOSIT_IDS.otherMappingSet }, 'deposits.control_account_wrong'],
    ];
    for (const [over, code] of cases) {
      expect((await propose(DEPOSIT_IDS.ordinary, { ...RULES, ...over })).body.code, code).toBe(
        code,
      );
    }
    expect((await propose(DEPOSIT_IDS.fixed, { ...TERM, dormancy_months: 12 })).body.code).toBe(
      'deposits.terms_invalid',
    );
    expect((await propose(DEPOSIT_IDS.fixed, TERM)).status).toBe(201);
    const holiday = { ...RULES, withdrawals_from: 11, withdrawals_to: 12 };
    expect((await propose(DEPOSIT_IDS.holiday, holiday)).status).toBe(201);
    expect((await propose(DEPOSIT_IDS.ordinary, RULES)).status).toBe(201);
    expect((await propose(DEPOSIT_IDS.ordinary, RULES)).body.code).toBe(
      'deposits.version_pending_exists',
    );
  });

  test('needs the pack and receipts before any rule', async ({ request }) => {
    const path = `${BOSA}/${DEPOSIT_IDS.deposits}/versions`;
    const unset = await client(request, 'deposits-pack-unset');
    expect((await unset.post(path, START)).body.code).toBe('regulatory.parameter_missing');
    const loose = await client(request, 'deposits-no-receipts');
    expect((await loose.post(path, START)).body.code).toBe('deposits.receipts_required');
    const ready = await client(request, 'deposits');
    expect((await ready.post(path, START)).status).toBe(201);
  });

  test('approves, and ends the rules before them the day before', async ({ request }) => {
    const { get, post } = await client(request, 'deposits-pending');
    const pending = `${SAVINGS_VERSIONS}/${DEPOSIT_IDS.ordinaryPending}`;
    expect(await post(`${pending}/withdraw`)).toMatchObject({
      status: 403,
      body: { code: 'deposits.version_not_proposer' },
    });
    expect((await post(`${pending}/reject`, {})).body.code).toBe('deposits.reason_required');
    expect((await post(`${pending}/approve`)).status).toBe(200);
    expect((await get(`${SAVINGS_VERSIONS}/${DEPOSIT_IDS.ordinaryApproved}`)).body).toMatchObject({
      status: 'SUPERSEDED',
      effective_to: '30-09-2026',
    });
    expect((await post(`${pending}/approve`)).body.code).toBe('deposits.version_not_pending');
  });

  test('holds the proposer to the setting, and never lets them reject', async ({ request }) => {
    const path = `${SAVINGS_VERSIONS}/${DEPOSIT_IDS.ordinaryPending}`;
    const on = await client(request, 'deposits-own-pending');
    expect((await on.post(`${path}/approve`)).body.code).toBe('deposits.version_self_decision');
    const off = await client(request, 'deposits-self-approval');
    expect((await off.post(`${path}/reject`, { reason: 'No.' })).body.code).toBe(
      'deposits.version_self_decision',
    );
    expect((await off.post(`${path}/approve`)).status).toBe(200);
  });

  test('refuses a caller without the permission', async ({ request }) => {
    const { get, post } = await client(request, 'bylaws');
    expect((await get(SAVINGS)).status).toBe(403);
    expect((await get(BOSA)).status).toBe(403);
    expect((await post(`${SAVINGS}/${DEPOSIT_IDS.ordinary}/versions`, RULES)).status).toBe(403);
  });
});
