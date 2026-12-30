import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { openingBatchSeedId } from './fake-api/routes/opening-balances.mts';
import { DEPOSIT_IDS, MEMBER_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const BASES = {
  bosa: `/deposits/bosa-openings/${openingBatchSeedId(1)}`,
  savings: `/deposits/savings-openings/${openingBatchSeedId(1)}`,
} as const;
type Family = keyof typeof BASES;
const SAVINGS_HEADER =
  'member_number,product_code,old_account_number,amount,last_activity_on,accrued_interest,rate_percent,placed_on,matures_on,instruction';

async function client(
  request: APIRequestContext,
  scenario: ScenarioName = 'opening-deposits-as-preparer',
) {
  const headers = await contextFor(request, scenario, null);
  const read = async (response: { status: () => number; json: () => Promise<unknown> }) => ({
    status: response.status(),
    body: (await response.json()) as Record<string, unknown>,
  });
  const keyed = () => ({ ...headers, 'Idempotency-Key': randomUUID() });
  return {
    get: async (path: string) => read(await request.get(api(path), { headers })),
    put: async (family: Family, lines: unknown[]) =>
      read(await request.put(api(`${BASES[family]}/lines`), { headers: keyed(), data: { lines } })),
    load: async (family: Family, csv: string, checkOnly = false) =>
      read(
        await request.post(api(`${BASES[family]}/import`), {
          headers: keyed(),
          data: { csv, check_only: checkOnly },
        }),
      ),
  };
}

const TERM = {
  rate_percent: '9.5',
  placed_on: '01-05-2026',
  matures_on: '01-11-2026',
  instruction: 'ROLL_ALL',
};

test.describe('fake API deposit openings (platform #591, #601)', () => {
  test('lists and totals each family by itself', async ({ request }) => {
    const { get } = await client(request);
    const bosa = (await get(`${BASES.bosa}/lines`)).body.items as Record<string, unknown>[];
    expect(bosa).toHaveLength(2);
    expect(bosa[0]).toMatchObject({
      product_code: 'DEPOSITS',
      amount: '40000.00',
      monthly_amount: '2000.00',
      account_number: null,
    });
    const savings = (await get(`${BASES.savings}/lines`)).body.items as Record<string, unknown>[];
    expect(savings.map((line) => line.old_account_number)).toEqual([
      'SAV/0042',
      'FD 7',
      'SAV/0100',
    ]);
    const totals = (await get(`${BASES.savings}/totals`)).body.totals as Record<string, unknown>[];
    expect(
      totals.map((total) => [total.amount, total.accounts, total.accrued_interest]).sort(),
    ).toEqual([
      ['112500.00', 2, '1250.00'],
      ['3000.00', 1, '0.00'],
    ]);
  });

  test('refuses a line by its place, with the code of its first fault', async ({ request }) => {
    const { put } = await client(request);
    const line = (more: object) => ({
      member_id: MEMBER_IDS.esther,
      savings_product_id: DEPOSIT_IDS.ordinary,
      old_account_number: 'S 1',
      amount: '10',
      ...more,
    });
    const refused = async (...lines: object[]) => {
      const { status, body } = await put('savings', lines);
      return [status, body.code, (body.violations as { field: string }[])[0]?.field];
    };
    expect(await refused(line({ savings_product_id: DEPOSIT_IDS.deposits }))).toEqual([
      422,
      'deposits.product_unknown',
      'lines[0]',
    ]);
    expect(await refused(line({}), line({}))).toEqual([
      422,
      'deposits.opening_line_repeated',
      'lines[1]',
    ]);
    expect(await refused(line({ savings_product_id: DEPOSIT_IDS.fixed }))).toEqual([
      422,
      'deposits.opening_term_invalid',
      'lines[0]',
    ]);
    expect(await refused(line({ last_activity_on: '01-09-2026' }))).toEqual([
      422,
      'deposits.opening_last_use_invalid',
      'lines[0]',
    ]);
    expect(await refused(line({ member_id: MEMBER_IDS.exiting }))).toEqual([
      422,
      'deposits.member_not_eligible',
      'lines[0]',
    ]);
    expect(
      (await put('savings', [line({ savings_product_id: DEPOSIT_IDS.fixed, term: TERM })])).status,
    ).toBe(200);
  });

  test('replaces the account named and takes one out at zero', async ({ request }) => {
    const { get, put } = await client(request);
    const line = (amount: string) => ({
      member_id: MEMBER_IDS.recorded,
      bosa_product_id: DEPOSIT_IDS.deposits,
      amount,
    });
    const items = async () =>
      (await get(`${BASES.bosa}/lines`)).body.items as Record<string, unknown>[];
    await put('bosa', [line('5')]);
    expect((await items())[0]).toMatchObject({ amount: '5.00', monthly_amount: null });
    await put('bosa', [line('0')]);
    expect(await items()).toHaveLength(1);
  });

  test('reports a file by row, and loads all of it or nothing', async ({ request }) => {
    const { get, load } = await client(request);
    const bad = await load(
      'savings',
      `${SAVINGS_HEADER}\nGF-000005,FIXED,FD 9,5,,,,01-05-2026,,\nGF-9,ORDINARY,S 1,5,,,,,,\nGF-000005,ORDINARY,S 1,5,,,,,,`,
    );
    expect(bad.body).toMatchObject({
      loaded: false,
      row_count: 3,
      problem_count: 2,
      problems: [
        { row: 2, code: 'value_missing' },
        { row: 3, code: 'member_unknown' },
      ],
      file_totals: [],
    });
    const good = `${SAVINGS_HEADER}\nGF-000005,FIXED,FD 9,5000,,40,9.5,01-05-2026,01-11-2026,ROLL_ALL`;
    const checked = await load('savings', good, true);
    expect(checked.body).toMatchObject({
      loaded: false,
      problem_count: 0,
      file_totals: [{ amount: '5000.00', accounts: 1, accrued_interest: '40.00' }],
      totals: [],
    });
    expect((await get(`${BASES.savings}/lines`)).body.items).toHaveLength(3);
    expect((await load('savings', good)).body.loaded).toBe(true);
    expect((await get(`${BASES.savings}/lines`)).body.items).toHaveLength(4);
  });
});
