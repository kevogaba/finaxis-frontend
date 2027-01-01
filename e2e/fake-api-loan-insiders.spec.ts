import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { IDS, LOAN_IDS, MEMBER_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const INSIDERS = '/loan-insiders';
const FIGURES = '/tenant/core-capital-figures';
type Json = Record<string, unknown>;

async function client(request: APIRequestContext, scenario: ScenarioName) {
  const headers = await contextFor(request, scenario, null);
  const get = async (path: string) => {
    const response = await request.get(api(path), { headers });
    return { status: response.status(), body: (await response.json()) as Json };
  };
  const post = async (path: string, data: unknown = {}) => {
    const response = await request.post(api(path), {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data,
    });
    return { status: response.status(), body: (await response.json()) as Json };
  };
  const refusal = async (path: string, data?: unknown) => {
    const { status, body } = await post(path, data);
    return [status, body.code];
  };
  return { get, post, refusal };
}

test.describe('fake API insider register (platform #606, V138)', () => {
  const entry = (over: Json = {}) => ({
    ...{ member_id: MEMBER_IDS.recorded, capacity: 'MANAGER', effective_from: '01-01-2026' },
    ...over,
  });
  const relative = {
    capacity: 'RELATED',
    related_to_member_id: MEMBER_IDS.daudi,
    relationship: 'CHILD',
  };

  test('lists the entries, the newest first, and filters them', async ({ request }) => {
    const { get } = await client(request, 'loans');
    const ids = async (query: string) =>
      ((await get(`${INSIDERS}${query}`)).body as { items: Json[] }).items.map(({ id }) => id);
    expect((await ids(''))[0]).toBe(LOAN_IDS.pendingInsider);
    expect(await ids('?status=PENDING')).toEqual([LOAN_IDS.pendingInsider]);
    expect(await ids(`?member_id=${MEMBER_IDS.daudi}`)).toEqual([LOAN_IDS.boardMember]);
    expect((await get(`${INSIDERS}/${LOAN_IDS.relative}`)).body).toMatchObject({
      relationship: 'SPOUSE',
      end: { ends_on: '30-09-2026', agreed_by: null },
    });
    expect((await get(`${INSIDERS}/${randomUUID()}`)).status).toBe(404);
  });

  test('refuses an entry that does not hold together', async ({ request }) => {
    const { post, refusal } = await client(request, 'loans');
    const refused = (over: Json) => refusal(INSIDERS, entry(over));
    const relation = [422, 'lending.insider_relation_invalid'];
    expect(await refused({ capacity: 'RELATED' })).toEqual(relation);
    expect(await refused({ relationship: 'CHILD' })).toEqual(relation);
    expect(await refused({ ...relative, related_to_member_id: MEMBER_IDS.recorded })).toEqual(
      relation,
    );
    expect(await refused({ member_id: MEMBER_IDS.exited })).toEqual([
      ...[422, 'lending.member_not_found'],
    ]);
    expect(await refused({ effective_from: '01-01-2030' })).toEqual([
      ...[422, 'lending.effective_from_too_far'],
    ]);
    expect(await refused({ user_account_id: randomUUID() })).toEqual([
      ...[422, 'lending.login_not_staff'],
    ]);
    expect(await refused({ user_account_id: IDS.checker })).toEqual([409, 'lending.login_taken']);
    expect((await post(INSIDERS, entry(relative))).status).toBe(201);
    expect(await refused(relative)).toEqual([409, 'lending.insider_exists']);
  });

  test('needs a second person for an entry and for its end', async ({ request }) => {
    const own = await client(request, 'loans-own-pending');
    const pending = `${INSIDERS}/${LOAN_IDS.pendingInsider}`;
    const ending = `${INSIDERS}/${LOAN_IDS.relative}/end`;
    expect(await own.refusal(`${pending}/approve`)).toEqual([403, 'lending.self_decision']);
    expect(await own.refusal(`${ending}/approve`)).toEqual([403, 'lending.self_decision']);
    expect((await own.post(`${ending}/cancel`)).status).toBe(200);
    expect(await own.refusal(`${ending}/cancel`)).toEqual([409, 'lending.insider_end_not_asked']);

    const other = await client(request, 'loans-pending');
    expect((await other.post(`${pending}/approve`)).body.status).toBe('APPROVED');
    expect((await other.post(`${ending}/approve`)).status).toBe(200);
    expect(await other.refusal(ending, { ends_on: '31-12-2026' })).toEqual([
      ...[409, 'lending.insider_not_current'],
    ]);
    const board = `${INSIDERS}/${LOAN_IDS.boardMember}/end`;
    expect(await other.refusal(board, { ends_on: '01-01-2020' })).toEqual([
      ...[422, 'lending.insider_end_invalid'],
    ]);
    expect((await other.post(board, { ends_on: '31-12-2026' })).status).toBe(200);

    const reader = await client(request, 'loans-reader');
    expect((await reader.post(`${pending}/approve`)).status).toBe(403);
    expect((await reader.post(INSIDERS, entry())).status).toBe(403);
  });
});

test.describe('fake API core capital (platform #606, V138)', () => {
  const figure = (over: Json = {}) => ({
    ...{ as_of: '31-12-2025', amount: '90000000', source_note: 'Restated accounts' },
    ...over,
  });

  test('lists the figures, the latest date first', async ({ request }) => {
    const { get } = await client(request, 'loans-pending');
    const { items } = (await get(FIGURES)).body as { items: Json[] };
    expect(items.map(({ id }) => id)).toEqual([
      ...[LOAN_IDS.pendingCapital, LOAN_IDS.capital, LOAN_IDS.capitalBefore],
    ]);
  });

  test('replaces only the figure of the same date, one waiting at a time', async ({ request }) => {
    const { get, post, refusal } = await client(request, 'loans-self-approval');
    expect(await refusal(FIGURES, figure())).toEqual([409, 'lending.pending_exists']);
    expect((await post(`${FIGURES}/${LOAN_IDS.pendingCapital}/withdraw`)).status).toBe(200);
    expect(await refusal(FIGURES, figure({ as_of: '31-12-2029' }))).toEqual([
      ...[422, 'lending.as_of_in_future'],
    ]);
    expect(await refusal(FIGURES, figure({ amount: '0' }))).toEqual([
      ...[422, 'lending.field_invalid'],
    ]);
    const { id } = (await post(FIGURES, figure())).body as { id: string };
    expect((await post(`${FIGURES}/${id}/approve`)).body.status).toBe('APPROVED');
    const statusOf = async (figureId: string) =>
      ((await get(`${FIGURES}/${figureId}`)).body.decision as Json).status;
    expect(await statusOf(LOAN_IDS.capital)).toBe('SUPERSEDED');
    expect(await statusOf(LOAN_IDS.capitalBefore)).toBe('APPROVED');
  });

  test('needs a second person, and the permission', async ({ request }) => {
    const path = `${FIGURES}/${LOAN_IDS.pendingCapital}`;
    const own = await client(request, 'loans-own-pending');
    expect(await own.refusal(`${path}/approve`)).toEqual([403, 'lending.self_decision']);
    const reader = await client(request, 'loans-reader');
    expect((await reader.post(FIGURES, figure())).status).toBe(403);
  });
});
