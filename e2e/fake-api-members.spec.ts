import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { IDS, MEMBER_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PATH = '/members';

interface Row {
  id: string;
  display_name: string;
  home_branch_id: string;
  status: string;
}
interface MemberPage {
  items: Row[];
  page: { total_items: number };
}

async function reader(request: APIRequestContext, scenario: ScenarioName) {
  const headers = await contextFor(request, scenario, null);
  const get = (query = '') => request.get(api(`${PATH}${query}`), { headers });
  return { get, list: async (query = '') => (await (await get(query)).json()) as MemberPage };
}

const codeOf = async (response: { json: () => Promise<unknown> }) =>
  ((await response.json()) as { code: string }).code;

test.describe('fake API members (platform #532, V76)', () => {
  test('lists one status by name, in the platform’s shape', async ({ request }) => {
    const { list } = await reader(request, 'members');
    const active = await list('?status=ACTIVE&size=100');
    expect(active.page.total_items).toBe(25);
    const names = active.items.map((item) => item.display_name.toLowerCase());
    expect(names).toEqual([...names].sort());

    const dormant = await list('?status=DORMANT');
    expect(dormant.items).toEqual([
      {
        id: MEMBER_IDS.dormant,
        member_number: 'GF-000026',
        member_type: 'INDIVIDUAL',
        status: 'DORMANT',
        home_branch_id: IDS.headOffice,
        display_name: 'Wanjiru Example',
        row_version: 3,
      },
    ]);
  });

  test('lists every status, drafts included, when none is named', async ({ request }) => {
    const { list } = await reader(request, 'members');
    expect((await list()).page.total_items).toBe(31);
    const drafts = await list('?status=DRAFT');
    expect(drafts.items.every((item) => 'member_number' in item)).toBe(true);
    expect(drafts.page.total_items).toBe(2);
  });

  test('refuses a status or a branch id it cannot read', async ({ request }) => {
    const { get } = await reader(request, 'members');
    for (const query of ['?status=NOPE', '?branch_id=nope']) {
      const response = await get(query);
      expect(response.status()).toBe(400);
      expect(await codeOf(response)).toBe('invalid_parameter');
    }
  });

  test('answers an empty page for an unknown branch, tenant-wide', async ({ request }) => {
    const { list } = await reader(request, 'members');
    expect((await list(`?branch_id=${randomUUID()}`)).page.total_items).toBe(0);
  });

  test('shows a branch-scoped reader its own branch, and refuses any other', async ({
    request,
  }) => {
    const { get, list } = await reader(request, 'members-branch-scoped');
    const own = await list('?status=ACTIVE&size=100');
    expect(own.page.total_items).toBe(15);
    expect(new Set(own.items.map((item) => item.home_branch_id))).toEqual(
      new Set([IDS.headOffice]),
    );
    for (const branchId of [IDS.westlands, randomUUID()]) {
      const refused = await get(`?branch_id=${branchId}`);
      expect(refused.status()).toBe(403);
      expect(await codeOf(refused)).toBe('forbidden');
    }
  });

  test('refuses a reader without member.view', async ({ request }) => {
    const { get } = await reader(request, 'members-denied');
    const response = await get();
    expect(response.status()).toBe(403);
    expect(await codeOf(response)).toBe('forbidden');
  });
});
