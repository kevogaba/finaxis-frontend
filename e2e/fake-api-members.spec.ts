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

  test('reads one member in full, in the platform’s shape', async ({ request }) => {
    const { get } = await reader(request, 'members');
    const response = await get(`/${MEMBER_IDS.recorded}`);
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({
      id: MEMBER_IDS.recorded,
      member_number: 'GF-000001',
      member_type: 'INDIVIDUAL',
      status: 'ACTIVE',
      home_branch_id: IDS.headOffice,
      display_name: 'Achieng Sample',
      preferred_language: 'sw',
      person: {
        first_name: 'Achieng',
        middle_name: null,
        last_name: 'Sample',
        date_of_birth: '14-02-1988',
        place_of_birth: 'Kisumu',
        occupation: 'Teacher',
        gender: 'FEMALE',
        marital_status: 'MARRIED',
        nationality: 'KE',
      },
      addresses: [
        {
          address_type: 'PHYSICAL',
          line1: '12 Example Road',
          line2: null,
          locality: 'Kisumu',
          region: 'Nyanza',
          postal_code: null,
          country_code: 'KE',
        },
        {
          address_type: 'POSTAL',
          line1: 'P.O. Box 100',
          line2: null,
          locality: 'Kisumu',
          region: null,
          postal_code: '40100',
          country_code: 'KE',
        },
      ],
      created_at: '2026-01-12T08:30:00Z',
      updated_at: '2026-02-03T11:05:00Z',
      row_version: 3,
    });
  });

  test('masks identifiers by type for everyone but a draft’s author', async ({ request }) => {
    const { get } = await reader(request, 'members');
    const masked = (await (await get(`/${MEMBER_IDS.recorded}/identifiers`)).json()) as object;
    expect(masked).toMatchObject({
      member_id: MEMBER_IDS.recorded,
      row_version: 3,
      masked: true,
      identifiers: [
        { identifier_type: 'EMAIL', value: 'a***@example.com', expires_on: null },
        { identifier_type: 'NATIONAL_ID', value: '****4567', verification_status: 'VERIFIED' },
        { identifier_type: 'PASSPORT', value: '****2345', expires_on: '30-06-2031' },
        { identifier_type: 'PHONE', value: '*********0101' },
        { identifier_type: 'TAX_ID', value: '*******432Z', verification_status: 'FAILED' },
      ],
    });
    const own = (await (await get(`/${MEMBER_IDS.draft}/identifiers`)).json()) as object;
    expect(own).toMatchObject({
      masked: false,
      identifiers: [{ identifier_type: 'NATIONAL_ID', value: '20000001' }],
    });
    const other = (await (await get(`/${MEMBER_IDS.checkerDraft}/identifiers`)).json()) as object;
    expect(other).toMatchObject({ masked: true, identifiers: [] });
  });

  test('masks related parties’ contacts and numbers, and keeps shares as text', async ({
    request,
  }) => {
    const { get } = await reader(request, 'members');
    const body = (await (await get(`/${MEMBER_IDS.recorded}/related-parties`)).json()) as {
      related_parties: Record<string, unknown>[];
    };
    expect(body).toMatchObject({ member_id: MEMBER_IDS.recorded, row_version: 3, masked: true });
    expect(body.related_parties).toHaveLength(4);
    expect(body.related_parties[0]).toEqual({
      id: '1e300000-0000-4000-8000-000000000001',
      relation_kind: 'NEXT_OF_KIN',
      full_name: 'Otieno Sample',
      relationship: 'Spouse',
      contact: '*********0102',
      allocation_percent: null,
      date_of_birth: null,
      guardian_name: null,
      guardian_contact: null,
      identification_type: null,
      identification_number: null,
    });
    expect(body.related_parties[2]).toMatchObject({
      relation_kind: 'NOMINEE',
      allocation_percent: '40.00',
      date_of_birth: '09-09-2015',
      guardian_name: 'Otieno Sample',
      guardian_contact: '*********0102',
      identification_type: 'BIRTH_CERTIFICATE',
      identification_number: '***456',
    });
  });

  test('answers 404 tenant-wide, and one 403 to a branch-scoped reader', async ({ request }) => {
    const wide = await reader(request, 'members');
    const scoped = await reader(request, 'members-branch-scoped');
    for (const tab of ['', '/identifiers', '/related-parties']) {
      const unknown = await wide.get(`/${randomUUID()}${tab}`);
      expect(unknown.status()).toBe(404);
      expect(await codeOf(unknown)).toBe('resource_not_found');
      // Mosi's home is Westlands: the same answer as an id nobody has.
      for (const id of [randomUUID(), MEMBER_IDS.suspended]) {
        const refused = await scoped.get(`/${id}${tab}`);
        expect(refused.status()).toBe(403);
        expect(await codeOf(refused)).toBe('forbidden');
      }
      expect((await wide.get(`/nope${tab}`)).status()).toBe(400);
    }
  });

  test('refuses the protected reads while the data key cannot be opened', async ({ request }) => {
    const { get } = await reader(request, 'members-keys-unavailable');
    for (const tab of ['', '/identifiers', '/related-parties']) {
      const response = await get(`/${MEMBER_IDS.recorded}${tab}`);
      expect(response.status()).toBe(409);
      expect(await codeOf(response)).toBe('data_keys.unavailable');
    }
  });

  test('refuses a reader without member.view', async ({ request }) => {
    const { get } = await reader(request, 'members-denied');
    const response = await get();
    expect(response.status()).toBe(403);
    expect(await codeOf(response)).toBe('forbidden');
  });
});
