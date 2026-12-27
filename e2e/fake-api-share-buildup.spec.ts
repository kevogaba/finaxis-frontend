import { expect, test } from '@playwright/test';
import { IDS, MEMBER_IDS, SHARE_ACCOUNT_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

test.describe('fake API share build-up and nominees (platform #560, #561)', () => {
  test('pages the members behind by member id', async ({ request }) => {
    const headers = await contextFor(request, 'shares-behind', null);
    const read = async (query: string) =>
      (await (await request.get(api(`/share-buildup-arrears${query}`), { headers })).json()) as {
        items: { member_id: string; shortfall: string }[];
        next_cursor: string | null;
      };
    const first = await read('?size=2');
    expect(first.items.map(({ shortfall }) => shortfall)).toEqual(['3750.00', '20000.00']);
    expect(first.next_cursor).toBe(MEMBER_IDS.farida);
    const second = await read(`?size=2&cursor=${MEMBER_IDS.farida}`);
    expect(second.items.map(({ member_id }) => member_id)).toEqual([MEMBER_IDS.westlands]);
    expect(second.next_cursor).toBeNull();
    expect((await read(`?branch_id=${IDS.headOffice}`)).items).toHaveLength(2);
  });

  test('divides the shares of a member who died, and of nobody else', async ({ request }) => {
    const read = async (scenario: ScenarioName) => {
      const headers = await contextFor(request, scenario, null);
      const response = await request.get(
        api(`/share-accounts/${SHARE_ACCOUNT_IDS.daudi}/nominee-parts`),
        { headers },
      );
      return { status: response.status(), body: (await response.json()) as object };
    };
    expect(await read('share-nominees')).toMatchObject({
      status: 200,
      body: {
        total_amount: '20000.00',
        transferred_amount: '8000.00',
        remaining_amount: '12000.00',
        undivided_amount: '2000.00',
        nominees: [{ amount: '8000.00' }, { amount: '10000.00' }],
      },
    });
    expect(await read('share-accounts')).toMatchObject({
      status: 409,
      body: { code: 'shares.member_not_deceased' },
    });
  });
});
