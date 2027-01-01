import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { LOAN_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const POLICIES = '/tenant/loan-approval-policies';
type Json = Record<string, unknown>;

const stage = (over: Json = {}) => ({
  ...{ sequence: 1, stage_type: 'COMMITTEE', scope: 'TENANT', quorum: 3 },
  ...over,
});
const board = stage({ sequence: 2, stage_type: 'BOARD', flags: ['INSIDER'] });
const rules = (over: Json = {}) => ({
  ...{ code: 'STANDARD', name: 'Standard loans', effective_from: '01-01-2027' },
  stages: [stage(), board],
  ...over,
});

async function client(request: APIRequestContext, scenario: ScenarioName) {
  const headers = await contextFor(request, scenario, null);
  const get = async (path: string) => {
    const response = await request.get(api(path), { headers });
    return { status: response.status(), body: (await response.json()) as Json };
  };
  const post = async (path: string, data: unknown = {}) => {
    const response = await request.post(api(path), {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data,
    });
    return { status: response.status(), body: (await response.json()) as Json };
  };
  return { get, post };
}

test.describe('fake API loan approval policies (platform #606, V138)', () => {
  test('lists the versions by code, filters them and reads one', async ({ request }) => {
    const { get } = await client(request, 'loans');
    const codes = async (query: string) =>
      ((await get(`${POLICIES}${query}`)).body as { items: Json[] }).items.map(({ code }) => code);
    expect(await codes('')).toEqual(['LARGE', 'STANDARD']);
    expect(await codes('?status=APPROVED')).toEqual(['STANDARD']);
    expect(await codes('?code=LARGE&status=APPROVED')).toEqual([]);
    expect((await get(`${POLICIES}/${LOAN_IDS.policy}`)).body).toMatchObject({
      currency_code: 'KES',
      stages: [
        { stage_type: 'APPROVAL', uses_authority_limit: true },
        { stage_type: 'COMMITTEE', band_from: '100000.00', uses_authority_limit: false },
        { stage_type: 'BOARD', flags: ['INSIDER'] },
      ],
    });
    expect((await get(`${POLICIES}/${randomUUID()}`)).status).toBe(404);
  });

  test('tells the stages of one loan, whose band ends with its upper amount', async ({
    request,
  }) => {
    const { get } = await client(request, 'loans');
    const route = async (query: string) => get(`${POLICIES}/${LOAN_IDS.policy}/route?${query}`);
    const types = async (query: string) =>
      ((await route(query)).body as { stages: Json[] }).stages.map(({ stage_type }) => stage_type);
    expect(await types('amount=100000')).toEqual(['APPROVAL']);
    expect(await types('amount=100000.01')).toEqual(['COMMITTEE']);
    expect(await types('amount=5000&flags=INSIDER')).toEqual(['APPROVAL', 'BOARD']);
    expect(await route('amount=0')).toMatchObject({
      status: 422,
      body: { code: 'lending.field_invalid' },
    });
    expect((await route('amount=lots')).status).toBe(400);
    expect((await route('amount=5&flags=FRIEND')).status).toBe(400);
  });

  test('refuses rules that leave somebody out, naming the stage', async ({ request }) => {
    const { post } = await client(request, 'loans');
    const refused = async (over: Json) => {
      const { status, body } = await post(POLICIES, rules(over));
      const [violation] = (body.violations ?? []) as { field: string }[];
      return [status, body.code, violation?.field];
    };
    const stages = (...all: Json[]) => refused({ stages: all });
    const wrong = [422, 'lending.policy_stages_invalid'];
    expect(await stages()).toEqual([...wrong, 'stages']);
    expect(await stages(stage())).toEqual([...wrong, 'stages']);
    expect(await stages(board)).toEqual([...wrong, 'stages']);
    expect(await stages(stage({ quorum: 16 }), board)).toEqual([...wrong, 'stages[0]']);
    expect(await stages(stage({ band_to: '100' }), stage({ band_from: '200' }), board)).toEqual([
      ...wrong,
      'stages[1]',
    ]);
    expect(
      await stages(
        stage({ stage_type: 'RECOMMENDATION', may_override_appraisal: true }),
        ...[stage({ sequence: 3 }), board],
      ),
    ).toEqual([...wrong, 'stages[0]']);
    expect(await refused({ effective_from: '01-01-2025' })).toEqual([
      ...[422, 'lending.effective_from_past', undefined],
    ]);
    expect(await refused({ code: 'standard' })).toEqual([422, 'lending.field_invalid', 'code']);
  });

  test('keeps every digit of a large amount, and wants each stage whole', async ({ request }) => {
    const { get, post } = await client(request, 'loans');
    const limit = '9007199254740993';
    const { body } = await post(
      POLICIES,
      rules({
        stages: [
          stage({ stage_type: 'APPROVAL', quorum: 1, band_to: limit }),
          stage({ sequence: 2, band_from: limit }),
          { ...board, sequence: 3 },
        ],
      }),
    );
    const path = `${POLICIES}/${String(body.id)}`;
    expect((await get(path)).body).toMatchObject({ stages: [{ band_to: `${limit}.00` }, {}, {}] });
    expect((await get(`${path}/route?amount=${limit}.01`)).body).toMatchObject({
      stages: [{ stage_type: 'COMMITTEE' }],
    });
    for (const over of [{ scope: undefined }, { quorum: null }, { quorum: 1.5 }]) {
      expect((await post(POLICIES, rules({ stages: [stage(over), board] }))).status).toBe(400);
    }
  });

  test('asks for the credit committee on every loan where the law does', async ({ request }) => {
    const small = rules({
      stages: [
        stage({ stage_type: 'APPROVAL', band_to: '100000' }),
        stage({ sequence: 2, band_from: '100000' }),
        { ...board, sequence: 3 },
      ],
    });
    const required = await client(request, 'loans-committee-required');
    expect((await required.post(POLICIES, small)).body.code).toBe('lending.policy_stages_invalid');
    expect((await required.post(POLICIES, rules())).status).toBe(201);
    const unstated = await client(request, 'loans-committee-unstated');
    expect((await unstated.post(POLICIES, rules())).body.code).toBe('regulatory.parameter_missing');
  });

  test('takes over from the approved version, one waiting for each code', async ({ request }) => {
    const { get, post } = await client(request, 'loans-self-approval');
    const proposed = await post(POLICIES, rules());
    expect(proposed).toMatchObject({ status: 201, body: { status: 'PENDING', row_version: 0 } });
    expect(await post(POLICIES, rules())).toMatchObject({
      status: 409,
      body: { code: 'lending.pending_exists' },
    });
    const path = `${POLICIES}/${String(proposed.body.id)}`;
    expect((await post(`${path}/reject`, { reason: 'No' })).body.code).toBe(
      'lending.self_decision',
    );
    expect(await post(`${path}/approve`)).toMatchObject({
      status: 200,
      body: { status: 'APPROVED' },
    });
    expect((await get(path)).body).toMatchObject({
      version_number: 2,
      decision: { self_approved: true },
    });
    expect((await get(`${POLICIES}/${LOAN_IDS.policy}`)).body).toMatchObject({
      effective_to: '31-12-2026',
      decision: { status: 'SUPERSEDED' },
    });
  });

  test('needs a second person, and the permission', async ({ request }) => {
    const own = await client(request, 'loans-own-pending');
    const path = `${POLICIES}/${LOAN_IDS.pendingPolicy}`;
    expect((await own.post(`${path}/approve`)).body.code).toBe('lending.self_decision');
    expect((await own.post(`${path}/withdraw`)).body.status).toBe('WITHDRAWN');
    expect((await own.post(`${path}/withdraw`)).body.code).toBe('lending.not_pending');

    const other = await client(request, 'loans-pending');
    expect((await other.post(`${path}/withdraw`)).body.code).toBe('lending.not_proposer');
    expect((await other.post(`${path}/reject`, { reason: 'Too few' })).body.status).toBe(
      'REJECTED',
    );
    const reader = await client(request, 'loans-reader');
    expect((await reader.post(`${path}/approve`)).status).toBe(403);
    expect((await reader.post(POLICIES, rules())).status).toBe(403);
  });
});
