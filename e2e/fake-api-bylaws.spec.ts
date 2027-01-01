import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { BYLAW_IDS, IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PATH = '/tenant/bylaws';

const VALUES = {
  entrance_fee: { amount: '500.00', currency: 'KES' },
  exit_notice_days: 45,
  dormancy_months: 12,
  allowed_member_types: ['GROUP', 'INDIVIDUAL'],
};

const listed = (values: Record<string, unknown>) =>
  Object.entries(values).map(([parameter_key, value]) => ({ parameter_key, value }));

async function client(request: APIRequestContext, scenario: ScenarioName) {
  const headers = await contextFor(request, scenario, null);
  const post = (path: string, data: unknown) =>
    request.post(api(path), { headers: { ...headers, 'Idempotency-Key': randomUUID() }, data });
  return {
    get: (path: string) => request.get(api(path), { headers }),
    post,
    propose: (effective_from: string, values: Record<string, unknown> = VALUES) =>
      post(PATH, { effective_from, parameters: listed(values) }),
  };
}

const codeOf = async (response: { json: () => Promise<unknown> }) =>
  ((await response.json()) as { code: string }).code;

test.describe('fake API by-laws (platform #534, V77)', () => {
  test('lists versions by number, newest first, and filters by status', async ({ request }) => {
    const { get } = await client(request, 'bylaws');
    const body = (await (await get(PATH)).json()) as { items: { version_number: number }[] };
    expect(body.items.map((item) => item.version_number)).toEqual([3, 2, 1]);
    expect(body.items[1]).toEqual({
      id: BYLAW_IDS.approved,
      version_number: 2,
      status: 'APPROVED',
      effective_from: '01-01-2026',
      effective_to: null,
      parameters: {
        entrance_fee: { amount: '500', currency: 'KES' },
        exit_notice_days: 60,
        dormancy_months: 12,
        allowed_member_types: ['INDIVIDUAL', 'GROUP'],
        minimum_share_capital: { amount: '20000', currency: 'KES' },
        share_buildup_months: 12,
        dividend_basis: 'WEIGHTED_AVERAGE',
        payment_allocation_priority: ['FEE', 'SHARES', 'LOAN', 'DEPOSIT'],
        cheque_bounce_fee: { amount: '500', currency: 'KES' },
        minimum_monthly_deposit: { amount: '2000', currency: 'KES' },
        deposit_interest_basis: 'WEIGHTED_AVERAGE',
        loan_deposit_multiple: '3',
      },
      legal_limit_breaches: [],
      proposed_by: IDS.checker,
      proposed_at: '2026-07-02T09:00:00Z',
      decided_by: IDS.jane,
      decided_at: '2026-07-03T09:00:00Z',
      decision_reason: null,
      row_version: 1,
      people: [
        { id: IDS.checker, display_name: 'Second Checker' },
        { id: IDS.jane, display_name: 'Backend Jane Manager' },
      ],
    });

    const superseded = (await (await get(`${PATH}?status=SUPERSEDED`)).json()) as {
      items: { id: string }[];
    };
    expect(superseded.items.map((item) => item.id)).toEqual([BYLAW_IDS.superseded]);
    expect(await codeOf(await get(`${PATH}?status=DRAFT`))).toBe('invalid_parameter');
  });

  test('proposes a version in its canonical form, and keeps one pending', async ({ request }) => {
    const { propose } = await client(request, 'bylaws');
    const created = await propose('01-10-2026');
    expect(created.status()).toBe(201);
    expect(await created.json()).toMatchObject({
      version_number: 4,
      status: 'PENDING',
      parameters: {
        entrance_fee: { amount: '500', currency: 'KES' },
        allowed_member_types: ['INDIVIDUAL', 'GROUP'],
      },
      decided_by: null,
      row_version: 0,
    });
    const second = await propose('01-11-2026');
    expect(second.status()).toBe(409);
    expect(await codeOf(second)).toBe('member.bylaw_pending_exists');
  });

  test('takes the optional by-laws about shares, and refuses their wrong values', async ({
    request,
  }) => {
    const { propose } = await client(request, 'bylaws');
    const shares = {
      minimum_share_capital: { amount: '0', currency: 'KES' },
      share_buildup_months: 0,
      dividend_basis: 'YEAR_END_BALANCE',
      dividend_eligibility: 'HELD_DURING_YEAR',
      dividend_deducts_share_arrears: false,
      dividend_default_payout_route: 'REINVEST',
    };
    for (const wrong of [
      { minimum_share_capital: { amount: '1.001', currency: 'KES' } },
      { share_buildup_months: 121 },
      { dividend_basis: 'GUESS' },
      { dividend_eligibility: '' },
      { dividend_deducts_share_arrears: 'false' },
      { dividend_default_payout_route: 'BANK' },
    ]) {
      const refused = await propose('01-10-2026', { ...VALUES, ...shares, ...wrong });
      expect(await codeOf(refused), JSON.stringify(wrong)).toBe('member.bylaw_value_invalid');
    }
    const created = await propose('01-10-2026', { ...VALUES, ...shares });
    expect(await created.json()).toMatchObject({ parameters: shares });
  });

  test('takes the optional by-laws about payments, and refuses their wrong values', async ({
    request,
  }) => {
    const { propose } = await client(request, 'bylaws');
    const payments = {
      payment_allocation_priority: ['LOAN', 'FEE', 'SHARES', 'DEPOSIT'],
      excess_money_route: 'SAVINGS',
      cheque_bounce_fee: { amount: '0', currency: 'KES' },
    };
    for (const wrong of [
      { payment_allocation_priority: ['LOAN', 'FEE', 'SHARES'] },
      { payment_allocation_priority: ['LOAN', 'FEE', 'SHARES', 'LOAN'] },
      { excess_money_route: 'CASH' },
      { cheque_bounce_fee: { amount: '1.001', currency: 'KES' } },
    ]) {
      const refused = await propose('01-10-2026', { ...VALUES, ...payments, ...wrong });
      expect(await codeOf(refused), JSON.stringify(wrong)).toBe('member.bylaw_value_invalid');
    }
    const created = await propose('01-10-2026', { ...VALUES, ...payments });
    expect(await created.json()).toMatchObject({ parameters: payments });
  });

  test('takes the optional by-laws about deposits and savings, the notice whole or not at all', async ({
    request,
  }) => {
    const { propose } = await client(request, 'bylaws');
    const { withdrawal_notice_days: days, ...rest } = {
      minimum_monthly_deposit: { amount: '2000', currency: 'KES' },
      deposit_interest_basis: 'YEAR_END_BALANCE',
      deposit_interest_source: 'SURPLUS',
      deposit_interest_default_route: 'CASH',
      withdrawal_notice_above: { amount: '200000', currency: 'KES' },
      withdrawal_notice_days: 7,
    };
    const deposits = { ...rest, withdrawal_notice_days: days };
    for (const wrong of [
      { deposit_interest_source: 'GUESS' },
      { deposit_interest_default_route: 'REINVEST' },
      { withdrawal_notice_days: 91 },
    ]) {
      const refused = await propose('01-10-2026', { ...VALUES, ...deposits, ...wrong });
      expect(await codeOf(refused), JSON.stringify(wrong)).toBe('member.bylaw_value_invalid');
    }
    const half = await propose('01-10-2026', { ...VALUES, ...rest });
    expect(await codeOf(half)).toBe('member.bylaw_parameter_required');
    const created = await propose('01-10-2026', { ...VALUES, ...deposits });
    expect(await created.json()).toMatchObject({ parameters: deposits });
  });

  test('takes the optional by-laws about loans within their bounds', async ({ request }) => {
    const { propose } = await client(request, 'bylaws');
    const loans = {
      loan_deposit_multiple: '3',
      loan_minimum_net_pay_percent: '33.33',
      loan_minimum_membership_months: 6,
      loan_minimum_share_capital: { amount: '20000', currency: 'KES' },
    };
    for (const wrong of [
      { loan_deposit_multiple: 3 },
      { loan_deposit_multiple: '0' },
      { loan_minimum_net_pay_percent: '100.01' },
      { loan_minimum_membership_months: 0 },
    ]) {
      const refused = await propose('01-10-2026', { ...VALUES, ...loans, ...wrong });
      expect(await codeOf(refused), JSON.stringify(wrong)).toBe('member.bylaw_value_invalid');
    }
    const created = await propose('01-10-2026', { ...VALUES, ...loans });
    expect(await created.json()).toMatchObject({ parameters: loans });
  });

  test('refuses each inadmissible proposal by its code', async ({ request }) => {
    const { post, propose } = await client(request, 'bylaws');
    const { exit_notice_days: _left, ...missing } = VALUES;
    const cases: [string, string, Record<string, unknown>][] = [
      ['parameter_unknown', '01-10-2026', { ...VALUES, share_price: 1 }],
      ['parameter_required', '01-10-2026', missing],
      ['value_invalid', '01-10-2026', { ...VALUES, exit_notice_days: 366 }],
      ['value_invalid', '01-10-2026', { ...VALUES, dormancy_months: 0 }],
      ['value_invalid', '01-10-2026', { ...VALUES, allowed_member_types: ['GROUP', 'GROUP'] }],
      [
        'value_invalid',
        '01-10-2026',
        { ...VALUES, entrance_fee: { amount: '1.001', currency: 'KES' } },
      ],
      [
        'currency_not_functional',
        '01-10-2026',
        { ...VALUES, entrance_fee: { amount: '1', currency: 'USD' } },
      ],
      ['effective_from_past', '06-09-2026', VALUES],
      ['effective_from_too_far', '08-09-2027', VALUES],
    ];
    for (const [code, from, values] of cases) {
      const response = await propose(from, values);
      expect(response.status(), code).toBe(422);
      expect(await codeOf(response)).toBe(`member.bylaw_${code}`);
    }
    const repeated = await post(PATH, {
      effective_from: '01-10-2026',
      parameters: [...listed(VALUES), { parameter_key: 'dormancy_months', value: 6 }],
    });
    expect(await codeOf(repeated)).toBe('member.bylaw_parameter_duplicate');
  });

  test('a version the law overtook is flagged, and a looser one refused', async ({ request }) => {
    const { get, post } = await client(request, 'bylaws-beyond-law');
    expect(await (await get(`${PATH}/${BYLAW_IDS.approved}`)).json()).toMatchObject({
      legal_limit_breaches: [
        { parameter: 'exit_notice_days', stated: 60, legal_limit: 45, limit_kind: 'MAXIMUM' },
        { parameter: 'dormancy_months', stated: 12, legal_limit: 18, limit_kind: 'MINIMUM' },
      ],
    });
    // An ended or rejected version is not judged.
    for (const id of [BYLAW_IDS.superseded, BYLAW_IDS.rejected]) {
      expect(await (await get(`${PATH}/${id}`)).json()).toMatchObject({ legal_limit_breaches: [] });
    }
    const refused = await post(`${PATH}/${BYLAW_IDS.pending}/approve`, {});
    expect(refused.status()).toBe(422);
    expect(await codeOf(refused)).toBe('member.bylaw_beyond_legal_limit');

    const limited = await client(request, 'bylaws-law');
    const looser = await limited.propose('01-10-2026', { ...VALUES, exit_notice_days: 46 });
    expect(await codeOf(looser)).toBe('member.bylaw_beyond_legal_limit');
    expect((await limited.propose('01-10-2026')).status()).toBe(201);
  });

  test('an approval ends the version before it the day before', async ({ request }) => {
    const { get, post } = await client(request, 'bylaws-pending');
    const approved = await post(`${PATH}/${BYLAW_IDS.pending}/approve`, {});
    expect(approved.status()).toBe(200);
    expect(await approved.json()).toMatchObject({ status: 'APPROVED', decided_by: IDS.jane });
    expect(await (await get(`${PATH}/${BYLAW_IDS.approved}`)).json()).toMatchObject({
      status: 'SUPERSEDED',
      effective_to: '31-12-2026',
    });
    expect(await codeOf(await post(`${PATH}/${BYLAW_IDS.pending}/approve`, {}))).toBe(
      'member.bylaw_not_pending',
    );
  });

  test('the proposer decides nothing, and only the proposer withdraws', async ({ request }) => {
    const own = await client(request, 'bylaws-own-pending');
    for (const [verb, body] of [
      ['approve', {}],
      ['reject', { reason: 'No' }],
    ] as const) {
      const refused = await own.post(`${PATH}/${BYLAW_IDS.pending}/${verb}`, body);
      expect(refused.status()).toBe(403);
      expect(await codeOf(refused)).toBe('member.bylaw_self_decision');
    }
    const withdrawn = await own.post(`${PATH}/${BYLAW_IDS.pending}/withdraw`, {});
    expect(await withdrawn.json()).toMatchObject({ status: 'WITHDRAWN' });

    const other = await client(request, 'bylaws-pending');
    const refused = await other.post(`${PATH}/${BYLAW_IDS.pending}/withdraw`, {});
    expect(refused.status()).toBe(403);
    expect(await codeOf(refused)).toBe('member.bylaw_not_proposer');
  });

  test('a rejection needs a reason, and keeps it', async ({ request }) => {
    const { post } = await client(request, 'bylaws-pending');
    const path = `${PATH}/${BYLAW_IDS.pending}/reject`;
    expect(await codeOf(await post(path, { reason: ' ' }))).toBe('member.bylaw_reason_required');
    expect(await codeOf(await post(path, { reason: 'x'.repeat(501) }))).toBe(
      'member.bylaw_reason_too_long',
    );
    expect(await (await post(path, { reason: 'Not as adopted.' })).json()).toMatchObject({
      status: 'REJECTED',
      decision_reason: 'Not as adopted.',
    });
  });

  test('checks the view before the lookup, and answers 404 for an unknown id', async ({
    request,
  }) => {
    const denied = await client(request, 'bylaws-denied');
    expect((await denied.get(PATH)).status()).toBe(403);
    expect((await denied.get(`${PATH}/${BYLAW_IDS.approved}`)).status()).toBe(403);
    expect((await denied.propose('01-10-2026')).status()).toBe(403);

    const { get } = await client(request, 'bylaws');
    expect((await get(`${PATH}/${randomUUID()}`)).status()).toBe(404);
  });
});
