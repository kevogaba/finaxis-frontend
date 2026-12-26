import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { openingBatchSeedId } from './fake-api/routes/opening-balances.mts';
import { MEMBER_IDS, SHARE_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const BASE = `/share-openings/${openingBatchSeedId(1)}`;
const HEADER = 'member_number,product_code,amount,first_paid_on';

async function client(request: APIRequestContext, scenario: ScenarioName) {
  const headers = await contextFor(request, scenario, null);
  const read = async (response: { status: () => number; json: () => Promise<unknown> }) => ({
    status: response.status(),
    body: (await response.json()) as Record<string, unknown>,
  });
  const keyed = () => ({ ...headers, 'Idempotency-Key': randomUUID() });
  return {
    get: async (path: string) => read(await request.get(api(path), { headers })),
    put: async (lines: unknown[]) =>
      read(await request.put(api(`${BASE}/lines`), { headers: keyed(), data: { lines } })),
    load: async (rows: string[], checkOnly = false) =>
      read(
        await request.post(api(`${BASE}/import`), {
          headers: keyed(),
          data: { csv: [HEADER, ...rows].join('\n'), check_only: checkOnly },
        }),
      ),
  };
}

const line = (memberId: string, amount: string, more: object = {}) => ({
  member_id: memberId,
  share_product_id: SHARE_IDS.ordinary,
  amount,
  ...more,
});

test.describe('fake API share openings (platform #557, #563)', () => {
  test('lists lines by account number and totals them by branch', async ({ request }) => {
    const { get } = await client(request, 'opening-shares-as-preparer');
    const lines = (await get(`${BASE}/lines`)).body.items as Record<string, unknown>[];
    expect(lines.map((each) => each.account_number)).toEqual([
      'GF-000001-ORDINARY',
      'GF-000004-ORDINARY',
      'GF-000016-ORDINARY',
    ]);
    expect(lines[0]).toMatchObject({ amount: '20000.00', first_paid_on: '14-02-2019' });
    const totals = (await get(`${BASE}/totals`)).body.totals as Record<string, unknown>[];
    expect(totals.map(({ amount, accounts }) => [amount, accounts]).sort()).toEqual([
      ['15000.00', 1],
      ['25000.00', 2],
    ]);
    expect((await get(`/share-openings/${randomUUID()}/totals`)).status).toBe(404);
  });

  test('replaces who is named, takes out a zero, and names the line it refuses', async ({
    request,
  }) => {
    const { get, put } = await client(request, 'opening-shares-as-preparer');
    const changed = await put([line(MEMBER_IDS.recorded, '1'), line(MEMBER_IDS.daudi, '0')]);
    expect(changed.status).toBe(200);
    expect((await get(`${BASE}/lines`)).body.items).toHaveLength(2);
    const refused = async (lines: unknown[]) => {
      const { status, body } = await put(lines);
      return [status, body.code, (body.violations as { field: string }[])[0]?.field];
    };
    const good = line(MEMBER_IDS.esther, '5');
    expect(await refused([good, line(MEMBER_IDS.exiting, '5')])).toEqual([
      422,
      'shares.member_not_eligible',
      'lines[1]',
    ]);
    expect(await refused([good, good])).toEqual([422, 'shares.opening_line_repeated', 'lines[1]']);
    expect(await refused([{ ...good, first_paid_on: '01-09-2026' }])).toEqual([
      422,
      'shares.opening_first_payment_invalid',
      'lines[0]',
    ]);
  });

  test('loads all of a file or none of it, and a check loads nothing', async ({ request }) => {
    const { get, load } = await client(request, 'opening-shares-as-preparer');
    const bad = await load(['GF-000005,ORDINARY,1.001,', 'GF-000006,ORDINARY,1,', ',,,']);
    expect(bad.body).toMatchObject({
      loaded: false,
      row_count: 2,
      problems: [{ row: 2, code: 'amount_invalid' }],
      cap_checked: false,
      totals: [],
    });
    const checked = await load(['GF-000005,ORDINARY,20000,'], true);
    expect(checked.body).toMatchObject({ loaded: false, problem_count: 0, over_cap_rows: [2] });
    expect((await get(`${BASE}/lines`)).body.items).toHaveLength(3);
    expect((await load(['GF-000005,ORDINARY,20000,'])).body).toMatchObject({ loaded: true });
    expect((await get(`${BASE}/lines`)).body.items).toHaveLength(4);
  });

  test('refuses anyone but the maker of a draft', async ({ request }) => {
    const { load } = await client(request, 'opening-shares-as-approver');
    expect((await load(['GF-000005,ORDINARY,1,'])).status).toBe(403);
  });
});
