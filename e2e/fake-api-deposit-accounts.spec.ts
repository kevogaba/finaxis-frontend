import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { DEPOSIT_ACCOUNT_IDS, IDS, MEMBER_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

type Body = Record<string, unknown> & { items: Record<string, unknown>[] };

async function reader(request: APIRequestContext, scenario: ScenarioName) {
  const headers = await contextFor(request, scenario, null);
  return async (path: string) => {
    const response = await request.get(api(`/deposits${path}`), { headers });
    return { status: response.status(), body: (await response.json()) as Body };
  };
}
const numbers = ({ body }: { body: Body }) => body.items.map((item) => item.account_number);

test.describe('fake API deposit accounts (platform #588, #594)', () => {
  test('lists each family by itself, by number', async ({ request }) => {
    const get = await reader(request, 'deposit-accounts');
    expect(numbers(await get('/bosa-accounts'))).toEqual([
      'D-GF-000001-DEPOSITS',
      'D-GF-000016-DEPOSITS',
      'D-GF-000029-DEPOSITS',
    ]);
    expect(numbers(await get('/savings-accounts'))).toHaveLength(6);
    // The family's own list never finds the other's account.
    expect((await get(`/savings-accounts/${DEPOSIT_ACCOUNT_IDS.deposits}`)).status).toBe(404);
    expect((await get('/bosa-accounts?status=DORMANT')).status).toBe(400);
    expect((await get(`/bosa-accounts/${randomUUID()}`)).status).toBe(404);
  });

  test("finds an account by its own number or its member's, matched whole", async ({ request }) => {
    const get = await reader(request, 'deposit-accounts');
    expect(numbers(await get('/savings-accounts?number=GF-000001'))).toEqual([
      'S-GF-000001-FIXED',
      'S-GF-000001-ORDINARY',
      'S-GF-000001-TARGET',
    ]);
    expect(numbers(await get('/savings-accounts?number=%20s-gf-000001-fixed'))).toEqual([
      'S-GF-000001-FIXED',
    ]);
    expect(numbers(await get('/savings-accounts?number=GF-0000'))).toEqual([]);
  });

  test('takes what is held off what is available', async ({ request }) => {
    const get = await reader(request, 'deposit-accounts');
    expect((await get(`/bosa-accounts/${DEPOSIT_ACCOUNT_IDS.deposits}`)).body).toMatchObject({
      balance: '66000.00',
      available_balance: '36000.00',
    });
    expect((await get(`/savings-accounts/${DEPOSIT_ACCOUNT_IDS.child}`)).body).toMatchObject({
      account: { product_type: 'CHILDREN' },
      child: { name: 'Amani Sample', born_on: '12-04-2019' },
    });
  });

  test('gives a reader of one branch its accounts, and refuses the rest', async ({ request }) => {
    const get = await reader(request, 'deposit-accounts-branch-scoped');
    expect(numbers(await get('/bosa-accounts'))).toHaveLength(2);
    expect((await get(`/bosa-accounts?branch_id=${IDS.westlands}`)).status).toBe(403);
    expect((await get(`/bosa-accounts/${DEPOSIT_ACCOUNT_IDS.westlands}`)).status).toBe(403);
    expect((await get(`/member-statements/${MEMBER_IDS.westlands}?${DAY}`)).status).toBe(403);
  });

  test('states an account page by page, and refuses the cursor of other dates', async ({
    request,
  }) => {
    const get = await reader(request, 'deposit-accounts');
    const window = `/savings-accounts/${DEPOSIT_ACCOUNT_IDS.savings}/statement?from=01-02-2026&to=31-12-2026&size=25`;
    const first = (await get(window)).body;
    expect(first).toMatchObject({
      opening_balance: '10000.00',
      closing_balance: '22500.00',
      accrued_interest: '84.20',
    });
    const cursor = encodeURIComponent(String(first.next_cursor));
    const second = (await get(`${window}&cursor=${cursor}`)).body;
    expect(second).toMatchObject({ closing_balance: '24000.00', next_cursor: null });
    const refused = await get(`${window.replace('31-12', '30-12')}&cursor=${cursor}`);
    expect(refused.body.code).toBe('accounting.statement_cursor_invalid');
  });

  test('states all that a member holds, a family the reader may not see left null', async ({
    request,
  }) => {
    const path = `/member-statements/${MEMBER_IDS.recorded}?${DAY}`;
    const all = (await (await reader(request, 'deposit-accounts'))(path)).body;
    expect(all).toMatchObject({
      bosa: { items: [{ closing_balance: '66000.00', held_amount: '30000.00' }] },
      savings: { page: { total_items: 3 } },
    });
    const savings = (await (await reader(request, 'deposit-accounts-savings-only'))(path)).body;
    expect(savings).toMatchObject({ bosa: null, savings: { page: { total_items: 3 } } });
  });
});

const DAY = 'from=07-09-2026&to=07-09-2026';
