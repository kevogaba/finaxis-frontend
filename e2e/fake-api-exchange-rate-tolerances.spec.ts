import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  ACCOUNTING_SCENARIO_IDS,
  RATE_TOLERANCE_IDS,
  type ScenarioName,
} from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

// The fake's tolerance routes, and the check on journals, against the platform's contract
// (completion contract section 6).

const TOLERANCES = '/accounting/exchange-rate-tolerances';
const NIL = '00000000-0000-4000-8000-000000000000';
const { approver } = ACCOUNTING_SCENARIO_IDS.members;

type Headers = Record<string, string>;
interface Tolerance {
  id: string;
  status: string;
  decided_by: string | null;
  retired_by: string | null;
}

const enter = (request: APIRequestContext, scenario: ScenarioName) =>
  contextFor(request, scenario, null);
const post = (request: APIRequestContext, headers: Headers, path: string, data?: unknown) =>
  request.post(api(`${TOLERANCES}${path}`), { headers, data });
async function outcome(response: { status(): number; json(): Promise<unknown> }) {
  const body = (await response.json()) as { code?: string };
  return [response.status(), body.code?.replace('accounting.', '')];
}
const T = (suffix: string) => `exchange_rate_tolerance_${suffix}`;

test.describe('fake API tolerances', () => {
  test('lists newest proposal first, filtered by status only', async ({ request }) => {
    const headers = await enter(request, 'rate-tolerances-as-proposer');
    const get = async (query: string) => request.get(api(`${TOLERANCES}${query}`), { headers });
    const all = (await (await get('')).json()) as {
      items: Record<string, unknown>[];
      page: { total_items: number; size: number };
    };
    expect(all.page).toMatchObject({ total_items: 6, size: 25 });
    expect(all.items[1]).toEqual({
      id: RATE_TOLERANCE_IDS.defaultPending,
      currency_code: null,
      band_bps: 25,
      max_rate_age_days: 3,
      status: 'PENDING',
      proposed_by: ACCOUNTING_SCENARIO_IDS.members.accountant.user,
      proposed_at: '2026-09-07T05:04:00Z',
      decided_by: null,
      decided_at: null,
      decision_reason: null,
      retired_by: null,
      retired_at: null,
      retirement_reason: null,
      row_version: 0,
      people: [
        { id: ACCOUNTING_SCENARIO_IDS.members.accountant.user, display_name: 'Ama Accountant' },
      ],
    });
    const approved = (await (await get('?status=APPROVED')).json()) as { items: Tolerance[] };
    expect(approved.items.map((row) => row.id)).toEqual([
      RATE_TOLERANCE_IDS.eurApproved,
      RATE_TOLERANCE_IDS.defaultApproved,
    ]);
    expect(await outcome(await get('?status=SUPERSEDED'))).toEqual([400, 'invalid_parameter']);
    expect(await outcome(await get('?size=101'))).toEqual([422, 'history_page_invalid']);
    expect(await outcome(await get(`/${NIL}`))).toEqual([404, T('not_found')]);
  });

  test('proposes in the platform’s order of checks', async ({ request }) => {
    const headers = await enter(request, 'rate-tolerances-as-proposer');
    const propose = async (data: unknown) => outcome(await post(request, headers, '', data));
    expect(await propose({ band_bps: '50' })).toEqual([400, 'invalid_json']);
    expect(await propose({ band_bps: 50, extra: 1 })).toEqual([400, 'invalid_json']);
    expect(await propose({})).toEqual([400, 'validation_failed']);
    expect(await propose({ band_bps: 50, currency_code: 'usd' })).toEqual([
      400,
      'validation_failed',
    ]);
    expect(await propose({ band_bps: 10001, currency_code: 'XAU' })).toEqual([422, T('invalid')]);
    expect(await propose({ band_bps: 50, max_rate_age_days: 32 })).toEqual([422, T('invalid')]);
    expect(await propose({ band_bps: 50, currency_code: 'XAU' })).toEqual([
      422,
      'currency_invalid',
    ]);
    expect(await propose({ band_bps: 50, currency_code: 'KES' })).toEqual([
      422,
      'exchange_rate_currency_functional',
    ]);
    expect(await propose({ band_bps: 50 })).toEqual([409, T('pending')]);
    const keyed = { ...headers, 'Idempotency-Key': randomUUID() };
    const created = await post(request, keyed, '', { band_bps: 80, currency_code: 'GBP' });
    expect(created.status()).toBe(201);
    const body = (await created.json()) as Tolerance;
    expect(body).toMatchObject({ currency_code: 'GBP', max_rate_age_days: 0, status: 'PENDING' });
    expect(created.headers().location).toBe(`/api/v1${TOLERANCES}/${body.id}`);
    const replayed = await post(request, keyed, '', { band_bps: 80, currency_code: 'GBP' });
    expect(((await replayed.json()) as Tolerance).id).toBe(body.id);
  });

  test('whoever approved the one in force can neither replace nor retire it', async ({
    request,
  }) => {
    const headers = await enter(request, 'rate-tolerances-as-approver');
    expect(
      await outcome(await post(request, headers, `/${RATE_TOLERANCE_IDS.defaultPending}/approve`)),
    ).toEqual([403, T('retirer_is_approver')]);
    expect(
      await outcome(
        await post(request, headers, `/${RATE_TOLERANCE_IDS.defaultApproved}/retire`, {
          reason: 'x',
        }),
      ),
    ).toEqual([403, T('retirer_is_approver')]);
    expect(
      await outcome(
        await post(request, headers, `/${RATE_TOLERANCE_IDS.gbpRejected}/retire`, { reason: 'x' }),
      ),
    ).toEqual([409, T('not_approved')]);
    const eur = `/${RATE_TOLERANCE_IDS.eurApproved}/retire`;
    expect(await outcome(await post(request, headers, eur))).toEqual([422, T('reason_required')]);
    const retired = await post(request, headers, eur, { reason: 'No longer traded' });
    expect(await retired.json()).toMatchObject({
      status: 'RETIRED',
      retired_by: approver.user,
      retirement_reason: 'No longer traded',
    });
  });

  test('approving a replacement retires the one in force', async ({ request }) => {
    const headers = await enter(request, 'rate-tolerances-as-both');
    const approved = await post(request, headers, `/${RATE_TOLERANCE_IDS.defaultPending}/approve`);
    expect(await approved.json()).toMatchObject({ status: 'APPROVED' });
    const old = await request.get(api(`${TOLERANCES}/${RATE_TOLERANCE_IDS.defaultApproved}`), {
      headers,
    });
    expect(await old.json()).toMatchObject({ status: 'RETIRED', decided_by: approver.user });
    const own = `/${RATE_TOLERANCE_IDS.usdPending}`;
    expect(await outcome(await post(request, headers, `${own}/approve`))).toEqual([
      403,
      T('self_approval'),
    ]);
    expect(await outcome(await post(request, headers, `${own}/reject`, {}))).toEqual([
      422,
      T('reason_required'),
    ]);
    expect(await outcome(await post(request, headers, `${own}/withdraw`))).toEqual([
      200,
      undefined,
    ]);
    expect(await outcome(await post(request, headers, `${own}/withdraw`))).toEqual([
      409,
      T('not_pending'),
    ]);
  });
});

test.describe('fake API rate check on journals', () => {
  // The seeded draft "USD deposit received" declares 129.5 on 07-09-2026.
  const DEPOSIT = 'USD deposit received';
  const submitDeposit = async (request: APIRequestContext, scenario: ScenarioName) => {
    const headers = await enter(request, scenario);
    const list = (await (
      await request.get(api('/accounting/manual-journals?status=DRAFT&size=100'), { headers })
    ).json()) as { items: { id: string; title: string }[] };
    const id = list.items.find((journal) => journal.title === DEPOSIT)?.id ?? '';
    return outcome(
      await request.post(api(`/accounting/manual-journals/${id}/submit`), { headers, data: {} }),
    );
  };

  test('refuses a rate outside the band, and one with nothing to compare with', async ({
    request,
  }) => {
    expect(await submitDeposit(request, 'rate-check-outside')).toEqual([
      422,
      'exchange_rate_outside_tolerance',
    ]);
    expect(await submitDeposit(request, 'rate-check-missing')).toEqual([
      422,
      'exchange_rate_reference_missing',
    ]);
  });

  test('checks nothing without an approved default', async ({ request }) => {
    expect(await submitDeposit(request, 'accounting-as-accountant')).toEqual([200, undefined]);
  });
});
