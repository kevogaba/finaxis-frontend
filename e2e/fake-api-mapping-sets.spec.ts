import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mappingSetSeedId } from './fake-api/routes/account-mappings.mts';
import { glAccountIdForCode } from './fake-api/routes/gl-accounts.mts';
import { IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

// The account mapping set routes of the fake API (completion contract section 9), at the API level.

const SETS = '/accounting/account-mapping-sets';
const APPROVED = mappingSetSeedId(1);
const PENDING = mappingSetSeedId(2);
const RETURNED_DRAFT = mappingSetSeedId(4);
const OWN_PENDING = mappingSetSeedId(6);
const UNKNOWN = '99999999-9999-4999-8999-999999999999';

type Headers = Record<string, string>;
interface SetWire {
  id: string;
  code: string;
  status: string;
  status_reason: string | null;
  submitted_by: string | null;
  row_version: number;
}

const as = (request: APIRequestContext, scenario: ScenarioName) =>
  contextFor(request, scenario, null);

const post = (
  request: APIRequestContext,
  headers: Headers,
  path: string,
  data: unknown = {},
  key: string = randomUUID(),
) => request.post(api(`${SETS}${path}`), { headers: { ...headers, 'Idempotency-Key': key }, data });

async function expectProblem(response: APIResponse, status: number, code: string) {
  expect([response.status(), ((await response.json()) as { code: string }).code]).toEqual([
    status,
    code,
  ]);
}

const draft = (overrides: Record<string, unknown> = {}) => ({
  code: 'NEW-1',
  name: 'New set',
  mappings: [{ account_role: 'CASH', account_id: glAccountIdForCode('1000-2.2') }],
  ...overrides,
});

test.describe('fake API account mapping sets', () => {
  test('lists by code with an offset page, filters by status and refuses a bad page', async ({
    request,
  }) => {
    const headers = await as(request, 'accounting-mapping-as-accountant');
    const read = async (query: string) =>
      (await (await request.get(api(`${SETS}${query}`), { headers })).json()) as {
        items: SetWire[];
        page: { total_items: number; size: number };
      };
    const all = await read('');
    expect(all.page).toMatchObject({ total_items: 12, size: 25 });
    expect(all.items.map((set) => set.code)).toEqual([
      ...['KE-LOANS-1', 'KE-LOANS-2', 'KE-LOANS-3', 'KE-SAVINGS-1', 'KE-SAVINGS-2', 'KE-SHARES-1'],
      ...[2021, 2022, 2023, 2024, 2025, 2026].map((year) => `OLD-${String(year)}`),
    ]);
    expect((await read('?status=PENDING_APPROVAL')).items.map((set) => set.code)).toEqual([
      'KE-LOANS-2',
      'KE-SHARES-1',
    ]);
    for (const query of ['?page=-1', '?size=0', '?size=101']) {
      await expectProblem(
        await request.get(api(`${SETS}${query}`), { headers }),
        422,
        'accounting.history_page_invalid',
      );
    }
    await expectProblem(
      await request.get(api(`${SETS}?status=OPEN`), { headers }),
      400,
      'invalid_parameter',
    );
  });

  test("lists a set's accounts in the platform's role order", async ({ request }) => {
    const headers = await as(request, 'accounting-mapping-reader');
    const response = await request.get(api(`${SETS}/${APPROVED}/mappings?size=100`), { headers });
    const body = (await response.json()) as { items: { account_role: string }[] };
    expect(body.items.map((item) => item.account_role)).toEqual([
      'CASH',
      'PRINCIPAL',
      'INTEREST_RECEIVABLE',
      'INTEREST_INCOME',
      'FEES',
    ]);
    await expectProblem(
      await request.get(api(`${SETS}/${UNKNOWN}`), { headers }),
      404,
      'accounting.mapping_set_not_found',
    );
  });

  test('creates a draft at version 0 and replays its key', async ({ request }) => {
    const headers = await as(request, 'accounting-mapping-as-accountant');
    const key = randomUUID();
    const first = await post(request, headers, '', draft(), key);
    const created = (await first.json()) as SetWire;
    expect([first.status(), created.status, created.row_version]).toEqual([201, 'DRAFT', 0]);
    expect(first.headers().location).toBe(`/api/v1${SETS}/${created.id}`);
    const replay = (await (await post(request, headers, '', draft(), key)).json()) as SetWire;
    expect(replay.id).toBe(created.id);
  });

  test('refuses a create in the platform order: body, repeats, account, code', async ({
    request,
  }) => {
    const headers = await as(request, 'accounting-mapping-as-accountant');
    const cash = draft().mappings;
    const refused = async (overrides: Record<string, unknown>, status: number, code: string) => {
      await expectProblem(await post(request, headers, '', draft(overrides)), status, code);
    };
    await refused({ status: 'APPROVED' }, 400, 'invalid_json');
    await refused({ code: 'lower case' }, 400, 'validation_failed');
    await refused({ mappings: [] }, 400, 'validation_failed');
    await refused({ mappings: [...cash, ...cash] }, 422, 'accounting.mapping_set_invalid');
    for (const code of ['4000-1.2', '1000-2.1', '1000-2', '3000-2.1']) {
      // Wrong class, a control account, a header, an inactive account: all one refusal.
      await refused(
        { mappings: [{ account_role: 'CASH', account_id: glAccountIdForCode(code) }] },
        422,
        'accounting.mapping_account_invalid',
      );
    }
    await refused({ code: 'KE-LOANS-1' }, 409, 'accounting.mapping_set_duplicate');
    // A cancelled set's code is free again.
    expect((await post(request, headers, '', draft({ code: 'KE-LOANS-3' }))).status()).toBe(201);
  });

  test('amends a draft by its author at the version read', async ({ request }) => {
    const headers = await as(request, 'accounting-mapping-as-accountant');
    const patch = (id: string, data: unknown) =>
      request.patch(api(`${SETS}/${id}`), { headers, data });
    await expectProblem(await patch(RETURNED_DRAFT, { row_version: 0 }), 400, 'validation_failed');
    await expectProblem(
      await patch(RETURNED_DRAFT, { row_version: 7, name: 'x' }),
      409,
      'accounting.mapping_set_stale',
    );
    await expectProblem(
      await patch(APPROVED, { row_version: 2, name: 'x' }),
      409,
      'accounting.mapping_set_transition_not_allowed',
    );
    await expectProblem(
      await patch(mappingSetSeedId(5), { row_version: 0, name: 'x' }),
      403,
      'accounting.mapping_set_not_the_maker',
    );
    const amended = (await (
      await patch(RETURNED_DRAFT, { row_version: 0, name: 'Better' })
    ).json()) as SetWire;
    expect(amended.row_version).toBe(1);
  });

  test('takes a second person to approve and a different one to retire', async ({ request }) => {
    const all = await as(request, 'accounting-mapping-as-all-roles');
    await expectProblem(
      await post(request, all, `/${OWN_PENDING}/approve`),
      403,
      'accounting.mapping_set_self_approval',
    );
    const approved = (await (await post(request, all, `/${PENDING}/approve`)).json()) as SetWire;
    expect([approved.status, approved.row_version]).toEqual(['APPROVED', 2]);
    await expectProblem(
      await post(request, all, `/${PENDING}/retire`, { reason: 'No longer used' }),
      403,
      'accounting.mapping_set_retirer_is_approver',
    );
    expect(
      (await post(request, all, `/${APPROVED}/retire`, { reason: 'No longer used' })).status(),
    ).toBe(200);
  });

  test('returns a set with a reason, clearing its submission; a creator may return their own', async ({
    request,
  }) => {
    const all = await as(request, 'accounting-mapping-as-all-roles');
    await expectProblem(
      await post(request, all, `/${UNKNOWN}/return`, { reason: ' ' }),
      422,
      'accounting.mapping_set_reason_required',
    );
    await expectProblem(
      await post(request, all, `/${OWN_PENDING}/return`, { reason: 'x'.repeat(501) }),
      422,
      'accounting.reason_too_long',
    );
    const returned = (await (
      await post(request, all, `/${OWN_PENDING}/return`, { reason: 'Add fees' })
    ).json()) as SetWire;
    expect(returned).toMatchObject({
      status: 'DRAFT',
      status_reason: 'Add fees',
      submitted_by: null,
    });
  });

  test('cancels a draft for its author, or for an approver, never for another preparer', async ({
    request,
  }) => {
    const accountant = await as(request, 'accounting-mapping-as-accountant');
    const reason = { reason: 'Not needed' };
    await expectProblem(
      await post(request, accountant, `/${mappingSetSeedId(5)}/cancel`, reason),
      403,
      'forbidden',
    );
    expect((await post(request, accountant, `/${RETURNED_DRAFT}/cancel`, reason)).status()).toBe(
      200,
    );
    const approver = await as(request, 'accounting-mapping-as-approver');
    expect((await post(request, approver, `/${RETURNED_DRAFT}/cancel`, reason)).status()).toBe(200);
  });

  test('refuses to deactivate an account an approved set uses', async ({ request }) => {
    const all = await as(request, 'accounting-mapping-as-all-roles');
    const response = await request.post(
      api(`/accounting/gl-accounts/${glAccountIdForCode('1000-2.2')}/deactivate`),
      { headers: all, data: { reason: 'Closing the till' } },
    );
    await expectProblem(response, 409, 'accounting.gl_account_referenced_by_mapping_set');
  });

  test('a member without the codes is refused', async ({ request }) => {
    const headers = await as(request, 'accounting-mapping-as-accountant');
    await expectProblem(await post(request, headers, `/${PENDING}/approve`), 403, 'forbidden');
    const outsider = await as(request, 'accounting-as-accountant');
    await expectProblem(await request.get(api(SETS), { headers: outsider }), 403, 'forbidden');
  });

  test('a view held at one branch only reads nothing: every check is tenant-wide', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-mapping-branch-reader', IDS.westlands);
    for (const path of ['', `/${APPROVED}`, `/${UNKNOWN}`, `/${APPROVED}/mappings`]) {
      const response = await request.get(api(`${SETS}${path}`), { headers });
      expect([response.status(), await response.json()]).toEqual([
        403,
        expect.objectContaining({ detail: 'Missing permission: account_mapping.view.' }),
      ]);
    }
  });
});
