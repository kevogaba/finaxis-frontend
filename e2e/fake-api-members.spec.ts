import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import {
  DATA_REQUEST_IDS,
  EMPLOYER_IDS,
  IDS,
  MEMBER_IDS,
  type ScenarioName,
} from './fake-api/scenarios.mts';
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

async function reader(
  request: APIRequestContext,
  scenario: ScenarioName,
  branchId: string | null = null,
) {
  const headers = await contextFor(request, scenario, branchId);
  const get = (query = '') => request.get(api(`${PATH}${query}`), { headers });
  const search = (data: Record<string, unknown>) =>
    request.post(api(`${PATH}/search`), { headers, data });
  const send = (
    method: 'POST' | 'PUT' | 'PATCH',
    path: string,
    data: Record<string, unknown>,
    key: string = randomUUID(),
  ) =>
    request.fetch(api(`${PATH}${path}`), {
      method,
      headers: { ...headers, 'Idempotency-Key': key },
      data,
    });
  const audited = async () => {
    const response = await request.get(
      api('/tenant/audit-events?action=member.identifier_search&size=10'),
      { headers },
    );
    return ((await response.json()) as { items: unknown[] }).items;
  };
  const upload = (path: string, data: Buffer, contentType: string) =>
    request.post(api(`${PATH}${path}`), {
      headers: { ...headers, 'Content-Type': contentType, 'Idempotency-Key': randomUUID() },
      data,
    });
  return {
    send,
    upload,
    get,
    search,
    audited,
    list: async (query = '') => (await (await get(query)).json()) as MemberPage,
  };
}

const codeOf = async (response: { json: () => Promise<unknown> }) =>
  ((await response.json()) as { code: string }).code;
/** The entry of the request the refusal names, if it names one. */
const fieldOf = async (response: { json: () => Promise<unknown> }) =>
  ((await response.json()) as { violations?: { field: string }[] | null }).violations?.[0]?.field;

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
        home_branch_code: 'HEAD_OFFICE',
        home_branch_name: 'Head Office',
        display_name: 'Wanjiru Example',
        submitted_at: null,
        created_at: '2026-01-05T09:00:00Z',
        erased_at: null,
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

  test('narrows by type, and to the members the caller started', async ({ request }) => {
    const { list } = await reader(request, 'members');
    const joint = await list('?member_type=JOINT');
    expect(joint.items.map(({ id }) => id)).toEqual([MEMBER_IDS.exiting]);
    const mine = await list('?status=DRAFT&captured_by_me=true');
    expect(mine.items.map(({ id }) => id)).toEqual([MEMBER_IDS.draft]);
    expect((await list('?status=DRAFT&captured_by_me=false')).page.total_items).toBe(2);
  });

  test('refuses a filter it cannot read', async ({ request }) => {
    const { get } = await reader(request, 'members');
    for (const query of [
      '?status=NOPE',
      '?branch_id=nope',
      '?member_type=TRUST',
      '?captured_by_me=mine',
    ]) {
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
      home_branch_code: 'HEAD_OFFICE',
      home_branch_name: 'Head Office',
      display_name: 'Achieng Sample',
      submitted_at: null,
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
      created_by: IDS.checker,
      submitted_by: null,
      decided_by: null,
      status_reason: null,
      pending_change_id: null,
      pending_status_request_id: null,
      open_exit_id: null,
      import_batch_id: null,
      erased_at: null,
      admitted_on: '14-01-2026',
      row_version: 3,
      people: [{ id: IDS.checker, display_name: 'Second Checker' }],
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
    for (const tab of ['', '/identifiers', '/related-parties', '/employments']) {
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
    for (const tab of ['', '/identifiers', '/related-parties', '/employments']) {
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

  test('finds a member by each criterion, whatever their status', async ({ request }) => {
    const { search } = await reader(request, 'members');
    const names = async (body: Record<string, unknown>) => {
      const response = await search(body);
      expect(response.status()).toBe(200);
      return ((await response.json()) as MemberPage).items.map((item) => item.display_name);
    };
    expect(await names({ name: ' DRAFTEE ' })).toEqual(['Amina Draftee', 'Bakari Draftee']);
    expect(await names({ member_number: ' GF-000026 ' })).toEqual(['Wanjiru Example']);
    expect(await names({ member_number: 'GF-00002' })).toEqual([]);
    expect(await names({ name: 'umoja', member_type: 'CORPORATE' })).toHaveLength(1);
    expect(await names({ name: 'umoja', member_type: 'INDIVIDUAL' })).toEqual([]);
    const identifier = (identifier_type: string, value: string) =>
      names({ identifier: { identifier_type, value } });
    expect(await identifier('NATIONAL_ID', '1123-45 67')).toEqual(['Achieng Sample']);
    expect(await identifier('PASSPORT', 'bk012345')).toEqual(['Achieng Sample']);
    expect(await identifier('PHONE', '0700 000 101')).toEqual(['Achieng Sample']);
    expect(await identifier('EMAIL', 'Achieng@Example.com')).toEqual(['Achieng Sample']);
    expect(await identifier('TAX_ID', '11234567')).toEqual([]);
  });

  test('pages a search, 25 at a time unless told otherwise', async ({ request }) => {
    const { search } = await reader(request, 'members');
    const body = (await (await search({ name: 'sample', page: 1, size: 20 })).json()) as {
      items: Row[];
      page: Record<string, unknown>;
    };
    expect(body.items).toHaveLength(4);
    expect(body.page).toMatchObject({ number: 1, size: 20, total_items: 24, has_next: false });
  });

  test('refuses a search it cannot run', async ({ request }) => {
    const { search } = await reader(request, 'members');
    const refusal = async (body: Record<string, unknown>) => {
      const response = await search(body);
      return `${response.status()} ${await codeOf(response)}`;
    };
    expect(await refusal({})).toBe('400 invalid_parameter');
    expect(await refusal({ name: 'Sample', member_number: 'GF-000001' })).toBe(
      '400 invalid_parameter',
    );
    expect(await refusal({ name: ' ab ' })).toBe('400 invalid_parameter');
    expect(await refusal({ name: '   ' })).toBe('400 invalid_parameter');
    expect(await refusal({ member_number: '  ' })).toBe('400 validation_failed');
    expect(await refusal({ identifier: { value: '11234567' } })).toBe('400 validation_failed');
    expect(await refusal({ identifier: { identifier_type: 'NATIONAL_ID', value: '1' } })).toBe(
      '422 member.identifier_invalid',
    );
    const denied = await reader(request, 'members-denied');
    expect((await denied.search({ name: 'Sample' })).status()).toBe(403);
  });

  test('finds only the members of branches the reader may see', async ({ request }) => {
    const { search } = await reader(request, 'members-branch-scoped');
    const body = (await (await search({ name: 'example' })).json()) as MemberPage;
    // Mosi Example and the trader are at Westlands.
    expect(body.items.map((item) => item.display_name)).toEqual([
      'Nuru Example',
      'Omari Example',
      'Wanjiru Example',
    ]);
  });

  test('records a search by identifier, without its value, and no other', async ({ request }) => {
    const { search, audited } = await reader(request, 'members');
    await search({ name: 'sample' });
    await search({ member_number: 'GF-000001' });
    expect(await audited()).toEqual([]);
    await search({ identifier: { identifier_type: 'NATIONAL_ID', value: '11234567' } });
    const rows = await audited();
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain('11234567');
  });

  test('reads a phone number as the platform does', async ({ request }) => {
    const { search } = await reader(request, 'members');
    const by = (value: string) => search({ identifier: { identifier_type: 'PHONE', value } });
    for (const written of ['0700 000 101', '254700000101', '+254 700 000 101']) {
      expect(((await (await by(written)).json()) as MemberPage).page.total_items).toBe(1);
    }
    // Another country's number needs its +.
    expect((await by('256772123456')).status()).toBe(422);
  });

  test('cannot search identifiers without the institution’s key', async ({ request }) => {
    const { search } = await reader(request, 'members-keys-unavailable');
    const response = await search({
      identifier: { identifier_type: 'NATIONAL_ID', value: '11234567' },
    });
    expect(response.status()).toBe(409);
    expect(await codeOf(response)).toBe('data_keys.unavailable');
    expect((await search({ name: 'sample' })).status()).toBe(200);
  });

  test('stops one person after thirty searches a minute', async ({ request }) => {
    const { search } = await reader(request, 'members');
    for (let sent = 0; sent < 30; sent += 1) {
      expect((await search({ name: 'sample', size: 1 })).status()).toBe(200);
    }
    const response = await search({ name: 'sample' });
    expect(response.status()).toBe(429);
    expect(await codeOf(response)).toBe('rate_limit_exceeded');
  });

  const DRAFT = {
    member_type: 'INDIVIDUAL',
    home_branch_id: IDS.headOffice,
    person: { first_name: 'Neema', last_name: 'Example' },
  };
  const amendment = (row_version: number, over: Record<string, unknown> = {}) => ({
    row_version,
    home_branch_id: IDS.headOffice,
    person: DRAFT.person,
    ...over,
  });

  test('captures a draft, answers its version only, and replays the same key', async ({
    request,
  }) => {
    const { get, send, list } = await reader(request, 'members');
    const key = randomUUID();
    const captured = await send('POST', '', { ...DRAFT, preferred_language: 'sw' }, key);
    expect(captured.status()).toBe(201);
    const body = (await captured.json()) as { id: string };
    expect(body).toEqual({ id: body.id, status: 'DRAFT', row_version: 0 });
    const again = await send('POST', '', { ...DRAFT, preferred_language: 'sw' }, key);
    expect(await again.json()).toEqual(body);
    expect((await list('?status=DRAFT')).page.total_items).toBe(3);

    expect(await (await get(`/${body.id}`)).json()).toMatchObject({
      member_number: null,
      status: 'DRAFT',
      display_name: 'Neema Example',
      preferred_language: 'sw',
      person: { first_name: 'Neema', middle_name: null, last_name: 'Example', gender: null },
      addresses: [],
      created_by: IDS.jane,
      admitted_on: null,
    });
    expect(await (await get(`/${body.id}/identifiers`)).json()).toMatchObject({ masked: false });
  });

  test('refuses a draft the register does not accept', async ({ request }) => {
    const { send } = await reader(request, 'members');
    const refusal = async (over: Record<string, unknown>) => {
      const response = await send('POST', '', { ...DRAFT, ...over });
      return `${response.status()} ${await codeOf(response)}`;
    };
    expect(await refusal({ person: { first_name: ' ', last_name: 'Example' } })).toBe(
      '400 validation_failed',
    );
    expect(await refusal({ person: { ...DRAFT.person, occupation: '' } })).toBe(
      '400 validation_failed',
    );
    expect(await refusal({ person: { ...DRAFT.person, date_of_birth: '01-01-2999' } })).toBe(
      '400 validation_failed',
    );
    // A person's details are a person's only, and one name everyone else's.
    expect(await refusal({ member_type: 'GROUP' })).toBe('422 member.details_not_for_type');
    expect(await refusal({ name: 'Umoja Group' })).toBe('422 member.details_not_for_type');
    expect(await refusal({ person: undefined })).toBe('422 member.details_not_for_type');
    expect(await refusal({ member_type: 'GROUP', person: undefined, name: '  ' })).toBe(
      '400 validation_failed',
    );
    expect(await refusal({ home_branch_id: randomUUID() })).toBe(
      '422 member.home_branch_not_active',
    );
    const address = { address_type: 'POSTAL', line1: 'P.O. Box 1', country_code: 'KE' };
    expect(await refusal({ addresses: [address, address] })).toBe(
      '422 member.duplicate_address_type',
    );
    const long = 'a'.repeat(100);
    expect(
      await refusal({ person: { first_name: long, middle_name: long, last_name: long } }),
    ).toBe('422 member.display_name_too_long');
    expect(await refusal({ preferred_language: 'fr' })).toBe('422 member.language_not_supported');
  });

  for (const [scenario, code] of [
    ['regulatory-no-business-date', 'member.business_date_missing'],
    ['regulatory-unbound', 'regulatory.binding_missing'],
  ] as const) {
    test(`reads the pack for any language but English (${scenario})`, async ({ request }) => {
      const { send } = await reader(request, scenario);
      const refused = await send('POST', '', { ...DRAFT, preferred_language: 'sw' });
      expect(refused.status()).toBe(409);
      expect(await refused.json()).toMatchObject({ code });
      expect((await send('POST', '', { ...DRAFT, preferred_language: 'en' })).status()).toBe(201);
    });
  }

  const GROUP = { ...DRAFT, member_type: 'GROUP', person: undefined, name: ' Umoja Group ' };

  test('captures a member who is not one person, by its name', async ({ request }) => {
    const { get, send } = await reader(request, 'members');
    const captured = await send('POST', '', GROUP);
    expect(captured.status()).toBe(201);
    const { id } = (await captured.json()) as { id: string };
    expect(await (await get(`/${id}`)).json()).toMatchObject({
      member_type: 'GROUP',
      display_name: 'Umoja Group',
      person: null,
    });

    // An amendment follows the stored type, whatever it sends.
    const refused = await send('PUT', `/${id}`, amendment(0));
    expect(refused.status()).toBe(422);
    expect(await codeOf(refused)).toBe('member.details_not_for_type');
    const renamed = { ...amendment(0), person: undefined, name: 'Umoja Women' };
    expect((await send('PUT', `/${id}`, renamed)).status()).toBe(200);

    const identify = async (identifier_type: string, value: string, row_version: number) => {
      const answer = await send('PUT', `/${id}/identifiers`, {
        row_version,
        identifiers: [{ identifier_type, value }],
      });
      return answer.ok() ? answer.status() : await codeOf(answer);
    };
    expect(await identify('PASSPORT', 'A1234567', 1)).toBe('member.identifier_type_not_allowed');
    expect(await identify('REGISTRATION_NUMBER', 'CS/1234', 1)).toBe(200);
  });

  test('admits the types the by-laws in force name', async ({ request }) => {
    const only = await reader(request, 'members-individuals-only');
    const refused = await only.send('POST', '', GROUP);
    expect(refused.status()).toBe(422);
    expect(await codeOf(refused)).toBe('member.member_type_not_allowed');
    expect((await only.send('POST', '', DRAFT)).status()).toBe(201);

    // Without by-laws a person can still apply.
    const none = await reader(request, 'bylaws-empty');
    expect(await codeOf(await none.send('POST', '', GROUP))).toBe('member.bylaw_version_missing');
    expect((await none.send('POST', '', DRAFT)).status()).toBe(201);
  });

  test('captures only where the caller may, and never without the code', async ({ request }) => {
    const scoped = await reader(request, 'members-branch-capturer', IDS.headOffice);
    expect((await scoped.send('POST', '', DRAFT)).status()).toBe(201);
    expect(
      (await scoped.send('POST', '', { ...DRAFT, home_branch_id: IDS.westlands })).status(),
    ).toBe(403);
    const denied = await reader(request, 'members-branch-scoped');
    expect((await denied.send('POST', '', DRAFT)).status()).toBe(403);
  });

  test('replaces a draft whole, for its author, on the version they read', async ({ request }) => {
    const { get, send } = await reader(request, 'members');
    const address = { address_type: 'PHYSICAL', line1: '1 Example Lane', country_code: 'KE' };
    const first = await send('PUT', `/${MEMBER_IDS.draft}`, amendment(0, { addresses: [address] }));
    expect(await first.json()).toEqual({ id: MEMBER_IDS.draft, status: 'DRAFT', row_version: 1 });
    expect(await (await get(`/${MEMBER_IDS.draft}`)).json()).toMatchObject({
      display_name: 'Neema Example',
      addresses: [{ address_type: 'PHYSICAL', line1: '1 Example Lane', line2: null }],
    });
    // What is left out is cleared.
    await send('PUT', `/${MEMBER_IDS.draft}`, amendment(1));
    expect(await (await get(`/${MEMBER_IDS.draft}`)).json()).toMatchObject({ addresses: [] });

    const refusal = async (id: string, body: Record<string, unknown>) => {
      const response = await send('PUT', `/${id}`, body);
      return `${response.status()} ${await codeOf(response)}`;
    };
    expect(await refusal(MEMBER_IDS.draft, amendment(0))).toBe('409 member.stale');
    expect(await refusal(MEMBER_IDS.checkerDraft, amendment(0))).toBe('403 member.not_author');
    expect(await refusal(randomUUID(), amendment(0))).toBe('404 resource_not_found');
    expect(await refusal(MEMBER_IDS.recorded, amendment(3))).toBe('403 member.not_author');
  });

  test('replaces a draft’s identifiers whole, in their canonical form', async ({ request }) => {
    const { get, send } = await reader(request, 'members');
    const replace = (id: string, row_version: number, ...identifiers: Record<string, unknown>[]) =>
      send('PUT', `/${id}/identifiers`, { row_version, identifiers });
    const read = async () =>
      (
        (await (await get(`/${MEMBER_IDS.draft}/identifiers`)).json()) as {
          identifiers: { id: string; identifier_type: string; value: string }[];
        }
      ).identifiers;
    const national = {
      identifier_type: 'NATIONAL_ID',
      value: ' 1234-5678 ',
      expires_on: '31-12-2030',
    };
    const first = await replace(MEMBER_IDS.draft, 0, national, {
      identifier_type: 'EMAIL',
      value: 'Neema@Example.org',
    });
    expect(await first.json()).toEqual({ id: MEMBER_IDS.draft, status: 'DRAFT', row_version: 1 });
    const held = await read();
    expect(held.map(({ identifier_type, value }) => [identifier_type, value])).toEqual([
      ['EMAIL', 'neema@example.org'],
      ['NATIONAL_ID', '12345678'],
    ]);
    // What is left out goes; what is unchanged keeps its row.
    await replace(MEMBER_IDS.draft, 1, { ...national, value: '12345678' });
    expect(await read()).toEqual(held.slice(1));

    const refusal = async (id: string, version: number, ...of: Record<string, unknown>[]) => {
      const response = await replace(id, version, ...of);
      return `${response.status()} ${await codeOf(response)}`;
    };
    const own = MEMBER_IDS.draft;
    expect(await refusal(own, 1, national)).toBe('409 member.stale');
    expect(await refusal(MEMBER_IDS.checkerDraft, 0, national)).toBe('403 member.not_author');
    expect(await refusal(own, 2, national, national)).toBe('422 member.identifier_type_repeated');
    expect(await refusal(own, 2, { identifier_type: 'REGISTRATION_NUMBER', value: 'REG/1' })).toBe(
      '422 member.identifier_type_not_allowed',
    );
    expect(
      await refusal(own, 2, { identifier_type: 'TAX_ID', value: 'A123', expires_on: '01-01-2030' }),
    ).toBe('422 member.identifier_expiry_not_allowed');
    expect(await refusal(own, 2, { identifier_type: 'PHONE', value: '12' })).toBe(
      '422 member.identifier_invalid',
    );
    expect(await refusal(own, 2, { identifier_type: 'PHONE', value: ' ' })).toBe(
      '400 validation_failed',
    );
  });

  test('replaces a draft’s related parties, and refuses what the register does', async ({
    request,
  }) => {
    const { get, send } = await reader(request, 'members');
    const own = `/${MEMBER_IDS.draft}/related-parties`;
    const replace = (row_version: number, ...related_parties: Record<string, unknown>[]) =>
      send('PUT', own, { row_version, related_parties });
    const kin = {
      relation_kind: 'NEXT_OF_KIN',
      full_name: 'Otieno Sample',
      relationship: 'Spouse',
    };
    const nominee = {
      ...kin,
      relation_kind: 'NOMINEE',
      contact: '0700 000 102',
      allocation_percent: '33.3',
      date_of_birth: '02-05-1985',
    };
    // Under 100.00 is a draft's to have.
    expect((await replace(0, kin, nominee)).status()).toBe(200);
    expect(await (await get(own)).json()).toMatchObject({
      row_version: 1,
      masked: false,
      related_parties: [
        { ...kin, contact: null, allocation_percent: null },
        { ...nominee, allocation_percent: '33.30' },
      ],
    });

    const refusal = async (...parties: Record<string, unknown>[]) => {
      const response = await replace(1, ...parties);
      return `${response.status()} ${await codeOf(response)}`;
    };
    // The entry at fault is named by its place (MG-8).
    expect(await fieldOf(await replace(1, kin, { ...nominee, contact: undefined }))).toBe(
      'related_parties[1]',
    );
    expect(
      await fieldOf(
        await replace(
          1,
          { ...nominee, allocation_percent: '60' },
          { ...nominee, allocation_percent: '60' },
        ),
      ),
    ).toBeUndefined();
    expect(await refusal({ ...kin, allocation_percent: '10' })).toBe(
      '422 member.allocation_not_allowed',
    );
    expect(await refusal({ ...nominee, contact: undefined })).toBe('422 member.nominee_incomplete');
    expect(await refusal({ ...nominee, allocation_percent: '33.333' })).toBe(
      '422 member.allocation_invalid',
    );
    expect(await refusal({ ...nominee, allocation_percent: '0' })).toBe(
      '422 member.allocation_invalid',
    );
    expect(await refusal({ ...kin, guardian_name: 'Neema Example' })).toBe(
      '422 member.guardian_incomplete',
    );
    expect(await refusal({ ...kin, identification_type: 'PASSPORT' })).toBe(
      '422 member.identification_incomplete',
    );
    expect(
      await refusal({ ...kin, identification_type: 'PASSPORT', identification_number: '1/2/3' }),
    ).toBe('422 member.identification_invalid');
    expect(await refusal({ ...nominee, date_of_birth: '09-09-2015' })).toBe(
      '422 member.guardian_required',
    );
    expect(
      await refusal(
        { ...nominee, allocation_percent: '60' },
        { ...nominee, allocation_percent: '40.01' },
      ),
    ).toBe('422 member.allocation_exceeded');
    expect(await refusal({ ...kin, full_name: ' ' })).toBe('400 validation_failed');
    expect(await refusal(...Array.from({ length: 21 }, () => kin))).toBe('400 validation_failed');

    // Somebody stated as recorded keeps their row; a change is a new person, read last.
    const recorded = async () =>
      ((await (await get(own)).json()) as { related_parties: { id: string }[] }).related_parties;
    const [first, second] = await recorded();
    expect((await replace(1, { ...kin, relationship: 'Husband' }, nominee)).status()).toBe(200);
    const after = await recorded();
    expect(after).toMatchObject([{ id: second?.id }, { relationship: 'Husband' }]);
    expect(after[1]?.id).not.toBe(first?.id);
  });

  test('masks a payroll number for everyone but a draft’s author', async ({ request }) => {
    const { get } = await reader(request, 'members');
    expect(await (await get(`/${MEMBER_IDS.recorded}/employments`)).json()).toEqual({
      member_id: MEMBER_IDS.recorded,
      row_version: 3,
      masked: true,
      employments: [
        {
          id: '1e500000-0000-4000-8000-000000000001',
          employer_id: EMPLOYER_IDS.inactive,
          employer_code: 'EXH',
          employer_name: 'Example Hospital',
          payroll_number: '***20',
          from_date: '01-03-2015',
          to_date: '31-12-2019',
        },
        {
          id: '1e500000-0000-4000-8000-000000000002',
          employer_id: EMPLOYER_IDS.tea,
          employer_code: 'TEA-01',
          employer_name: 'Sample Tea Factory',
          payroll_number: '****0417',
          from_date: '01-01-2020',
          to_date: null,
        },
      ],
    });
  });

  test('keeps a draft’s documents, and refuses the files the register does', async ({
    request,
  }) => {
    const { get, send, upload } = await reader(request, 'members');
    const own = `/${MEMBER_IDS.draft}/documents`;
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]);
    const put = (type: string, version: number, body = png, contentType = 'image/png') =>
      upload(`${own}/${type}?row_version=${String(version)}`, body, contentType);

    expect(await codeOf(await put('SIGNED_FORM', 0))).toBe('member.document_type_not_allowed');
    expect(await codeOf(await put('PASSPORT_PHOTO', 0))).toBe('invalid_parameter');
    expect(await codeOf(await put('PHOTO', 0, png, 'image/jpeg'))).toBe(
      'document_store.content_mismatch',
    );
    expect(await codeOf(await put('PHOTO', 0, png, 'image/heic'))).toBe(
      'document_store.type_not_allowed',
    );
    const first = await put('PHOTO', 0);
    expect(first.status()).toBe(201);
    expect(await first.json()).toMatchObject({ id: MEMBER_IDS.draft, row_version: 1 });
    expect(await codeOf(await put('PHOTO', 0))).toBe('member.stale');
    // A second photo takes the place of the first.
    const { document_id: photo } = (await (await put('PHOTO', 1)).json()) as {
      document_id: string;
    };
    const { document_id: proof } = (await (await put('PROOF_OF_PAYMENT', 2)).json()) as {
      document_id: string;
    };
    expect(await (await get(own)).json()).toMatchObject({
      row_version: 3,
      documents: [{ id: photo }, { id: proof, payment_reference: null }],
    });
    const file = await get(`${own}/${photo}/content`);
    expect(await file.body()).toEqual(png);
    expect(file.headers()).toMatchObject({
      'content-type': 'image/png',
      'content-disposition': 'attachment',
    });

    const reference = { payment_reference: 'RCPT 7' };
    expect(
      await codeOf(await send('PATCH', `${own}/${photo}`, { row_version: 3, ...reference })),
    ).toBe('member.payment_reference_not_allowed');
    await send('PATCH', `${own}/${proof}`, { row_version: 3, ...reference });
    await send('POST', `${own}/${photo}/remove`, { row_version: 4 });
    expect(await (await get(own)).json()).toMatchObject({
      row_version: 5,
      documents: [{ id: proof, payment_reference: 'RCPT 7' }],
    });
    expect((await get(`${own}/${photo}/content`)).status()).toBe(404);
  });

  test('opens a photo for any reader, and an identity document only with its own code', async ({
    request,
  }) => {
    const { get } = await reader(request, 'members-branch-scoped');
    const listed = (await (await get(`/${MEMBER_IDS.recorded}/documents`)).json()) as {
      documents: { id: string; document_type: string; payment_reference: string | null }[];
    };
    const status = async (type: string) => {
      const id = listed.documents.find(({ document_type }) => document_type === type)?.id ?? '';
      return (await get(`/${MEMBER_IDS.recorded}/documents/${id}/content`)).status();
    };
    expect(await status('PHOTO')).toBe(200);
    expect(await status('ID_SCAN')).toBe(403);
    // Withheld, and nothing in the answer says so.
    expect(listed.documents.at(-1)).toMatchObject({
      document_type: 'PROOF_OF_PAYMENT',
      payment_reference: null,
    });
  });

  test('keeps every consent, and the newest of each purpose and channel', async ({ request }) => {
    const { get, send } = await reader(request, 'members');
    const own = `/${MEMBER_IDS.recorded}/consents`;
    const no = {
      purpose: 'MARKETING',
      granted: false,
      method: 'IN_PERSON',
      wording_version: '2026-01',
    };
    expect(await codeOf(await send('POST', own, { ...no, purpose: 'PROFILING' }))).toBe(
      'validation_failed',
    );
    expect(
      await codeOf(await send('POST', own, { ...no, purpose: 'PROCESSING', channel: 'SMS' })),
    ).toBe('member.consent_channel_not_allowed');
    expect(await codeOf(await send('POST', own, { ...no, wording_version: 'form 3' }))).toBe(
      'member.consent_wording_invalid',
    );
    expect((await send('POST', own, no)).status()).toBe(201);
    // The older yes to one channel stays current beside it: the reader has to resolve the two.
    expect(await (await get(`${own}?size=1`)).json()).toMatchObject({
      current: [
        { purpose: 'PROCESSING', granted: true },
        { purpose: 'MARKETING', channel: 'SMS', granted: true },
        { purpose: 'MARKETING', channel: null, granted: false },
      ],
      history: { items: [{ granted: false }], page: { total_items: 3 } },
    });

    const scoped = await reader(request, 'members-branch-scoped');
    expect((await scoped.send('POST', own, no)).status()).toBe(403);
  });

  test('keeps what members ask about their data, and erases by a second person', async ({
    request,
  }) => {
    const { get, send } = await reader(request, 'members');
    const at = '../data-subject-requests';
    const listed = async (query: string) =>
      (await (await get(`/${at}${query}`)).json()) as { items: Record<string, unknown>[] };
    expect((await listed('?status=OPEN&overdue=true')).items).toMatchObject([
      { id: DATA_REQUEST_IDS.overdue, due_on: '20-08-2026', overdue: true },
    ]);

    // A withdrawal opens a request of its own; a no to what was never agreed opens none.
    const no = { granted: false, method: 'IN_PERSON', wording_version: '2026-01' };
    const consents = `/${MEMBER_IDS.recorded}/consents`;
    await send('POST', consents, { ...no, purpose: 'CREDIT_BUREAU' });
    await send('POST', consents, { ...no, purpose: 'MARKETING' });
    const withdrawals = (await listed('?status=OPEN&size=50')).items.filter(
      ({ kind }) => kind === 'CONSENT_WITHDRAWAL',
    );
    expect(withdrawals).toMatchObject([{ due_on: null, overdue: false }]);

    const body = { member_id: MEMBER_IDS.recorded, kind: 'OBJECTION' };
    expect(await codeOf(await send('POST', `/${at}`, body))).toBe(
      'data_subject_request.due_date_required',
    );
    expect((await send('POST', `/${at}`, { ...body, due_on: '30-09-2026' })).status()).toBe(201);

    const access = `/${at}/${DATA_REQUEST_IDS.access}`;
    const file = await get(`${access}/export`);
    expect(file.headers()['content-disposition']).toContain('.json"');
    expect((await send('POST', `${access}/complete`, { outcome_code: 'FULFILLED' })).status()).toBe(
      200,
    );
    expect(await codeOf(await send('POST', `${access}/refuse`, { reason: 'Late' }))).toBe(
      'data_subject_request.not_open',
    );

    const erase = (id: string, confirmation: string) =>
      send('POST', `/${at}/${id}/approve-erasure`, { confirmation });
    expect(await codeOf(await erase(DATA_REQUEST_IDS.currentErasure, 'GF-000027'))).toBe(
      'member.erasure_current_member',
    );
    expect(await codeOf(await erase(DATA_REQUEST_IDS.erasure, 'Bakari'))).toBe(
      'member.erasure_confirmation_mismatch',
    );
    expect((await erase(DATA_REQUEST_IDS.erasure, 'bakari draftee')).status()).toBe(200);
    expect(await (await get(`/${MEMBER_IDS.checkerDraft}`)).json()).toMatchObject({
      display_name: '[erased]',
      status: 'DRAFT',
    });

    const expired = await reader(request, 'members-expired');
    expect(await (await expired.get(`/${at}/expired-records`)).json()).toMatchObject({
      items: [
        { member_id: MEMBER_IDS.exited, member_status: 'EXITED', closed_on: '30-06-2018' },
        { member_id: MEMBER_IDS.withdrawn, member_status: 'WITHDRAWN' },
      ],
    });
  });

  test('answers who signs for a member, without the name of one the reader can’t view', async ({
    request,
  }) => {
    const joint = `/${MEMBER_IDS.exiting}/signatories`;
    const wide = await reader(request, 'members');
    expect(await (await wide.get(joint)).json()).toMatchObject({
      mandate_rule: 'ALL',
      // A joint account needs two whatever its rule.
      required_signatories: 2,
      counted_signatories: 2,
      mandate_satisfied: true,
      signatories: [{ display_name: 'Achieng Sample' }, { display_name: 'Pendo Sample' }],
    });
    const scoped = await reader(request, 'members-branch-scoped');
    expect(await (await scoped.get(joint)).json()).toMatchObject({
      counted_signatories: 2,
      signatories: [
        { member_id: MEMBER_IDS.recorded, display_name: 'Achieng Sample' },
        { member_id: MEMBER_IDS.westlands, display_name: null, member_number: null },
      ],
    });

    const signsFor = async (get: typeof wide.get) =>
      ((await (await get(`/${MEMBER_IDS.recorded}/mandates`)).json()) as { items: unknown[] })
        .items;
    expect(await signsFor(wide.get)).toMatchObject([
      { display_name: 'Nuru Example', member_type: 'JOINT', role: 'Holder' },
      { display_name: 'Umoja Example Traders Ltd', mandate_rule: 'ANY_TWO', role: 'Director' },
    ]);
    expect(await signsFor(scoped.get)).toMatchObject([{ display_name: 'Nuru Example' }]);
  });

  test('replaces a draft’s signatories, and refuses what the register does', async ({
    request,
  }) => {
    const { get, send } = await reader(request, 'members');
    const { id } = (await (await send('POST', '', GROUP)).json()) as { id: string };
    const put = (row_version: number, signatories: object[], over: object = {}) =>
      send('PUT', `/${id}/signatories`, {
        row_version,
        mandate_rule: 'ANY_TWO',
        signatories,
        ...over,
      });
    const chair = { member_id: MEMBER_IDS.recorded, role: 'Chair' };
    const treasurer = { member_id: MEMBER_IDS.draft, role: 'Treasurer' };
    const repeated = await put(0, [chair, { ...chair, role: 'Treasurer' }]);
    expect(await codeOf(repeated)).toBe('member.signatory_repeated');
    expect(await fieldOf(repeated)).toBe('signatories[1]');
    expect(await codeOf(await put(0, [{ ...chair, member_id: MEMBER_IDS.exiting }]))).toBe(
      'member.signatory_not_eligible',
    );
    expect((await put(0, [chair], { mandate_rule: null })).status()).toBe(400);
    expect((await put(0, [chair, treasurer])).status()).toBe(200);
    expect(await (await get(`/${id}/signatories`)).json()).toMatchObject({
      row_version: 1,
      // The treasurer is still an applicant.
      counted_signatories: 1,
      mandate_satisfied: false,
    });

    const person = await send('PUT', `/${MEMBER_IDS.draft}/signatories`, {
      row_version: 0,
      mandate_rule: 'ALL',
      signatories: [],
    });
    expect(await codeOf(person)).toBe('member.signatories_not_allowed');
  });

  test('replaces a draft’s employments, and refuses what the register does', async ({
    request,
  }) => {
    const { get, send } = await reader(request, 'members');
    const own = `/${MEMBER_IDS.draft}/employments`;
    const tea = { employer_id: EMPLOYER_IDS.tea, from_date: '01-02-2024' };
    const put = (row_version: number, ...employments: object[]) =>
      send('PUT', own, { row_version, employments });
    const REFUSED: [object[], string][] = [
      [[{ ...tea, to_date: '31-01-2024' }], 'member.employment_period_invalid'],
      [
        [
          { ...tea, to_date: '31-03-2024' },
          { ...tea, from_date: '31-03-2024' },
        ],
        'member.employment_periods_overlap',
      ],
      [[{ ...tea, payroll_number: '--' }], 'member.payroll_number_invalid'],
      [[{ ...tea, employer_id: EMPLOYER_IDS.inactive }], 'member.employment_employer_unavailable'],
      [[{ ...tea, employer_id: EMPLOYER_IDS.dairy }], 'member.employment_employer_unavailable'],
      [[{ ...tea, payroll_number: 'tf/004 17' }], 'member.payroll_number_duplicate'],
    ];
    for (const [employments, code] of REFUSED) {
      const response = await put(0, ...employments);
      expect(await codeOf(response)).toBe(code);
      expect(await fieldOf(response)).toBe(`employments[${String(employments.length - 1)}]`);
    }
    const first = { ...tea, payroll_number: 'tf 9', to_date: '31-03-2024' };
    expect((await put(0, first)).status()).toBe(200);
    const read = async () =>
      (await (await get(own)).json()) as {
        masked: boolean;
        employments: { id: string; payroll_number: string }[];
      };
    const saved = await read();
    expect(saved).toMatchObject({ masked: false, employments: [{ payroll_number: 'TF9' }] });
    // The next one starts the day after, and the first keeps its row.
    expect((await put(1, first, { ...tea, from_date: '01-04-2024' })).status()).toBe(200);
    const both = (await read()).employments;
    expect(both).toHaveLength(2);
    expect(both[0]?.id).toBe(saved.employments[0]?.id);
    expect(await codeOf(await put(1))).toBe('member.stale');
  });
});

test.describe('fake API applications (platform #543)', () => {
  const codes = (body: { requirements: { code: string; item: string | null }[] }) =>
    body.requirements.map(({ code, item }) => (item ? `${code} ${item}` : code));
  const check = async (request: APIRequestContext, scenario: ScenarioName, id: string) => {
    const { get } = await reader(request, scenario);
    const response = await get(`/${id}/readiness`);
    expect(response.status()).toBe(200);
    return (await response.json()) as {
      row_version: number;
      requirements: { code: string; section: string; item: string | null }[];
      warnings: string[];
      blocked_by: string[];
    };
  };

  test('says what can be captured', async ({ request }) => {
    const options = async (scenario: ScenarioName): Promise<unknown> => {
      const { get } = await reader(request, scenario);
      return (await get('/capture-options')).json();
    };
    expect(await options('members')).toEqual({
      member_types: ['INDIVIDUAL', 'JOINT', 'GROUP', 'CORPORATE'],
      languages: ['en', 'sw'],
      default_language: 'en',
      blocked_by: [],
    });
    expect(await options('members-kyc-unset')).toMatchObject({
      member_types: ['INDIVIDUAL'],
      blocked_by: ['member.bylaw_version_missing'],
    });
    const { get } = await reader(request, 'members-denied');
    expect((await get('/capture-options')).status()).toBe(403);
  });

  test('lists everything a draft lacks, in the order submission refuses in', async ({
    request,
  }) => {
    const draft = await check(request, 'members', MEMBER_IDS.draft);
    expect(codes(draft)).toEqual([
      'member.date_of_birth_required',
      'member.address_required',
      'member.gender_required',
      'member.marital_status_required',
      'member.occupation_required',
      'member.tax_identifier_required',
      'member.document_required PHOTO',
      'member.document_required ID_SCAN',
      'member.payment_proof_required',
      'member.next_of_kin_required',
      'member.consent_required',
    ]);
    expect(draft).toMatchObject({ row_version: 0, warnings: ['NO_PHONE'], blocked_by: [] });
    expect(await check(request, 'members-ready', MEMBER_IDS.draft)).toMatchObject({
      requirements: [],
      warnings: [],
      blocked_by: [],
    });
  });

  test('says which sources held nothing to check against', async ({ request }) => {
    const { blocked_by, requirements } = await check(
      request,
      'members-kyc-unset',
      MEMBER_IDS.draft,
    );
    expect(blocked_by).toEqual(['member.bylaw_version_missing', 'regulatory.parameter_missing']);
    expect(requirements.map(({ section }) => section)).not.toContain('DOCUMENTS');
  });

  test('checks a draft alone, for somebody who can capture', async ({ request }) => {
    const { get } = await reader(request, 'members');
    const admitted = await get(`/${MEMBER_IDS.recorded}/readiness`);
    expect([admitted.status(), await codeOf(admitted)]).toEqual([409, 'member.not_draft']);
    const unknown = await get(`/${randomUUID()}/readiness`);
    expect(unknown.status()).toBe(404);
    const branch = await reader(request, 'members-branch-scoped');
    expect((await branch.get(`/${MEMBER_IDS.draft}/readiness`)).status()).toBe(403);
  });
});

test.describe('fake API acts on an application (platform #543)', () => {
  const REASON = 'The applicant moved away.';

  test('submits a complete draft for its author alone', async ({ request }) => {
    const path = `/${MEMBER_IDS.draft}`;
    const submit = async (scenario: ScenarioName, id: string, row_version = 0) => {
      const { send } = await reader(request, scenario);
      const response = await send('POST', `/${id}/submit`, { row_version });
      return [response.status(), response.ok() ? null : await codeOf(response)];
    };
    expect(await submit('members', MEMBER_IDS.draft)).toEqual([
      422,
      'member.date_of_birth_required',
    ]);
    expect(await submit('members-kyc-unset', MEMBER_IDS.draft)).toEqual([
      409,
      'member.bylaw_version_missing',
    ]);
    expect(await submit('members-ready', MEMBER_IDS.checkerDraft)).toEqual([
      403,
      'member.not_author',
    ]);
    expect(await submit('members-queue', MEMBER_IDS.submitted)).toEqual([403, 'member.not_author']);

    const { get, send } = await reader(request, 'members-ready');
    const done = await send('POST', `${path}/submit`, { row_version: 0 });
    expect(await done.json()).toEqual({
      id: MEMBER_IDS.draft,
      status: 'SUBMITTED',
      row_version: 1,
    });
    expect(await (await get(path)).json()).toMatchObject({ submitted_by: IDS.jane });
    const again = await send('POST', `${path}/submit`, { row_version: 1 });
    expect([again.status(), await codeOf(again)]).toEqual([409, 'member.not_draft']);
  });

  test('refuses an identity number another member holds, naming its type', async ({ request }) => {
    const { get, send } = await reader(request, 'members-ready');
    const path = `/${MEMBER_IDS.draft}`;
    const saved = await send('PUT', `${path}/identifiers`, {
      row_version: 0,
      // Achieng Sample's own.
      identifiers: [
        { identifier_type: 'NATIONAL_ID', value: '11234567' },
        { identifier_type: 'TAX_ID', value: 'A009876543B' },
      ],
    });
    expect(saved.status()).toBe(200);
    const refused = await send('POST', `${path}/submit`, { row_version: 1 });
    expect(refused.status()).toBe(409);
    expect(await refused.json()).toMatchObject({
      code: 'member.identifier_duplicate',
      violations: [{ field: 'NATIONAL_ID' }],
    });
    expect(await (await get(path)).json()).toMatchObject({ status: 'DRAFT' });
  });

  test('lists what waits for somebody oldest submission first', async ({ request }) => {
    const { list } = await reader(request, 'members-queue');
    const names = async (status: string) =>
      (await list(`?status=${status}`)).items.map(({ display_name }) => display_name);
    expect(await names('SUBMITTED')).toEqual(['Zawadi Applicant', 'Faraja Applicant']);
    expect(await names('UNDER_REVIEW')).toEqual(['Halima Applicant']);
  });

  test('checks each identity number against its document, then completes the checks', async ({
    request,
  }) => {
    const { get, send } = await reader(request, 'members-queue');
    const path = `/${MEMBER_IDS.submitted}`;
    const { identifiers } = (await (await get(`${path}/identifiers`)).json()) as {
      identifiers: { id: string; identifier_type: string; value: string }[];
    };
    const idOf = (type: string) =>
      identifiers.find(({ identifier_type }) => identifier_type === type)?.id ?? '';
    const check = (type: string, body: Record<string, unknown>, member = path) =>
      send('POST', `${member}/identifiers/${idOf(type)}/verifications`, {
        row_version: 2,
        outcome: 'VERIFIED',
        document_seen: 'NATIONAL_ID_CARD',
        ...body,
      });
    const refusal = async (response: APIResponse) => [response.status(), await codeOf(response)];

    expect(await refusal(await check('NATIONAL_ID', {}))).toEqual([
      422,
      'member.document_number_required',
    ]);
    expect(await refusal(await check('NATIONAL_ID', { document_number: '11111111' }))).toEqual([
      422,
      'member.identifier_mismatch',
    ]);
    expect(await refusal(await check('TAX_ID', { document_number: 'A003000040C' }))).toEqual([
      422,
      'member.document_not_matching',
    ]);
    expect(await refusal(await check('PHONE', { document_number: '1' }))).toEqual([
      422,
      'member.identifier_not_verifiable',
    ]);
    expect(await refusal(await check('NATIONAL_ID', {}, `/${MEMBER_IDS.ownSubmitted}`))).toEqual([
      403,
      'member.verifier_is_maker',
    ]);

    const complete = (row_version: number) =>
      send('POST', `${path}/complete-verification`, { row_version });
    const early = await complete(2);
    expect(early.status()).toBe(422);
    expect(await early.json()).toMatchObject({
      code: 'member.identifier_not_verified',
      violations: [{ field: 'NATIONAL_ID' }],
    });

    const national = await check('NATIONAL_ID', { document_number: ' 300 000 40 ' });
    expect(national.status()).toBe(201);
    expect(await national.json()).toEqual({
      id: MEMBER_IDS.submitted,
      status: 'SUBMITTED',
      row_version: 3,
    });
    const tax = { document_seen: 'TAX_CERTIFICATE' };
    await check('TAX_ID', { ...tax, row_version: 3, outcome: 'NOT_VERIFIED' });
    await check('TAX_ID', { ...tax, row_version: 4, document_number: 'a003000040c' });
    const checks = await get(`${path}/identifiers/${idOf('TAX_ID')}/verifications`);
    expect(await checks.json()).toMatchObject({
      page: { total_items: 2 },
      items: [
        {
          outcome: 'VERIFIED',
          source: 'MANUAL',
          verified_by: IDS.jane,
          document_seen: 'TAX_CERTIFICATE',
        },
        { outcome: 'NOT_VERIFIED' },
      ],
    });
    expect(await (await complete(5)).json()).toMatchObject({ status: 'UNDER_REVIEW' });
    expect(await refusal(await complete(6))).toEqual([409, 'member.not_submitted']);
  });

  test('decides on an application as a second person, and admits an approved one', async ({
    request,
  }) => {
    const { get, send } = await reader(request, 'members-queue', IDS.headOffice);
    const act = async (id: string, name: string, body: Record<string, unknown>) => {
      const response = await send('POST', `/${id}/${name}`, body);
      return response.ok()
        ? ((await response.json()) as { status: string }).status
        : [response.status(), await codeOf(response)];
    };
    const version = { row_version: 2 };
    const why = { ...version, reason: 'The photo is dark.' };

    expect(await act(MEMBER_IDS.ownSubmitted, 'return', why)).toEqual([
      403,
      'member.checker_is_maker',
    ]);
    expect(await act(MEMBER_IDS.submitted, 'approve', version)).toEqual([
      409,
      'member.not_under_review',
    ]);
    expect(await act(MEMBER_IDS.approved, 'return', why)).toEqual([409, 'member.not_returnable']);
    expect(await act(MEMBER_IDS.underReview, 'admit', version)).toEqual([
      409,
      'member.not_approved',
    ]);

    expect(await act(MEMBER_IDS.underReview, 'return', why)).toBe('DRAFT');
    expect(await (await get(`/${MEMBER_IDS.underReview}`)).json()).toMatchObject({
      status_reason: 'The photo is dark.',
    });
    // A corrected number is checked again.
    const { identifiers } = (await (
      await get(`/${MEMBER_IDS.underReview}/identifiers`)
    ).json()) as { identifiers: { verification_status: string }[] };
    expect(new Set(identifiers.map((each) => each.verification_status))).toEqual(
      new Set(['UNVERIFIED']),
    );

    expect(await act(MEMBER_IDS.approved, 'admit', version)).toBe('ACTIVE');
    expect(await (await get(`/${MEMBER_IDS.approved}`)).json()).toMatchObject({
      member_number: 'GF-000030',
      admitted_on: expect.stringMatching(/^\d{2}-\d{2}-\d{4}$/),
    });
  });

  test('says what a member is charged, and posts it with the admission', async ({ request }) => {
    const { get, send } = await reader(request, 'members-queue', IDS.headOffice);
    const fee = async (id: string) =>
      (await (await get(`/${id}/admission-fee`)).json()) as Record<string, unknown>;
    expect(await fee(MEMBER_IDS.approved)).toEqual({
      state: 'DUE',
      amount: '500',
      currency_code: 'KES',
      bylaw_version_number: 1,
      payment_reference_recorded: true,
      problems: [],
      warnings: ['PAYMENT_REFERENCE_ALREADY_USED'],
      other_members_with_reference: 1,
      journal: null,
    });
    expect(await fee(MEMBER_IDS.rejected)).toMatchObject({ state: 'NONE', amount: null });
    await send('POST', `/${MEMBER_IDS.approved}/admit`, { row_version: 2 });
    expect(await fee(MEMBER_IDS.approved)).toMatchObject({
      state: 'POSTED',
      journal: { reference: 'JE-000030' },
    });

    // By-laws that charge nothing.
    const free = await reader(request, 'members-queue-no-fee', IDS.headOffice);
    expect(await (await free.get(`/${MEMBER_IDS.approved}/admission-fee`)).json()).toMatchObject({
      state: 'NONE',
      warnings: [],
      other_members_with_reference: 0,
    });

    // The fee is that of the by-laws the application was submitted under, whatever they say since.
    const raised = await reader(request, 'members-queue-fee-raised', IDS.headOffice);
    const charged = async (id: string) =>
      (await (await raised.get(`/${id}/admission-fee`)).json()) as Record<string, unknown>;
    const agreed = { amount: '500', bylaw_version_number: 1 };
    expect(await charged(MEMBER_IDS.draft)).toMatchObject({
      state: 'DUE',
      amount: '750',
      bylaw_version_number: 2,
    });
    expect(await charged(MEMBER_IDS.approved)).toMatchObject({ state: 'DUE', ...agreed });
    await raised.send('POST', `/${MEMBER_IDS.approved}/admit`, { row_version: 2 });
    expect(await charged(MEMBER_IDS.approved)).toMatchObject({ state: 'POSTED', ...agreed });

    const refused = await reader(request, 'members-queue-no-fee-rule', IDS.headOffice);
    const response = await refused.send('POST', `/${MEMBER_IDS.approved}/admit`, {
      row_version: 2,
    });
    expect([response.status(), await codeOf(response)]).toEqual([
      409,
      'accounting.posting_rule_not_found',
    ]);
    expect(await (await refused.get(`/${MEMBER_IDS.approved}`)).json()).toMatchObject({
      status: 'APPROVED',
      member_number: null,
    });
  });

  test('approves a checked application, and rejects one for good', async ({ request }) => {
    for (const [act, status] of [
      ['approve', 'APPROVED'],
      ['reject', 'REJECTED'],
    ] as const) {
      const { send } = await reader(request, 'members-queue', IDS.headOffice);
      const response = await send('POST', `/${MEMBER_IDS.underReview}/${act}`, {
        row_version: 2,
        ...(act === 'reject' && { reason: 'Outside the area.' }),
      });
      expect(await response.json()).toMatchObject({ status, row_version: 3 });
    }
  });

  test('withdraws a draft for its author, once, and logs why', async ({ request }) => {
    const { get, send } = await reader(request, 'members');
    const path = `/${MEMBER_IDS.draft}`;
    const before = (await (await get(path)).json()) as { row_version: number };
    const body = { row_version: before.row_version, reason: REASON };
    const stale = await send('POST', `${path}/withdraw`, { ...body, row_version: 99 });
    expect([stale.status(), await codeOf(stale)]).toEqual([409, 'member.stale']);
    const blank = await send('POST', `${path}/withdraw`, { ...body, reason: ' ' });
    expect(blank.status()).toBe(400);

    const key = randomUUID();
    const done = await send('POST', `${path}/withdraw`, body, key);
    expect(await done.json()).toEqual({
      id: MEMBER_IDS.draft,
      status: 'WITHDRAWN',
      row_version: before.row_version + 1,
    });
    expect((await send('POST', `${path}/withdraw`, body, key)).status()).toBe(200);
    const again = await send('POST', `${path}/withdraw`, body);
    expect([again.status(), await codeOf(again)]).toEqual([409, 'member.not_withdrawable']);

    expect(await (await get(path)).json()).toMatchObject({ status_reason: REASON });
    const log = (await (await get(`${path}/transitions`)).json()) as {
      items: unknown[];
      page: { total_items: number };
    };
    expect(log.page.total_items).toBe(1);
    expect(log.items).toEqual([
      expect.objectContaining({
        transition: 'WITHDRAW',
        from_status: 'DRAFT',
        to_status: 'WITHDRAWN',
        actor_id: IDS.jane,
        reason: REASON,
      }),
    ]);
  });

  test('lets an approver withdraw somebody else’s, and nobody else', async ({ request }) => {
    const body = { row_version: 0, reason: REASON };
    const path = `/${MEMBER_IDS.checkerDraft}`;
    const approver = await reader(request, 'members');
    const { row_version } = (await (await approver.get(path)).json()) as { row_version: number };
    const done = await approver.send('POST', `${path}/withdraw`, { ...body, row_version });
    expect(done.status()).toBe(200);
    const capturer = await reader(request, 'members-branch-capturer', IDS.headOffice);
    expect((await capturer.send('POST', `${path}/withdraw`, body)).status()).toBe(403);
    const admitted = await approver.send('POST', `/${MEMBER_IDS.recorded}/withdraw`, body);
    expect([admitted.status(), await codeOf(admitted)]).toEqual([409, 'member.not_withdrawable']);
  });

  test('tells a member’s history the newest first', async ({ request }) => {
    const { get } = await reader(request, 'members-returned');
    const page = async (query: string) => {
      const response = await get(`/${MEMBER_IDS.draft}/transitions${query}`);
      return (await response.json()) as { items: { transition: string; reason: string | null }[] };
    };
    const all = await page('');
    expect(all.items.map(({ transition }) => transition)).toEqual(['RETURN_UNVERIFIED', 'SUBMIT']);
    expect(all.items.map(({ reason }) => reason === null)).toEqual([false, true]);
    expect((await page('?page=1&size=1')).items).toEqual([all.items[1]]);
  });
});
