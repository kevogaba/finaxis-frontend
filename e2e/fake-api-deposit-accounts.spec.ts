import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  DEPOSIT_ACCOUNT_IDS,
  DEPOSIT_IDS,
  IDS,
  MEMBER_IDS,
  type ScenarioName,
} from './fake-api/scenarios.mts';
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

test.describe('fake API opening and changing accounts (platform #588)', () => {
  const keeper = async (request: APIRequestContext, scenario: ScenarioName) => {
    const headers = await contextFor(request, scenario, null);
    return async (method: 'post' | 'put', path: string, data: unknown, key = randomUUID()) => {
      const response = await request[method](api(`/deposits${path}`), {
        headers: { ...headers, 'Idempotency-Key': key },
        data,
      });
      return { status: response.status(), body: (await response.json()) as Body };
    };
  };

  test('opens once for a key, and one member deposit account of a product', async ({ request }) => {
    const send = await keeper(request, 'deposit-accounts-keeper');
    const body = {
      member_id: MEMBER_IDS.daudi,
      bosa_product_id: DEPOSIT_IDS.deposits,
      monthly_amount: '2500',
      interest_route: null,
    };
    const key = randomUUID();
    const first = await send('post', '/bosa-accounts', body, key);
    expect(first).toMatchObject({
      status: 201,
      body: { account_number: 'D-GF-000004-DEPOSITS', status: 'OPEN' },
    });
    expect((await send('post', '/bosa-accounts', body, key)).body.id).toBe(first.body.id);
    expect((await send('post', '/bosa-accounts', body)).body.code).toBe('deposits.account_exists');
  });

  test('refuses in the platform’s words', async ({ request }) => {
    const send = await keeper(request, 'deposit-accounts-keeper');
    const code = async (method: 'post' | 'put', path: string, data: unknown) =>
      (await send(method, path, data)).body.code;
    const savings = (member: string, product: string, details: unknown = null) =>
      code('post', '/savings-accounts', {
        member_id: member,
        savings_product_id: product,
        details,
      });
    const { ordinary, holiday, deposits } = DEPOSIT_IDS;
    expect(await savings(MEMBER_IDS.suspended, ordinary)).toBe('deposits.member_not_eligible');
    expect(await savings(MEMBER_IDS.daudi, deposits)).toBe('deposits.product_unknown');
    expect(await savings(MEMBER_IDS.daudi, holiday)).toBe('deposits.product_not_in_force');
    expect(await savings(MEMBER_IDS.daudi, DEPOSIT_ACCOUNT_IDS.childProduct)).toBe(
      'deposits.account_details_invalid',
    );
    const plan = (account: string, monthly_amount: string, effective_from: string) =>
      code('post', `/bosa-accounts/${account}/contribution-plans`, {
        monthly_amount,
        effective_from,
      });
    const { exited, deposits: account } = DEPOSIT_ACCOUNT_IDS;
    expect(await plan(exited, '2500', '01-10-2026')).toBe('deposits.account_closed');
    expect(await plan(account, '2500', '02-10-2026')).toBe('deposits.plan_start_invalid');
    expect(await plan(account, '1999', '01-10-2026')).toBe('deposits.plan_below_minimum');
    expect(await plan(account, '2500.005', '01-10-2026')).toBe('deposits.amount_invalid');
  });

  test('is refused to someone who only reads', async ({ request }) => {
    const send = await keeper(request, 'deposit-accounts');
    const path = `/bosa-accounts/${DEPOSIT_ACCOUNT_IDS.deposits}/interest-route`;
    expect((await send('put', path, { interest_route: 'CASH' })).status).toBe(403);
  });
});

const DAY = 'from=07-09-2026&to=07-09-2026';
