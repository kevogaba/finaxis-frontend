import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { openingBatchSeedId } from './fake-api/routes/opening-balances.mts';
import { LOAN_IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const BASE = `/loan-openings/${openingBatchSeedId(1)}`;
const HEADER =
  'member_number,product_code,old_loan_number,paid_out_on,original_principal,principal,accrued_interest,fees,penalties,principal_overdue,interest_overdue,overdue_since,annual_rate,instalments_left,next_due_on,times_restructured,pledged_amount';
const GOOD = 'GF-000005,NORMAL,LN 9,05-02-2026,5000,3000,40,,,,,,12,6,05-09-2026,,';

async function client(request: APIRequestContext) {
  const headers = await contextFor(request, 'opening-loans-as-preparer', null);
  const read = async (response: { status: () => number; json: () => Promise<unknown> }) => ({
    status: response.status(),
    body: (await response.json()) as Record<string, unknown>,
  });
  const keyed = () => ({ ...headers, 'Idempotency-Key': randomUUID() });
  const get = async (path: string) => read(await request.get(api(`${BASE}/${path}`), { headers }));
  return {
    get,
    items: async () => (await get('lines')).body.items as Record<string, unknown>[],
    put: async (...lines: unknown[]) =>
      read(await request.put(api(`${BASE}/lines`), { headers: keyed(), data: { lines } })),
    load: async (csv: string, checkOnly = false) =>
      read(
        await request.post(api(`${BASE}/import`), {
          headers: keyed(),
          data: { csv, check_only: checkOnly },
        }),
      ),
  };
}

const line = (more: object = {}) => ({
  member_id: MEMBER_IDS.esther,
  loan_product_id: LOAN_IDS.normal,
  old_loan_number: 'LN 9',
  paid_out_on: '05-02-2026',
  original_principal: '5000',
  principal: '3000',
  annual_rate: '12',
  instalments_left: 6,
  next_due_on: '05-09-2026',
  ...more,
});

test.describe('fake API loan openings (platform #618)', () => {
  test('lists the loans by their old number and adds them up by branch', async ({ request }) => {
    const { get, items } = await client(request);
    const lines = await items();
    expect(lines.map((one) => one.old_loan_number)).toEqual(['EM 7', 'LN/0042', 'LN/0051']);
    expect(lines[2]).toMatchObject({
      product_code: 'NORMAL',
      principal: '75000.00',
      overdue_since: '05-07-2026',
      loan_id: null,
    });
    const totals = (await get('totals')).body.totals as Record<string, unknown>[];
    expect(
      totals
        .map((one) => [one.principal, one.loans, one.accrued_interest, one.fees_and_penalties])
        .sort(),
    ).toEqual([
      ['155000.00', 2, '3600.00', '500.00'],
      ['40000.00', 1, '0.00', '0.00'],
    ]);
  });

  test('refuses a line by its place, with the code of its first fault', async ({ request }) => {
    const { put } = await client(request);
    const cases: [object[], string, string][] = [
      [[line({ loan_product_id: LOAN_IDS.policy })], 'product_unknown', 'lines[0]'],
      [[line(), line()], 'number_repeated', 'lines[1]'],
      [[line({ principal: '5001' })], 'amount_invalid', 'lines[0]'],
      [[line({ principal_overdue: '10' })], 'date_invalid', 'lines[0]'],
      [[line({ instalments_left: 0 })], 'instalments_invalid', 'lines[0]'],
      [[line({ annual_rate: '201' })], 'loan_terms_invalid', 'lines[0]'],
      [[line({ member_id: MEMBER_IDS.exiting })], 'member_not_eligible', 'lines[0]'],
      [[line({ loan_product_id: LOAN_IDS.school })], 'terms_missing', 'lines[0]'],
    ];
    for (const [lines, code, field] of cases) {
      const { status, body } = await put(...lines);
      expect(status, code).toBe(422);
      expect(body, code).toMatchObject({
        code: `lending.opening_${code}`,
        violations: [{ field }],
      });
    }
    expect((await put(line())).status).toBe(200);
  });

  test('replaces the loan named and takes one out when nothing is owed', async ({ request }) => {
    const { items, put } = await client(request);
    await put(line({ old_loan_number: 'EM 7' }));
    expect((await items())[0]).toMatchObject({ principal: '3000.00', product_code: 'NORMAL' });
    await put(line({ old_loan_number: 'EM 7', principal: '0' }));
    expect(await items()).toHaveLength(2);
  });

  test('reports a file by row, and loads all of it or nothing', async ({ request }) => {
    const { items, load } = await client(request);
    const bad = await load(
      [HEADER, GOOD.replace(',6,', ',x,'), GOOD.replace('GF-000005', 'GF-9'), GOOD, GOOD].join(
        '\n',
      ),
    );
    expect(bad.body).toMatchObject({
      loaded: false,
      row_count: 4,
      problem_count: 3,
      problems: [
        { row: 2, code: 'count_invalid' },
        { row: 3, code: 'member_unknown' },
        { row: 5, code: 'lending.opening_number_repeated' },
      ],
      file_totals: [],
    });
    const checked = await load(`${HEADER}\n${GOOD}`, true);
    expect(checked.body).toMatchObject({
      loaded: false,
      problem_count: 0,
      file_totals: [{ principal: '3000.00', loans: 1, accrued_interest: '40.00' }],
      totals: [],
    });
    expect(await items()).toHaveLength(3);
    expect((await load(`${HEADER}\n${GOOD}`)).body.loaded).toBe(true);
    expect(await items()).toHaveLength(4);
  });
});
