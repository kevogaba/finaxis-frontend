import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { IDS, MEMBER_IDS, STATUS_REQUEST_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const codeOf = async (response: APIResponse) => [
  response.status(),
  ((await response.json()) as { code?: string }).code,
];
interface Row {
  id: string;
  status: string;
  member_status?: string;
}

async function client(request: APIRequestContext, scenario: ScenarioName = 'members-status') {
  const headers = await contextFor(request, scenario, IDS.headOffice);
  const post = (path: string, data: unknown) =>
    request.post(api(path), {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data,
    });
  const rows = async (path: string) =>
    ((await (await request.get(api(path), { headers })).json()) as { items: Row[] }).items;
  const of = (memberId: string) => `/members/${memberId}/status-requests`;
  const memberOf = async (memberId: string) =>
    (await (await request.get(api(`/members/${memberId}`), { headers })).json()) as {
      status: string;
      row_version: number;
    };
  return { headers, post, rows, of, memberOf };
}

test.describe('fake API member status changes (platform #547)', () => {
  test('queues what waits, the oldest first, and lists a member’s own the newest first', async ({
    request,
  }) => {
    const { headers, rows, of } = await client(request);
    const ids = async (path: string) => (await rows(path)).map(({ id }) => id);
    expect(await ids('/member-status-requests')).toEqual([
      STATUS_REQUEST_IDS.toDecide,
      STATUS_REQUEST_IDS.own,
      STATUS_REQUEST_IDS.toLift,
    ]);
    expect(await ids('/member-status-requests?kind=REACTIVATE')).toEqual([STATUS_REQUEST_IDS.own]);
    expect(await ids('/member-status-requests?status=REJECTED')).toEqual([
      STATUS_REQUEST_IDS.rejected,
    ]);
    expect(await ids(of(MEMBER_IDS.recorded))).toEqual([
      STATUS_REQUEST_IDS.toDecide,
      STATUS_REQUEST_IDS.rejected,
    ]);
    const unknown = await request.get(api('/member-status-requests?kind=EXIT'), { headers });
    expect(unknown.status()).toBe(400);
  });

  test('changes the member only once approved', async ({ request }) => {
    const { memberOf, of, post } = await client(request);
    const path = `${of(MEMBER_IDS.recorded)}/${STATUS_REQUEST_IDS.toDecide}`;
    expect((await memberOf(MEMBER_IDS.recorded)).status).toBe('ACTIVE');
    expect(await codeOf(await post(`${path}/approve`, { row_version: 7 }))).toEqual([
      409,
      'member.status_request_stale',
    ]);
    expect((await post(`${path}/approve`, { row_version: 0 })).status()).toBe(200);
    const member = await memberOf(MEMBER_IDS.recorded);
    expect(member.status).toBe('SUSPENDED');
    // And the way back is asked for from there.
    const back = { reason: 'It was cleared.', row_version: member.row_version };
    expect(await codeOf(await post(of(MEMBER_IDS.recorded), { ...back, kind: 'SUSPEND' }))).toEqual(
      [409, 'member.status_request_not_allowed'],
    );
    expect((await post(of(MEMBER_IDS.recorded), { ...back, kind: 'LIFT' })).status()).toBe(201);
    expect(await codeOf(await post(of(MEMBER_IDS.recorded), { ...back, kind: 'LIFT' }))).toEqual([
      409,
      'member.status_request_pending',
    ]);
  });

  test('keeps both sides apart', async ({ request }) => {
    const { of, post } = await client(request);
    const own = `${of(MEMBER_IDS.dormant)}/${STATUS_REQUEST_IDS.own}`;
    const theirs = `${of(MEMBER_IDS.recorded)}/${STATUS_REQUEST_IDS.toDecide}`;
    const at = { row_version: 0 };
    expect(await codeOf(await post(`${own}/approve`, at))).toEqual([
      403,
      'member.status_checker_is_requester',
    ]);
    expect(await codeOf(await post(`${theirs}/withdraw`, at))).toEqual([
      403,
      'member.status_request_not_requester',
    ]);
    expect((await post(`${theirs}/reject`, { ...at, reason: 'Not proven.' })).status()).toBe(200);
    expect((await post(`${own}/withdraw`, at)).status()).toBe(200);
    expect(await codeOf(await post(`${own}/withdraw`, { row_version: 1 }))).toEqual([
      409,
      'member.status_request_not_pending',
    ]);
  });

  test('lets who asked decide where the institution switched that off', async ({ request }) => {
    const { of, post } = await client(request, 'members-status-alone');
    const own = `${of(MEMBER_IDS.dormant)}/${STATUS_REQUEST_IDS.own}`;
    expect((await post(`${own}/approve`, { row_version: 0 })).status()).toBe(200);
  });
});
