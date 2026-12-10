import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import {
  IDS,
  RECORD_SCENARIO_IDS as R,
  TENANT_SCENARIO_IDS as T,
  type ScenarioName,
} from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

interface Paged<T> {
  items: T[];
  page: { number: number; size: number; total_items: number; total_pages: number };
}

interface UserRow {
  id: string;
  username: string;
  email: string;
  display_name: string;
  user_status: string;
  created_at: string;
  membership_count: number;
}

interface Membership {
  membership_id: string;
  organisation_id: string;
  tenant_code: string;
  organisation_name: string;
  membership_status: string;
  membership_type: string;
  created_at: string;
}

interface UserDetail extends UserRow {
  memberships: Membership[];
  phone_e164: string | null;
  last_login_at: string | null;
}

interface ProblemBody {
  code: string;
  detail: string;
  violations: { field: string; code: string; message: string }[] | null;
}

const read = async <T>(response: APIResponse): Promise<T> => (await response.json()) as T;

/** A fresh run of `scenario` in the platform context, with the requests as the app sends them. */
async function signIn(request: APIRequestContext, scenario: ScenarioName = 'platform-records') {
  const headers = await contextFor(request, scenario, null, IDS.platformOrganisation);
  return {
    get: (path: string) => request.get(api(path), { headers }),
    /** A mutation carries a fresh Idempotency-Key unless the test pins one. */
    patch: (path: string, data?: unknown, key: string = randomUUID()) =>
      request.patch(api(path), { headers: { ...headers, 'Idempotency-Key': key }, data }),
    post: (path: string, data?: Record<string, unknown>, key: string = randomUUID()) =>
      request.post(api(path), { headers: { ...headers, 'Idempotency-Key': key }, data }),
  };
}

async function expectProblem(response: APIResponse, status: number, code: string) {
  expect(response.status()).toBe(status);
  const body = await read<ProblemBody>(response);
  expect(body).toMatchObject({ code });
  return body;
}

const PHONE = '+254712000140';

test.describe('fake API platform users (BG-10 directory, BG-17 profile edit; platform 5f7daa3)', () => {
  test('lists every account across institutions, newest first, counting its memberships', async ({
    request,
  }) => {
    const { get } = await signIn(request);

    const page = await read<Paged<UserRow>>(await get('/platform/users?size=100'));

    // Every seeded account, the platform's and each institution's.
    expect(page.items.map((row) => row.id)).toContain(R.esi);
    expect(page.items.map((row) => row.id)).toContain(IDS.jane);
    expect(page.page.total_items).toBe(page.items.length);
    const esi = page.items.find((row) => row.id === R.esi);
    // Esi belongs to Acme and Pwani; Sara to the platform organisation alone.
    expect(esi).toMatchObject({
      username: 'esi.mensah',
      email: 'esi.mensah@acme.example',
      display_name: 'Esi Mensah',
      user_status: 'ACTIVE',
      membership_count: 2,
    });
    expect(page.items.find((row) => row.id === R.sara)?.membership_count).toBe(1);
    // Items carry exactly the summary's keys: the phone and last sign-in are the detail's.
    expect(Object.keys(esi ?? {}).sort()).toEqual(
      [
        'created_at',
        'display_name',
        'email',
        'id',
        'membership_count',
        'user_status',
        'username',
      ].sort(),
    );
  });

  test('searches name, username and email across institutions, and filters by status and institution', async ({
    request,
  }) => {
    const { get } = await signIn(request);
    const ids = async (query: string) =>
      (await read<Paged<UserRow>>(await get(`/platform/users?${query}`))).items.map(
        (row) => row.id,
      );

    expect(await ids('q=mensah')).toEqual([R.esi]);
    expect(await ids('q=ESI.MENSAH')).toEqual([R.esi]);
    expect(await ids('q=achieng.odera')).toEqual([R.achieng]);
    // An email domain matches the accounts of that institution's staff, whatever institution.
    expect((await ids('q=finaxis.example')).sort()).toEqual([R.peter, R.sara].sort());
    // `q` goes to SQL LIKE unescaped: a `%` matches anything.
    expect(await ids('q=esi%25mensah')).toEqual([R.esi]);
    // ... and a backslash escapes it, as PostgreSQL's LIKE does: no username holds a `%`.
    expect(await ids('q=esi%5C%25mensah')).toEqual([]);
    expect(await ids('user_status=SUSPENDED&sort_by=username&sort_dir=ASC')).toEqual([
      R.baraka,
      R.sara,
    ]);
    // `organisation_id`: any membership there, in any status (Daudi's is pending approval).
    const acme = await ids(`organisation_id=${IDS.acme}`);
    expect(acme).toHaveLength(8);
    expect(acme).toContain(R.daudi);
    expect(acme).toContain(R.esi);
    expect(await ids(`organisation_id=${T.pwani}`)).toEqual([R.esi]);
    expect(await ids(`organisation_id=${IDS.acme}&q=mensah`)).toEqual([R.esi]);
    expect(await ids(`organisation_id=${randomUUID()}`)).toEqual([]);
    expect(await ids('q=no-such-person')).toEqual([]);
  });

  test('sorts by the five fields; a sort_dir applies only with a sort_by', async ({ request }) => {
    const { get } = await signIn(request);
    const names = async (query: string) =>
      (await read<Paged<UserRow>>(await get(`/platform/users?size=100&${query}`))).items.map(
        (row) => row.username,
      );

    const byUsername = await names('sort_by=username&sort_dir=ASC');
    expect(byUsername).toEqual([...byUsername].sort((a, b) => a.localeCompare(b)));
    expect(await names('sort_by=username&sort_dir=desc')).toEqual([...byUsername].reverse());
    // Without a sort_by the default stays newest first, whatever the direction.
    expect(await names('sort_dir=ASC')).toEqual(await names(''));
    for (const field of ['createdAt', 'displayName', 'email', 'userStatus']) {
      expect((await get(`/platform/users?sort_by=${field}`)).status(), field).toBe(200);
    }
  });

  test('refuses an unknown sort, a bad direction, bad paging and a malformed institution with a 400', async ({
    request,
  }) => {
    const { get } = await signIn(request);

    const sort = await expectProblem(
      await get('/platform/users?sort_by=password'),
      400,
      'invalid_parameter',
    );
    expect(sort.violations).toEqual([expect.objectContaining({ field: 'sort_by' }) as unknown]);
    // The value is never echoed.
    expect(JSON.stringify(sort)).not.toContain('password');
    await expectProblem(
      await get('/platform/users?sort_by=email&sort_dir=sideways'),
      400,
      'invalid_parameter',
    );
    await expectProblem(await get('/platform/users?size=101'), 400, 'invalid_parameter');
    await expectProblem(await get('/platform/users?page=-1'), 400, 'invalid_parameter');
    // A malformed institution binds before the permission gate: a 400 for any caller, naming the
    // field and never the value.
    const org = await expectProblem(
      await get('/platform/users?organisation_id=x'),
      400,
      'invalid_parameter',
    );
    expect(org.violations).toEqual([
      { field: 'organisation_id', code: 'invalid_parameter', message: 'Invalid parameter value.' },
    ]);
    const denied = await signIn(request, 'platform-records-no-user-view');
    await expectProblem(
      await denied.get('/platform/users?organisation_id=x'),
      400,
      'invalid_parameter',
    );
    // The platform's own wire names are camelCase for the sort values only.
    await expectProblem(
      await get('/platform/users?sort_by=display_name'),
      400,
      'invalid_parameter',
    );
  });

  test('pages the directory, 100 at most', async ({ request }) => {
    const { get } = await signIn(request);

    const page = await read<Paged<UserRow>>(await get('/platform/users?size=3&page=1'));

    expect(page.items).toHaveLength(3);
    expect(page.page).toMatchObject({ number: 1, size: 3 });
    expect(page.page.total_pages).toBe(Math.ceil(page.page.total_items / 3));
  });

  test('reads an account with its institutions newest first, phone and last sign-in', async ({
    request,
  }) => {
    const { get } = await signIn(request);

    const esi = await read<UserDetail>(await get(`/platform/users/${R.esi}`));

    expect(esi).toMatchObject({
      id: R.esi,
      display_name: 'Esi Mensah',
      membership_count: 2,
      phone_e164: PHONE,
      last_login_at: '2026-11-25T09:30:00Z',
    });
    expect(esi.memberships.map((row) => row.organisation_id).sort()).toEqual(
      [IDS.acme, T.pwani].sort(),
    );
    expect(esi.memberships[0]).toEqual({
      membership_id: expect.any(String) as unknown,
      organisation_id: expect.any(String) as unknown,
      tenant_code: expect.any(String) as unknown,
      organisation_name: expect.any(String) as unknown,
      membership_status: 'ACTIVE',
      membership_type: 'STAFF',
      created_at: expect.any(String) as unknown,
    });
    // The platform organisation's own membership is among them.
    const jane = await read<UserDetail>(await get(`/platform/users/${IDS.jane}`));
    expect(jane.memberships.map((row) => row.organisation_id)).toContain(IDS.platformOrganisation);
  });

  test('always sends the phone and last sign-in, null when there is none', async ({ request }) => {
    const { get } = await signIn(request);

    const achieng = await read<UserDetail>(await get(`/platform/users/${R.achieng}`));

    expect(achieng.phone_e164).toBeNull();
    expect(achieng.last_login_at).toBeNull();
    expect(achieng).toHaveProperty('phone_e164');
    expect(achieng).toHaveProperty('last_login_at');
  });

  test('answers 404 for an unknown account, and 403 without user.view', async ({ request }) => {
    const { get } = await signIn(request);
    await expectProblem(await get(`/platform/users/${randomUUID()}`), 404, 'resource_not_found');

    const denied = await signIn(request, 'platform-records-no-user-view');
    await expectProblem(await denied.get('/platform/users'), 403, 'forbidden');
    await expectProblem(await denied.get(`/platform/users/${R.esi}`), 403, 'forbidden');
  });

  test('edits the name and the phone, answering the detail, and the change shows everywhere', async ({
    request,
  }) => {
    const { get, patch } = await signIn(request);

    const edited = await patch(`/platform/users/${R.achieng}`, {
      display_name: '  Achieng Odera-Wanjiru  ',
      phone_e164: PHONE,
    });

    expect(edited.status()).toBe(200);
    expect(await read<UserDetail>(edited)).toMatchObject({
      id: R.achieng,
      display_name: 'Achieng Odera-Wanjiru',
      phone_e164: PHONE,
      membership_count: 1,
    });
    // The account is shared: the directory and an institution's list show the new name.
    expect(
      (await read<Paged<UserRow>>(await get('/platform/users?q=wanjiru'))).items.map(
        (row) => row.id,
      ),
    ).toEqual([R.achieng]);
    expect(await read(await get(`/platform/tenants/${IDS.acme}/users/${R.achieng}`))).toMatchObject(
      { display_name: 'Achieng Odera-Wanjiru' },
    );
  });

  test('edits one field alone and leaves the other', async ({ request }) => {
    const { patch } = await signIn(request);

    const phoneOnly = await read<UserDetail>(
      await patch(`/platform/users/${R.esi}`, { phone_e164: '+254700111222' }),
    );
    expect(phoneOnly).toMatchObject({ display_name: 'Esi Mensah', phone_e164: '+254700111222' });

    const nameOnly = await read<UserDetail>(
      await patch(`/platform/users/${R.esi}`, { display_name: 'Esi M.' }),
    );
    expect(nameOnly).toMatchObject({ display_name: 'Esi M.', phone_e164: '+254700111222' });
  });

  test('reads null as absent: a phone is replaced and never cleared', async ({ request }) => {
    const { patch } = await signIn(request);

    // Null alone names no field: 422.
    await expectProblem(
      await patch(`/platform/users/${R.esi}`, { phone_e164: null }),
      422,
      'invalid_operation',
    );
    const kept = await read<UserDetail>(
      await patch(`/platform/users/${R.esi}`, { display_name: 'Esi Ann', phone_e164: null }),
    );
    expect(kept).toMatchObject({ display_name: 'Esi Ann', phone_e164: PHONE });
  });

  test('refuses an empty body, a blank name and a terminal account with a 422', async ({
    request,
  }) => {
    const { patch } = await signIn(request);

    await expectProblem(await patch(`/platform/users/${R.esi}`, {}), 422, 'invalid_operation');
    // 2 characters as sent, none once trimmed: the service's 422, not the bean's 400.
    await expectProblem(
      await patch(`/platform/users/${R.esi}`, { display_name: '   ' }),
      422,
      'invalid_operation',
    );
    await expectProblem(
      await patch(`/platform/users/${R.faraji}`, { display_name: 'Faraji Juma' }),
      422,
      'invalid_operation',
    );
    await expectProblem(
      await patch(`/platform/users/${randomUUID()}`, { display_name: 'Nobody' }),
      404,
      'resource_not_found',
    );
  });

  test('refuses a name outside 2 to 100 characters and a malformed phone with a 400 and its violations', async ({
    request,
  }) => {
    const { patch } = await signIn(request);

    for (const display_name of ['E', 'x'.repeat(101)]) {
      const problem = await expectProblem(
        await patch(`/platform/users/${R.esi}`, { display_name }),
        400,
        'validation_failed',
      );
      expect(problem.violations).toEqual([
        { field: 'display_name', code: 'Size', message: 'size must be between 2 and 100' },
      ]);
    }
    const phone = await expectProblem(
      await patch(`/platform/users/${R.esi}`, { phone_e164: '0712000140' }),
      400,
      'validation_failed',
    );
    expect(phone.violations).toEqual([
      { field: 'phone_e164', code: 'Pattern', message: 'Phone must be in E.164 format.' },
    ]);
  });

  test('refuses an unknown property, a camelCase one, a wrong type and a missing body with a 400', async ({
    request,
  }) => {
    const { patch } = await signIn(request);

    for (const body of [
      { display_name: 'Esi M.', role: 'ADMIN' },
      { displayName: 'Esi M.' },
      { display_name: 42 },
      { phone_e164: 254712000140 },
      [],
    ]) {
      await expectProblem(await patch(`/platform/users/${R.esi}`, body), 400, 'invalid_json');
    }
    await expectProblem(await patch(`/platform/users/${R.esi}`), 400, 'invalid_json');
  });

  test('gates the edit on user.update, then on its view user.view, naming the code', async ({
    request,
  }) => {
    // No user.update at all (the read-only scenario): the route's gate names nothing.
    const readOnly = await signIn(request, 'platform-records-read-only');
    const refused = await expectProblem(
      await readOnly.patch(`/platform/users/${R.esi}`, { display_name: 'Esi M.' }),
      403,
      'forbidden',
    );
    expect(refused.detail).not.toContain('user.update');

    // user.update without user.view: the service's check names the view.
    const noView = await signIn(request, 'platform-records-no-user-view');
    const named = await expectProblem(
      await noView.patch(`/platform/users/${R.esi}`, { display_name: 'Esi M.' }),
      403,
      'forbidden',
    );
    expect(named.detail).toBe('Missing permission: user.view.');
  });

  test('replays an idempotent retry, and refuses the key for a different body', async ({
    request,
  }) => {
    const { patch, get } = await signIn(request);
    const key = randomUUID();

    const first = await patch(`/platform/users/${R.esi}`, { display_name: 'Esi M.' }, key);
    const retry = await patch(`/platform/users/${R.esi}`, { display_name: 'Esi M.' }, key);

    expect(first.status()).toBe(200);
    expect(retry.status()).toBe(200);
    expect(retry.headers()['idempotency-replayed']).toBe('true');
    expect(await read<UserDetail>(retry)).toEqual(await read<UserDetail>(first));
    await expectProblem(
      await patch(`/platform/users/${R.esi}`, { display_name: 'Esi N.' }, key),
      409,
      'IDEMPOTENCY_KEY_REUSED',
    );
    expect((await read<UserDetail>(await get(`/platform/users/${R.esi}`))).display_name).toBe(
      'Esi M.',
    );
  });

  test('a failed edit stores nothing, so a retry with the same key runs', async ({ request }) => {
    const { patch } = await signIn(request);
    const key = randomUUID();

    await expectProblem(
      await patch(`/platform/users/${R.faraji}`, {}, key),
      422,
      'invalid_operation',
    );
    const retried = await patch(`/platform/users/${R.esi}`, { display_name: 'Esi M.' }, key);

    // The key was used for a different path and body, but a failure stored nothing.
    expect(retried.status()).toBe(200);
  });

  test('an account change shows in the directory: a suspension changes the status filter', async ({
    request,
  }) => {
    const { get, post } = await signIn(request);

    await post(`/platform/users/${R.esi}/suspend`, { reason: 'Fraud review' });

    const suspended = await read<Paged<UserRow>>(
      await get('/platform/users?user_status=SUSPENDED'),
    );
    expect(suspended.items.map((row) => row.id)).toContain(R.esi);
  });
});
