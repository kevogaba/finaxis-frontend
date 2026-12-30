import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { IDS, MEMBER_IDS, SHARE_ACCOUNT_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

type Body = Record<string, unknown> & { items: Record<string, unknown>[] };

async function reader(request: APIRequestContext, scenario: ScenarioName) {
  const headers = await contextFor(request, scenario, null);
  return async (path: string) => {
    const response = await request.get(api(`/share-accounts${path}`), { headers });
    return { status: response.status(), body: (await response.json()) as Body };
  };
}

test.describe('fake API share accounts (platform #554, #439)', () => {
  test('lists by account number, with what was paid and the whole shares', async ({ request }) => {
    const get = await reader(request, 'share-accounts');
    const all = (await get('')).body.items;
    expect(
      all.map(({ account_number: number, paid_amount: paid, full_shares: shares }) => [
        number,
        paid,
        shares,
      ]),
    ).toEqual([
      ['GF-000001-ORDINARY', '24000.00', 240],
      ['GF-000001-SAVERS', '1250.00', 2],
      ['GF-000004-ORDINARY', '20000.00', 200],
      ['GF-000016-ORDINARY', '15000.00', 150],
      ['GF-000029-ORDINARY', '0.00', 0],
    ]);
    expect((await get(`?member_id=${MEMBER_IDS.recorded}`)).body.items).toHaveLength(2);
    expect((await get('?status=CLOSED')).body.items).toHaveLength(1);
    expect((await get('?status=LOST')).status).toBe(400);
    expect((await get(`/${randomUUID()}`)).status).toBe(404);
  });

  test('gives a reader of one branch its accounts, and refuses the rest', async ({ request }) => {
    const get = await reader(request, 'share-accounts-branch-scoped');
    expect((await get('')).body.items).toHaveLength(4);
    expect((await get(`?branch_id=${IDS.westlands}`)).status).toBe(403);
    expect((await get(`/${SHARE_ACCOUNT_IDS.westlands}`)).status).toBe(403);
    expect((await get(`/${randomUUID()}`)).status).toBe(403);
  });

  test('lists the newest movement first, with what reversed it', async ({ request }) => {
    const get = await reader(request, 'share-accounts');
    const { items } = (await get(`/${SHARE_ACCOUNT_IDS.recorded}/movements?size=2`)).body;
    expect(items).toMatchObject([
      { movement_type: 'REVERSAL', amount: '-5000.00' },
      { movement_type: 'CONTRIBUTION', source_reference: 'officer:RCT-000131' },
    ]);
    expect(items[1]?.reversed_by_movement_id).toBe(items[0]?.id);
  });

  test('walks a statement by its cursor, each page starting where the last ended', async ({
    request,
  }) => {
    const get = await reader(request, 'share-accounts');
    const window = `/${SHARE_ACCOUNT_IDS.recorded}/statement?from=01-02-2026&to=31-12-2026&size=25`;
    const first = (await get(window)).body;
    expect(first).toMatchObject({ opening_balance: '10000.00', closing_balance: '22500.00' });
    const cursor = encodeURIComponent(String(first.next_cursor));
    const second = (await get(`${window}&cursor=${cursor}`)).body;
    expect(second).toMatchObject({ opening_balance: '22500.00', closing_balance: '24000.00' });
    expect(second.items).toHaveLength(5);
    expect(second.next_cursor).toBeNull();

    // The cursor is sealed for its own dates.
    const other = window.replace('31-12-2026', '30-12-2026');
    const refused = await get(`${other}&cursor=${cursor}`);
    expect([refused.status, refused.body.code]).toEqual([
      422,
      'accounting.statement_cursor_invalid',
    ]);
    expect((await get(window.replace('01-02-2026', '01-02-2027'))).status).toBe(422);
  });
});
