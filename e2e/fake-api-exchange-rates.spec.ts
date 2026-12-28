import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  ACCOUNTING_SCENARIO_IDS,
  EXCHANGE_RATE_IDS,
  type ScenarioName,
} from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

// The fake's exchange-rate routes against the platform's contract (completion contract section 5).

const RATES = '/accounting/exchange-rates';
const NIL = '00000000-0000-4000-8000-000000000000';
const { accountant, approver } = ACCOUNTING_SCENARIO_IDS.members;

interface Rate {
  id: string;
  rate: string;
  status: string;
  decided_by: string | null;
  decision_reason: string | null;
}
type Headers = Record<string, string>;

const enter = (request: APIRequestContext, scenario: ScenarioName) =>
  contextFor(request, scenario, null);

async function outcome(response: { status(): number; json(): Promise<unknown> }) {
  const body = (await response.json()) as { code?: string };
  return [response.status(), body.code];
}
async function list(request: APIRequestContext, headers: Headers, query = '') {
  const response = await request.get(api(`${RATES}${query}`), { headers });
  expect(response.status()).toBe(200);
  return (await response.json()) as { items: Rate[]; page: { total_items: number } };
}
const post = (request: APIRequestContext, headers: Headers, path: string, data?: unknown) =>
  request.post(api(`${RATES}${path}`), { headers, data });

const row = (over: Record<string, unknown> = {}) => ({
  currency_code: 'GBP',
  rate_type: 'DAILY',
  rate_date: '07-09-2026',
  rate: '174.25',
  ...over,
});

test.describe('fake API exchange rates: reads', () => {
  test('lists newest proposal first in the platform shape, with every filter', async ({
    request,
  }) => {
    const headers = await enter(request, 'exchange-rates-as-reader');
    const all = await list(request, headers);
    expect(all.page).toEqual({
      number: 0,
      size: 25,
      total_items: 25,
      total_pages: 1,
      has_next: false,
      has_previous: false,
    });
    expect(all.items[0]?.id).toBe(EXCHANGE_RATE_IDS.eurPending);

    const one = await request.get(api(`${RATES}/${EXCHANGE_RATE_IDS.usdApproved}`), { headers });
    expect(await one.json()).toEqual({
      id: EXCHANGE_RATE_IDS.usdApproved,
      currency_code: 'USD',
      functional_currency_code: 'KES',
      rate_type: 'DAILY',
      rate_date: '04-09-2026',
      rate: '129.5000000000',
      source: 'MANUAL',
      status: 'APPROVED',
      proposed_by: accountant.user,
      proposed_at: '2026-09-07T06:02:00Z',
      decided_by: approver.user,
      decided_at: '2026-09-07T07:02:00Z',
      decision_reason: null,
      superseded_by_rate_id: null,
      revoked_by: null,
      revoked_at: null,
      revocation_reason: null,
      row_version: 1,
      people: [
        { id: accountant.user, display_name: 'Ama Accountant' },
        { id: approver.user, display_name: 'Ola Approver' },
      ],
    });

    const ids = async (query: string) =>
      (await list(request, headers, query)).items.map((rate) => rate.id);
    expect(await ids('?currency_code=USD&status=PENDING')).toEqual([
      EXCHANGE_RATE_IDS.usdCorrection,
      EXCHANGE_RATE_IDS.usdPending,
    ]);
    expect(await ids('?rate_type=CLOSING')).toEqual([EXCHANGE_RATE_IDS.usdClosing]);
    expect(await ids('?currency_code=USD&rate_type=DAILY&from=04-09-2026&to=04-09-2026')).toEqual([
      EXCHANGE_RATE_IDS.usdCorrection,
      EXCHANGE_RATE_IDS.usdApproved,
    ]);
  });

  test('refuses bad queries in the platform order', async ({ request }) => {
    const reader = await enter(request, 'exchange-rates-as-reader');
    const read = async (headers: Headers, path: string) =>
      outcome(await request.get(api(`${RATES}${path}`), { headers }));
    for (const query of [
      '?currency_code=usd',
      '?rate_type=WEEKLY',
      '?status=OPEN',
      '?from=2026-09-01',
      '?from=31-02-2026',
      '?page=x',
    ]) {
      expect(await read(reader, query), query).toEqual([400, 'invalid_parameter']);
    }
    for (const query of ['?size=101', '?size=0', '?page=-1']) {
      expect(await read(reader, query), query).toEqual([422, 'accounting.history_page_invalid']);
    }
    expect(await read(reader, '?from=02-09-2026&to=01-09-2026')).toEqual([
      422,
      'accounting.report_range_invalid',
    ]);
    expect(await read(reader, '/nope')).toEqual([400, 'invalid_parameter']);
    expect(await read(reader, `/${NIL}`)).toEqual([404, 'accounting.exchange_rate_not_found']);
    const outsider = await enter(request, 'accounting-as-accountant');
    expect(await read(outsider, '')).toEqual([403, 'forbidden']);
  });
});

test.describe('fake API exchange rates: proposing', () => {
  test('creates the whole batch in request order, and replays the same key', async ({
    request,
  }) => {
    const headers = {
      ...(await enter(request, 'exchange-rates-as-proposer')),
      'Idempotency-Key': randomUUID(),
    };
    const data = {
      rates: [row({ rate: '00174.250' }), row({ rate_type: 'CLOSING', rate: '0.0000000001' })],
    };
    const first = await post(request, headers, '', data);
    expect(first.status()).toBe(201);
    const body = (await first.json()) as { items: Rate[] };
    expect(body.items.map((rate) => [rate.rate, rate.status])).toEqual([
      ['174.2500000000', 'PENDING'],
      ['0.0000000001', 'PENDING'],
    ]);
    expect(await (await post(request, headers, '', data)).json()).toEqual(body);
    expect(await outcome(await post(request, headers, '', { rates: [row()] }))).toEqual([
      409,
      'idempotency_key_reused',
    ]);
  });

  test('refuses a batch whole, without naming the row', async ({ request }) => {
    const headers = await enter(request, 'exchange-rates-as-proposer');
    const before = (await list(request, headers)).page.total_items;
    const refuse = async (...rates: unknown[]) =>
      outcome(await post(request, headers, '', { rates }));
    expect(await refuse(row(), row({ currency_code: 'XAU' }))).toEqual([
      422,
      'accounting.currency_invalid',
    ]);
    expect(await refuse(row(), row({ currency_code: 'KES' }))).toEqual([
      422,
      'accounting.exchange_rate_currency_functional',
    ]);
    expect(await refuse(row(), row({ rate: '175' }))).toEqual([
      422,
      'accounting.exchange_rate_batch_invalid',
    ]);
    expect(await refuse(row(), row({ currency_code: 'USD' }))).toEqual([
      409,
      'accounting.exchange_rate_pending',
    ]);
    const named = await post(request, headers, '', {
      rates: [row(), row({ currency_code: 'XAU' })],
    });
    expect(await named.json()).toMatchObject({ violations: [{ field: 'rates[1]' }] });
    expect((await list(request, headers)).page.total_items).toBe(before);
  });

  test('tells an unreadable body from an invalid one', async ({ request }) => {
    const headers = await enter(request, 'exchange-rates-as-proposer');
    const refuse = async (data: unknown) => outcome(await post(request, headers, '', data));
    for (const rate of [
      { rate: 174.25 },
      { rate_type: 'WEEKLY' },
      { rate_date: '2026-09-07' },
      { note: 'x' },
    ]) {
      expect(await refuse({ rates: [row(rate)] })).toEqual([400, 'invalid_json']);
    }
    for (const rate of [{ rate: '0.00' }, { rate: '-1' }, { currency_code: 'usd' }]) {
      expect(await refuse({ rates: [row(rate)] })).toEqual([400, 'validation_failed']);
    }
    expect(await refuse({ rates: [] })).toEqual([400, 'validation_failed']);
    const response = await post(request, headers, '', { rates: [row({ rate: undefined })] });
    expect(((await response.json()) as { violations: unknown }).violations).toEqual([
      { field: 'rates[0].rate', code: 'NotNull', message: 'must not be null' },
    ]);
  });
});

test.describe('fake API exchange rates: deciding', () => {
  test('approving a correction supersedes the rate in force, which keeps its decision', async ({
    request,
  }) => {
    const headers = await enter(request, 'exchange-rates-as-approver');
    const approved = await post(request, headers, `/${EXCHANGE_RATE_IDS.usdCorrection}/approve`);
    expect(approved.status()).toBe(200);
    expect(await approved.json()).toMatchObject({
      status: 'APPROVED',
      decided_by: approver.user,
      row_version: 1,
    });
    const old = await request.get(api(`${RATES}/${EXCHANGE_RATE_IDS.usdApproved}`), { headers });
    expect(await old.json()).toMatchObject({
      status: 'SUPERSEDED',
      superseded_by_rate_id: EXCHANGE_RATE_IDS.usdCorrection,
      decided_by: approver.user,
      decided_at: '2026-09-07T07:02:00Z',
      row_version: 2,
    });
    expect(
      await outcome(await post(request, headers, `/${EXCHANGE_RATE_IDS.usdCorrection}/approve`)),
    ).toEqual([409, 'accounting.exchange_rate_not_pending']);
  });

  test('the proposer may only withdraw, and nobody else may', async ({ request }) => {
    const both = await enter(request, 'exchange-rates-as-both');
    const own = `/${EXCHANGE_RATE_IDS.eurPending}`;
    expect(await outcome(await post(request, both, `${own}/approve`))).toEqual([
      403,
      'accounting.exchange_rate_self_approval',
    ]);
    expect(await outcome(await post(request, both, `${own}/reject`, { reason: 'No' }))).toEqual([
      403,
      'accounting.exchange_rate_self_approval',
    ]);
    expect(
      await outcome(await post(request, both, `/${EXCHANGE_RATE_IDS.usdPending}/withdraw`)),
    ).toEqual([403, 'accounting.exchange_rate_not_the_proposer']);
    const withdrawn = await post(request, both, `${own}/withdraw`);
    expect(await withdrawn.json()).toMatchObject({ status: 'WITHDRAWN', decision_reason: null });
  });

  test('decides several at once in the order asked, or none, naming the one at fault', async ({
    request,
  }) => {
    const headers = await enter(request, 'exchange-rates-as-both');
    const { usdPending, usdCorrection, usdApproved, eurPending } = EXCHANGE_RATE_IDS;
    const refused = async (path: string, data: object) => {
      const body = (await (await post(request, headers, path, data)).json()) as {
        code: string;
        violations: { field: string }[] | null;
      };
      return [body.code.replace('accounting.', ''), body.violations?.[0]?.field];
    };
    expect(await refused('/approve', { rate_ids: [] })).toEqual(['validation_failed', 'rate_ids']);
    expect(await refused('/approve', { rate_ids: [usdPending, usdPending] })).toEqual([
      'exchange_rate_batch_invalid',
      'rate_ids[1]',
    ]);
    expect(await refused('/approve', { rate_ids: [usdPending, usdApproved] })).toEqual([
      'exchange_rate_not_pending',
      'rate_ids[1]',
    ]);
    expect(await refused('/reject', { rate_ids: [eurPending, usdPending], reason: 'x' })).toEqual([
      'exchange_rate_self_approval',
      'rate_ids[0]',
    ]);
    expect(await refused('/reject', { rate_ids: [usdPending] })).toEqual([
      'exchange_rate_reason_required',
      undefined,
    ]);
    const done = await post(request, headers, '/approve', {
      rate_ids: [usdPending, usdCorrection],
    });
    const { items } = (await done.json()) as { items: Rate[] };
    expect(items.map((rate) => [rate.id, rate.status])).toEqual([
      [usdPending, 'APPROVED'],
      [usdCorrection, 'APPROVED'],
    ]);
  });

  test('someone other than its approver revokes the rate in force, with a reason', async ({
    request,
  }) => {
    const { usdApproved, usdPending } = EXCHANGE_RATE_IDS;
    const approving = await enter(request, 'exchange-rates-as-approver');
    const revoke = (headers: Headers, id: string, reason?: string) =>
      post(request, headers, `/${id}/revoke`, { reason });
    expect(await outcome(await revoke(approving, usdApproved, 'x'))).toEqual([
      403,
      'accounting.exchange_rate_revoker_is_approver',
    ]);
    const both = await enter(request, 'exchange-rates-as-both');
    expect(await outcome(await revoke(both, usdApproved))).toEqual([
      422,
      'accounting.exchange_rate_reason_required',
    ]);
    expect(await outcome(await revoke(both, usdPending, 'x'))).toEqual([
      409,
      'accounting.exchange_rate_not_approved',
    ]);
    expect(await (await revoke(both, usdApproved, 'Wrong table')).json()).toMatchObject({
      status: 'REVOKED',
      decided_by: approver.user,
      revocation_reason: 'Wrong table',
    });
  });

  test('a rejection checks its reason before the rate', async ({ request }) => {
    const headers = await enter(request, 'exchange-rates-as-approver');
    const reject = async (id: string, reason?: string) =>
      outcome(await post(request, headers, `/${id}/reject`, { reason }));
    expect(await reject(NIL)).toEqual([422, 'accounting.exchange_rate_reason_required']);
    expect(await reject(NIL, 'x'.repeat(501))).toEqual([
      422,
      'accounting.exchange_rate_reason_too_long',
    ]);
    expect(await reject(NIL, 'x')).toEqual([404, 'accounting.exchange_rate_not_found']);
    expect(await reject(EXCHANGE_RATE_IDS.usdPending, 'Wrong day')).toEqual([200, undefined]);
    const proposer = await enter(request, 'exchange-rates-as-proposer');
    expect(await outcome(await post(request, proposer, `/${NIL}/reject`, { reason: 'x' }))).toEqual(
      [403, 'forbidden'],
    );
  });
});
