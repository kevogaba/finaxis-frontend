import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { glAccountIdForCode, glAccountSeedId } from './fake-api/routes/gl-accounts.mts';
import { reportingLineSeedId, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

// The fake's account classification against the platform's contract (completion contract, section 11).
// Lines 1 to 3 are cash flow, 4 equity, 5 and 6 a return form, 7 one no longer in force.

const enter = (request: APIRequestContext, scenario: ScenarioName) =>
  contextFor(request, scenario, null);
const LINES = `/accounting/gl-accounts/${glAccountSeedId(4)}/classifications`;
const wanted = (scheme: string, statementCode: string, position: number) => ({
  scheme,
  statement_code: statementCode,
  reporting_line_id: reportingLineSeedId(position),
});
const CASH = wanted('CASH_FLOW', 'CASH_FLOW', 1);
const outcome = async (response: APIResponse) => [
  response.status(),
  ((await response.json()) as { code?: string }).code,
];

test.describe('fake API account classification', () => {
  test('lists the lines, the requirements and the accounts that lack one', async ({ request }) => {
    const headers = await enter(request, 'classification-as-accountant');
    const read = async (path: string) =>
      (await (await request.get(api(path), { headers })).json()) as unknown;
    expect(await read(LINES)).toMatchObject({
      items: [
        { scheme: 'CASH_FLOW', line_code: 'CF_CASH', in_force: true },
        { scheme: 'RETURN_LINE', statement_code: 'MSP2_05', in_force: false },
      ],
    });
    expect(await read('/accounting/classifications/requirements')).toEqual({
      pack_bound: true,
      required_schemes: ['CASH_FLOW'],
    });
    expect(
      await read('/accounting/classifications/reporting-lines?scheme=RETURN_LINE'),
    ).toMatchObject({ items: [{ line_code: 'A_10' }, { line_code: 'A_20' }] });
    const incomplete = (await read('/accounting/classifications/incomplete?size=100')) as {
      items: { code: string; missing: string[] }[];
    };
    expect(incomplete.items.map((row) => row.code)).not.toContain('1000-1.2');
    expect(incomplete.items[0]).toMatchObject({ code: '1000-1.1', missing: ['CASH_FLOW'] });
    expect(
      await outcome(
        await request.get(api('/accounting/classifications/incomplete?scheme=OTHER'), { headers }),
      ),
    ).toEqual([400, 'invalid_parameter']);
  });

  test('replaces the set and refuses what the platform refuses', async ({ request }) => {
    const headers = await enter(request, 'classification-as-accountant');
    const put = (classifications: unknown, path = LINES) =>
      request.put(api(path), {
        headers: { ...headers, 'Idempotency-Key': randomUUID() },
        data: { classifications },
      });
    const stale = await request.put(api(LINES), {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: { classifications: [CASH], expected_reporting_line_ids: [] },
    });
    expect(await outcome(stale)).toEqual([409, 'accounting.gl_account_classifications_changed']);
    const saved = await put([CASH, wanted('RETURN_LINE', 'MSP2_05', 6)]);
    expect(saved.status()).toBe(200);
    expect(await saved.json()).toEqual([CASH, wanted('RETURN_LINE', 'MSP2_05', 6)]);

    expect(await outcome(await put([]))).toEqual([422, 'accounting.gl_account_unclassified']);
    expect(await outcome(await put([CASH, CASH]))).toEqual([
      422,
      'accounting.classification_invalid',
    ]);
    expect(await outcome(await put([wanted('RETURN_LINE', 'MSP2_05', 7)]))).toEqual([
      422,
      'accounting.classification_line_invalid',
    ]);
    expect(
      await outcome(await put([CASH, wanted('EQUITY_COMPONENT', 'EQUITY_COMPONENT', 4)])),
    ).toEqual([422, 'accounting.classification_not_applicable']);
    // 3000-1.1 is an equity account, which is never cash.
    expect(
      await outcome(
        await put(
          [CASH],
          `/accounting/gl-accounts/${glAccountIdForCode('3000-1.1')}/classifications`,
        ),
      ),
    ).toEqual([422, 'accounting.classification_not_applicable']);
    expect(await outcome(await put(Array.from({ length: 51 }, () => CASH)))).toEqual([
      400,
      'validation_failed',
    ]);
    // 4000-1.1 is awaiting approval.
    expect(
      await outcome(
        await put([], `/accounting/gl-accounts/${glAccountSeedId(33)}/classifications`),
      ),
    ).toEqual([409, 'accounting.gl_account_not_amendable']);
  });
});
