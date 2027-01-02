import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { LOAN_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PRODUCTS = '/tenant/loan-products';
const VERSIONS = '/tenant/loan-product-versions';
const POLICIES = '/tenant/loan-approval-policies';
const RULES_OF_SCHOOL = `${PRODUCTS}/${LOAN_IDS.school}/versions`;

const TERMS = {
  effective_from: '01-01-2027',
  amount_min: '1000',
  amount_max: '50000',
  interest: {
    method: 'REDUCING_ANNUITY',
    annual_rate: '12',
    late_interest: 'ACTUAL_BALANCE',
    day_count: 'ACTUAL_365',
  },
  repayment: {
    frequency: 'MONTHLY',
    instalments_min: 1,
    instalments_max: 12,
    rounding_step: '1',
    allocation_order: ['PENALTY', 'FEE', 'INTEREST', 'PRINCIPAL'],
    prepayment_mode: 'REDUCE_TERM',
  },
  appraisal: { rules: [], route: ['APPRAISAL'] },
  offer: { acceptance_methods: ['SIGNED_AGREEMENT'], days: 14 },
  mapping_set_id: LOAN_IDS.mappingSet,
  approval_policy_id: LOAN_IDS.policy,
};
type Terms = Record<string, unknown>;
const repayment = (over: Terms) => ({ repayment: { ...TERMS.repayment, ...over } });
const appraisal = (over: Terms) => ({ appraisal: { ...TERMS.appraisal, ...over } });
const charge = (over: Terms = {}) => ({
  ...{ code: 'FEE', name: 'Fee', basis: 'PERCENT', value: '1', timing: 'DEDUCTED' },
  ...over,
});

async function client(request: APIRequestContext, scenario: ScenarioName) {
  const headers = await contextFor(request, scenario, null);
  const get = async (path: string) => {
    const response = await request.get(api(path), { headers });
    return { status: response.status(), body: (await response.json()) as Terms };
  };
  const post = async (path: string, data: unknown = {}) => {
    const response = await request.post(api(path), {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data,
    });
    return { status: response.status(), body: (await response.json()) as Terms };
  };
  return { get, post };
}

test.describe('fake API loan products (platform #605, V139)', () => {
  test('lists them by code, in the wire shape', async ({ request }) => {
    const { get } = await client(request, 'loans-pending');
    const { items } = (await get(PRODUCTS)).body as { items: Terms[] };
    expect(items.map(({ code }) => code)).toEqual(['EMERGENCY', 'NORMAL', 'SCHOOL']);
    expect(items[1]).toMatchObject({
      version_in_force_id: LOAN_IDS.normalApproved,
      pending_version_id: LOAN_IDS.normalPending,
    });
    expect(items[2]).toMatchObject({ version_in_force_id: null, pending_version_id: null });
    expect((await get(`${VERSIONS}/${LOAN_IDS.normalApproved}`)).body).toMatchObject({
      loan_product_id: LOAN_IDS.normal,
      version_number: 2,
      terms: {
        effective_from: '01-01-2026',
        amount_min: '5000.00',
        interest: { annual_rate: '12' },
        charges: [{ value: '1', minimum: '200.00' }, { role: 'INSURANCE_PAYABLE' }],
        penalty: { value: '5', maximum: '2000.00' },
      },
      decision: { status: 'APPROVED', self_approved: false },
    });
    expect((await get(`${PRODUCTS}/${randomUUID()}`)).status).toBe(404);
  });

  test('creates a product once for a code', async ({ request }) => {
    const { post } = await client(request, 'loans');
    expect(await post(PRODUCTS, { code: 'NORMAL', name: 'Another' })).toMatchObject({
      status: 409,
      body: { code: 'lending.product_code_taken' },
    });
    expect((await post(PRODUCTS, { code: 'ASSET', name: 'Asset loan' })).status).toBe(201);
  });

  test('refuses rules in the platform’s order, naming the field', async ({ request }) => {
    const { post } = await client(request, 'loans');
    const invalid = 'lending.product_terms_invalid';
    const cases: [Terms, string, string?][] = [
      [{ effective_from: '01-01-2020', amount_min: '0' }, 'lending.effective_from_past'],
      [{ effective_from: '01-01-2099' }, 'lending.effective_from_too_far'],
      [{ amount_min: '0' }, invalid, 'amount_min'],
      [{ amount_max: '999' }, invalid, 'amount_max'],
      [{ interest: { ...TERMS.interest, method: 'FLAT' } }, invalid, 'interest.late_interest'],
      [repayment({ instalments_min: 13 }), invalid, 'repayment.instalments_min'],
      [repayment({ principal_grace: 1 }), invalid, 'repayment.principal_grace'],
      [repayment({ frequency: 'WEEKLY', due_day: 5 }), invalid, 'repayment.due_day'],
      [appraisal({ route: [] }), invalid, 'appraisal.route'],
      [{ security: [{ kind: 'GUARANTORS', cover_percent: '100' }] }, invalid, 'appraisal.route'],
      [{ charges: [charge(), charge()] }, invalid, 'charges'],
      [{ charges: [charge({ value: '101' })] }, invalid, 'charges[0]'],
      [{ penalty: { basis: 'PERCENT', value: '5' } }, invalid, 'penalty.base'],
      [
        appraisal({ rules: [{ type: 'DEPOSIT_MULTIPLE', limit: '4' }] }),
        'lending.looser_than_bylaw',
        'appraisal.rules[0]',
      ],
      [
        { approval_policy_id: LOAN_IDS.pendingPolicy },
        'lending.policy_not_in_force',
        'approval_policy_id',
      ],
      [{ mapping_set_id: randomUUID() }, 'accounting.mapping_set_not_found'],
      [
        { mapping_set_id: LOAN_IDS.otherMappingSet },
        'lending.control_account_wrong',
        'mapping_set_id',
      ],
    ];
    for (const [over, code, field] of cases) {
      const { body } = await post(RULES_OF_SCHOOL, { ...TERMS, ...over });
      expect(body.code, `${code} ${field ?? ''}`).toBe(code);
      if (field) expect(body.violations).toEqual([expect.objectContaining({ field })]);
    }
    expect((await post(RULES_OF_SCHOOL, TERMS)).status).toBe(201);
    expect((await post(RULES_OF_SCHOOL, TERMS)).body.code).toBe('lending.pending_exists');
  });

  test('needs receipts before any rule', async ({ request }) => {
    const { post } = await client(request, 'loans-no-receipts');
    expect((await post(RULES_OF_SCHOOL, TERMS)).body.code).toBe('lending.receipts_required');
  });

  test('approves, and ends the rules before them the day before', async ({ request }) => {
    const { get, post } = await client(request, 'loans-pending');
    const pending = `${VERSIONS}/${LOAN_IDS.normalPending}`;
    expect(await post(`${pending}/withdraw`)).toMatchObject({
      status: 403,
      body: { code: 'lending.not_proposer' },
    });
    expect((await post(`${pending}/reject`, {})).body.code).toBe('lending.reason_required');
    expect((await post(`${pending}/approve`)).status).toBe(200);
    expect((await get(`${VERSIONS}/${LOAN_IDS.normalApproved}`)).body).toMatchObject({
      decision: { status: 'SUPERSEDED' },
      effective_to: '30-09-2026',
    });
    // Still the one that applies today.
    expect((await get(`${PRODUCTS}/${LOAN_IDS.normal}`)).body).toMatchObject({
      version_in_force_id: LOAN_IDS.normalApproved,
      pending_version_id: null,
    });
    expect((await post(`${pending}/approve`)).body.code).toBe('lending.not_pending');
  });

  test('holds the proposer to the setting, and never lets them reject', async ({ request }) => {
    const path = `${VERSIONS}/${LOAN_IDS.normalPending}`;
    const on = await client(request, 'loans-own-pending');
    expect((await on.post(`${path}/approve`)).body.code).toBe('lending.self_decision');
    const off = await client(request, 'loans-self-approval');
    expect((await off.post(`${path}/reject`, { reason: 'No.' })).body.code).toBe(
      'lending.self_decision',
    );
    expect((await off.post(`${path}/approve`)).status).toBe(200);
  });

  test('lists the approval policies by state, each with its stages', async ({ request }) => {
    const { get } = await client(request, 'loans');
    const { items } = (await get(`${POLICIES}?status=APPROVED`)).body as { items: Terms[] };
    expect(items.map(({ code }) => code)).toEqual(['STANDARD']);
    expect((await get(`${POLICIES}/${LOAN_IDS.policy}`)).body).toMatchObject({
      stages: [
        { stage_type: 'APPROVAL', uses_authority_limit: true },
        { stage_type: 'COMMITTEE', uses_authority_limit: false },
        { stage_type: 'BOARD', uses_authority_limit: false },
      ],
    });
  });

  test('refuses a caller without the permission', async ({ request }) => {
    const { get, post } = await client(request, 'bylaws');
    expect((await get(PRODUCTS)).status).toBe(403);
    expect((await get(POLICIES)).status).toBe(403);
    expect((await post(RULES_OF_SCHOOL, TERMS)).status).toBe(403);
  });
});
