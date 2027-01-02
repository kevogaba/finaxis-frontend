import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { IDS, LOAN_ACCOUNT_IDS, WAIVER_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

interface Body {
  code: string;
  id: string;
  total: number;
  items: { type: string; record_id: string }[];
  [field: string]: unknown;
}

async function client(
  request: APIRequestContext,
  scenario: ScenarioName = 'loan-waivers',
  branchId: string | null = IDS.headOffice,
) {
  const headers = await contextFor(request, scenario, branchId);
  const get = async (path: string) =>
    (await (await request.get(api(path), { headers })).json()) as Body;
  const post = async (path: string, data: object = {}) => {
    const response = await request.post(api(path), {
      data,
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
    });
    return { status: response.status(), body: (await response.json()) as Body };
  };
  const approve = async (id: string) => await post(`/loan-waivers/${id}/approve`);
  return { get, post, approve };
}
const late = `/loans/${LOAN_ACCOUNT_IDS.late}`;

test.describe('waivers and approvals of loans on the fake API', () => {
  test('a waiver is at most what is owed, and one of a kind waits', async ({ request }) => {
    const { post } = await client(request);
    const ask = async (kind: string, amount: string) =>
      (await post(`${late}/waivers`, { kind, amount, reason: 'Ill' })).body.code;
    expect(await ask('PENALTY_WAIVER', '100')).toBe('lending.pending_exists');
    expect(await ask('FEE_WAIVER', '1')).toBe('lending.waiver_exceeds_waivable');
    expect(await ask('INTEREST_WAIVER', '0.001')).toBe('lending.field_invalid');
    const asked = await post(`${late}/waivers`, {
      ...{ kind: 'INTEREST_WAIVER', amount: '10', reason: 'Ill' },
    });
    expect(asked.status).toBe(201);
    expect(asked.body).toMatchObject({ status: 'PENDING', row_version: 0 });
  });

  test('approving takes it off the loan, once', async ({ request }) => {
    const { get, approve } = await client(request);
    const before = (await get(late)).owed as { penalty: string };
    expect((await approve(WAIVER_IDS.penalties)).body.status).toBe('APPROVED');
    const after = (await get(late)).owed as { penalty: string };
    expect(Number(before.penalty) - Number(after.penalty)).toBeCloseTo(400);
    expect((await approve(WAIVER_IDS.penalties)).status).toBe(409);
  });

  test('interest that is waived is no longer owed', async ({ request }) => {
    const { get, approve } = await client(request, 'loan-waivers', IDS.westlands);
    const at = `/loans/${LOAN_ACCOUNT_IDS.westlands}`;
    const before = (await get(at)).owed as { interest: string };
    expect((await approve(WAIVER_IDS.westlands)).body.status).toBe('APPROVED');
    const after = (await get(at)).owed as { interest: string };
    expect(Number(before.interest) - Number(after.interest)).toBeCloseTo(20);
  });

  test('approving needs a second person, a limit and the branch', async ({ request }) => {
    const { approve } = await client(request);
    expect((await approve(WAIVER_IDS.own)).status).toBe(403);
    expect((await approve(WAIVER_IDS.westlands)).body.code).toBe('accounting.context_mismatch');
    for (const scenario of ['loan-waivers-no-limit', 'loan-waivers-low-limit'] as const) {
      const other = await client(request, scenario);
      expect((await other.approve(WAIVER_IDS.penalties)).body.code).toBe(
        'lending.waiver_authority_limit',
      );
    }
  });

  test('one list holds what others asked for', async ({ request }) => {
    const { get } = await client(request);
    const all = await get('/loan-approvals?own=false&page=0&size=50');
    const types = new Set(all.items.map(({ type }) => type));
    expect([...types].sort()).toEqual(
      [
        'APPROVAL_POLICY',
        'CORE_CAPITAL',
        'INSIDER',
        'INSIDER_END',
        'PRODUCT_TERMS',
        'WAIVER',
      ].filter((type) => types.has(type)),
    );
    expect(types.size).toBeGreaterThan(3);
    expect(all.items.map(({ record_id }) => record_id)).not.toContain(WAIVER_IDS.own);
    expect((await get('/loan-approvals/pending-count?own=false')).total).toBe(all.items.length);
  });
});
