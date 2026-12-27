import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { fiscalPeriodSeedId } from './fake-api/routes/fiscal-calendar.mts';
import type { ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

// The fake's FX revaluation routes against the platform's contract. The seed holds one foreign
// balance at 31-08-2026: USD 1,000 at Head Office, carried at KES 129,500; its closing rate is 129.1.

const PATH = '/accounting/fx-revaluations';
const AUGUST = fiscalPeriodSeedId(2026, 8);
type Headers = Record<string, string>;
const enter = (request: APIRequestContext, scenario: ScenarioName) =>
  contextFor(request, scenario, null);
const preview = async (request: APIRequestContext, headers: Headers) => {
  const response = await request.get(api(`${PATH}/preview?fiscal_period_id=${AUGUST}`), {
    headers,
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as Record<string, unknown> & { lines: Record<string, unknown>[] };
};
const run = (request: APIRequestContext, headers: Headers, data: unknown) =>
  request.post(api(PATH), { headers, data });
async function outcome(response: { status(): number; json(): Promise<unknown> }) {
  return [response.status(), ((await response.json()) as { code?: string }).code];
}

test.describe('fake API FX revaluation', () => {
  test('previews, runs, replays and then finds nothing left to adjust', async ({ request }) => {
    const headers = await enter(request, 'fx-revaluation-as-runner');
    const before = await preview(request, headers);
    expect(before).toMatchObject({
      revaluation_date: '31-08-2026',
      functional_currency_code: 'KES',
      applicable: true,
      missing_rate_currencies: [],
      lines_considered: 1,
      lines_adjusted: 1,
    });
    expect(before.lines[0]).toMatchObject({
      account_code: '1000-3.2',
      currency_code: 'USD',
      foreign_balance: '1000.000000',
      functional_balance: '129500.000000',
      closing_rate: '129.1000000000',
      target_functional: '129100.00',
      adjustment_functional: '-400.000000',
      journal_entry_id: null,
    });

    const keyed = { ...headers, 'Idempotency-Key': randomUUID() };
    const posted = await run(request, keyed, { fiscal_period_id: AUGUST });
    expect(posted.status()).toBe(201);
    expect(posted.headers().location).toBeUndefined();
    const detail = (await posted.json()) as {
      run: { id: string };
      lines: { journal_entry_id: string }[];
    };
    expect(detail).toMatchObject({
      run: { run_number: 1, lines_considered: 1, lines_adjusted: 1, journals_posted: 1 },
      lines: [{ account_code: '1000-3.2', target_functional: '129100.000000' }],
      page: 0,
      page_size: 1,
      total_lines: 1,
    });
    const replay = await run(request, keyed, { fiscal_period_id: AUGUST });
    expect(((await replay.json()) as typeof detail).run.id).toBe(detail.run.id);

    const journal = await request.get(
      api(`/accounting/journals/${detail.lines[0]?.journal_entry_id ?? ''}`),
      { headers },
    );
    expect(await journal.json()).toMatchObject({
      entry_type: 'REVALUATION',
      posting_date: '31-08-2026',
      total_functional_amount: '400.000000',
      lines: [
        { side: 'CREDIT', amount: '0.000000', currency_code: 'USD' },
        { side: 'DEBIT', amount: '400.000000', currency_code: 'KES' },
      ],
    });

    expect(await preview(request, headers)).toMatchObject({ applicable: true, lines_adjusted: 0 });
    const again = await run(request, headers, { fiscal_period_id: AUGUST });
    expect(await again.json()).toMatchObject({ run: { run_number: 2, journals_posted: 0 } });
    const list = await request.get(api(`${PATH}?fiscal_period_id=${AUGUST}`), { headers });
    expect(await list.json()).toMatchObject({
      items: [{ run_number: 2 }, { run_number: 1 }],
      page: { total_items: 2 },
    });
  });

  test('refuses in the platform order, and records nothing', async ({ request }) => {
    const headers = await enter(request, 'fx-revaluation-as-runner');
    const of = (month: number) => ({ fiscal_period_id: fiscalPeriodSeedId(2026, month) });
    expect(await outcome(await run(request, headers, {}))).toEqual([400, 'validation_failed']);
    expect(await outcome(await run(request, headers, { fiscal_period_id: randomUUID() }))).toEqual([
      404,
      'accounting.fiscal_period_not_found',
    ]);
    expect(await outcome(await run(request, headers, of(1)))).toEqual([
      409,
      'accounting.fiscal_period_locked',
    ]);
    expect(await outcome(await run(request, headers, of(7)))).toEqual([
      409,
      'accounting.fiscal_period_closed',
    ]);
    expect(await outcome(await run(request, headers, of(9)))).toEqual([
      409,
      'accounting.fx_revaluation_period_not_ended',
    ]);
    expect(await outcome(await run(request, headers, of(10)))).toEqual([
      409,
      'accounting.fiscal_period_not_yet_open',
    ]);
    const list = await request.get(api(PATH), { headers });
    expect(await list.json()).toMatchObject({ items: [], page: { total_items: 0 } });
    expect(await outcome(await request.get(api(`${PATH}/${randomUUID()}`), { headers }))).toEqual([
      404,
      'accounting.fx_revaluation_run_not_found',
    ]);
  });

  test('refuses without a rate, an account or the permission', async ({ request }) => {
    const missing = await enter(request, 'fx-revaluation-missing-rate');
    const noRate = await preview(request, missing);
    expect(noRate).toMatchObject({ missing_rate_currencies: ['USD'], lines_adjusted: 0 });
    expect(noRate.lines[0]).toMatchObject({ closing_rate: null, adjustment_functional: null });
    expect(await outcome(await run(request, missing, { fiscal_period_id: AUGUST }))).toEqual([
      409,
      'accounting.fx_revaluation_closing_rate_missing',
    ]);
    const noAccount = await enter(request, 'fx-revaluation-no-account');
    expect(await outcome(await run(request, noAccount, { fiscal_period_id: AUGUST }))).toEqual([
      422,
      'accounting.fx_revaluation_account_missing',
    ]);
    const reader = await enter(request, 'fx-revaluation-as-reader');
    expect(await outcome(await run(request, reader, { fiscal_period_id: AUGUST }))).toEqual([
      403,
      'forbidden',
    ]);
  });
});
