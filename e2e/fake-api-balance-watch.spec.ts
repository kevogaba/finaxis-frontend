import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { fiscalPeriodSeedId } from './fake-api/routes/fiscal-calendar.mts';
import { glAccountSeedId } from './fake-api/routes/gl-accounts.mts';
import { balanceWatchThresholdSeedId, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

// The fake's balance-watch routes and trial balance export against the platform's contract. Seeds,
// oldest first: suspense superseded, approved (5,000) and rejected, then two pending: a clearing one
// from the approver and a suspense one from the caller.

const PATH = '/accounting/balance-watch-thresholds';
const enter = (request: APIRequestContext, scenario: ScenarioName) =>
  contextFor(request, scenario, null);
const seed = balanceWatchThresholdSeedId;
const keyed = (headers: Record<string, string>) => ({
  ...headers,
  'Idempotency-Key': randomUUID(),
});
const outcome = async (response: APIResponse) => [
  response.status(),
  ((await response.json()) as { code?: string }).code,
];

test.describe('fake API balance watch', () => {
  test('lists newest first, filters by status and refuses a bad page', async ({ request }) => {
    const headers = await enter(request, 'balance-watch-as-reader');
    const read = (query: string) => request.get(api(`${PATH}${query}`), { headers });
    const body = (await (await read('')).json()) as { items: { status: string }[] };
    expect(body.items.map((row) => row.status)).toEqual([
      'PENDING',
      'PENDING',
      'REJECTED',
      'APPROVED',
      'SUPERSEDED',
    ]);
    expect(await (await read('?status=APPROVED')).json()).toMatchObject({
      items: [{ watch_kind: 'SUSPENSE', threshold_amount: '5000.000000' }],
    });
    expect(await outcome(await read('?status=OPEN'))).toEqual([400, 'invalid_parameter']);
    expect(await outcome(await read('?size=101'))).toEqual([
      422,
      'accounting.history_page_invalid',
    ]);
    expect(
      await outcome(
        await request.post(api(PATH), {
          headers,
          data: { watch_kind: 'CLEARING', threshold_amount: '1' },
        }),
      ),
    ).toEqual([403, 'forbidden']);
  });

  test('takes a second person, one pending per kind, and supersedes', async ({ request }) => {
    const headers = await enter(request, 'balance-watch-as-approver');
    const post = (suffix: string, data: unknown = {}) =>
      request.post(api(`${PATH}${suffix}`), { headers: keyed(headers), data });
    expect(
      await outcome(await post('', { watch_kind: 'SUSPENSE', threshold_amount: '1' })),
    ).toEqual([409, 'accounting.balance_watch_threshold_pending']);
    expect(
      await outcome(await post('', { watch_kind: 'SUSPENSE', threshold_amount: '-1' })),
    ).toEqual([400, 'validation_failed']);
    expect(await outcome(await post(`/${seed(5)}/approve`))).toEqual([
      403,
      'accounting.balance_watch_threshold_self_approval',
    ]);
    expect(await outcome(await post(`/${seed(4)}/withdraw`))).toEqual([
      403,
      'accounting.balance_watch_threshold_not_the_proposer',
    ]);
    expect(await outcome(await post(`/${seed(4)}/reject`, { reason: ' ' }))).toEqual([
      422,
      'accounting.balance_watch_threshold_reason_required',
    ]);
    expect(await outcome(await post(`/${seed(2)}/approve`))).toEqual([
      409,
      'accounting.balance_watch_threshold_not_pending',
    ]);
    expect(await outcome(await post(`/${randomUUID()}/approve`))).toEqual([
      404,
      'accounting.balance_watch_threshold_not_found',
    ]);
    expect(await (await post(`/${seed(4)}/approve`)).json()).toMatchObject({
      status: 'APPROVED',
      decision_reason: null,
    });
    expect((await post(`/${seed(5)}/withdraw`)).status()).toBe(200);
    // Zero is a valid threshold.
    const zero = await post('', { watch_kind: 'CLEARING', threshold_amount: '0' });
    expect(zero.status()).toBe(201);
    expect(await zero.json()).toMatchObject({ threshold_amount: '0.000000', status: 'PENDING' });
  });

  test('takes the tag only on a postable asset or liability', async ({ request }) => {
    const headers = await enter(request, 'balance-watch-as-approver');
    const patch = (position: number, data: unknown) =>
      request.patch(api(`/accounting/gl-accounts/${glAccountSeedId(position)}`), {
        headers: keyed(headers),
        data,
      });
    // 34 is an income account; 4 is the seeded watched asset, which null clears.
    expect(await outcome(await patch(34, { balance_watch: 'SUSPENSE' }))).toEqual([
      422,
      'accounting.gl_account_balance_watch_invalid',
    ]);
    const cleared = await patch(4, { balance_watch: null });
    expect(cleared.status()).toBe(200);
    expect(await cleared.json()).toMatchObject({ balance_watch: null });
  });
});

test.describe('fake API trial balance export', () => {
  const EXPORT = '/accounting/reports/trial-balance/export?from=01-01-2026&to=07-09-2026';

  test('serves the CSV, five a minute', async ({ request }) => {
    const headers = await enter(request, 'accounting-as-report-exporter');
    const read = () => request.get(api(EXPORT), { headers });
    const first = await read();
    expect(first.status()).toBe(200);
    expect(first.headers()['content-type']).toBe('text/csv;charset=UTF-8');
    expect(first.headers()['content-disposition']).toContain(
      'trial-balance-01-01-2026-07-09-2026.csv',
    );
    expect((await first.text()).split('\r\n')[0]).toMatch(/^account_id,account_code,/);
    for (let count = 0; count < 4; count += 1) expect((await read()).status()).toBe(200);
    expect((await read()).status()).toBe(429);
  });

  test('leaves the closing journals out when it is asked to', async ({ request }) => {
    const headers = await enter(request, 'accounting-year-end-as-exporter');
    const december = `/accounting/fiscal-periods/${fiscalPeriodSeedId(2026, 12)}`;
    const closed = await request.post(api(`${december}/close`), {
      headers: keyed(headers),
      data: { reason: 'Year end' },
    });
    expect(closed.status()).toBe(200);
    const rows = async (query: string) => {
      const path = `/accounting/reports/trial-balance/export?from=01-01-2026&to=31-12-2026${query}`;
      const response = await request.get(api(path), { headers });
      expect(response.status()).toBe(200);
      return response.text();
    };
    expect(await rows('&exclude_closing_journals=true')).not.toBe(await rows(''));
  });
});
