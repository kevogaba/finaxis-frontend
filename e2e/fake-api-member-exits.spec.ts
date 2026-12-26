import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { EXIT_IDS, IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const DEAD = '1e000000-0000-4000-8000-000000000003';
const codeOf = async (response: APIResponse) => [
  response.status(),
  ((await response.json()) as { code?: string }).code,
];
interface Exit {
  id: string;
  status: string;
  row_version: number;
  [field: string]: unknown;
}

async function client(request: APIRequestContext) {
  const headers = await contextFor(request, 'members-exits', IDS.headOffice);
  const post = (path: string, data: unknown) =>
    request.post(api(path), { headers: { ...headers, 'Idempotency-Key': randomUUID() }, data });
  const get = async <T>(path: string) =>
    (await (await request.get(api(path), { headers })).json()) as T;
  const exits = async (memberId: string) =>
    (await get<{ items: Exit[] }>(`/members/${memberId}/exits`)).items;
  const memberOf = (memberId: string) =>
    get<{ status: string; row_version: number }>(`/members/${memberId}`);
  const at = (memberId: string, exitId: string) => `/members/${memberId}/exits/${exitId}`;
  return { headers, post, exits, memberOf, at };
}

test.describe('fake API member exits (platform #548)', () => {
  test('lists a member’s exits with what they still need', async ({ request }) => {
    const { exits } = await client(request);
    expect(await exits(MEMBER_IDS.exiting)).toMatchObject([
      {
        id: EXIT_IDS.notice,
        notice_given_on: '10-08-2026',
        effective_on: '09-10-2026',
        days_remaining: 32,
        missing_evidence: ['SIGNED_FORM'],
        ready_to_complete: false,
      },
    ]);
    expect((await exits(MEMBER_IDS.dormant))[0]?.dropped_cancellations).toHaveLength(1);
    expect((await exits(MEMBER_IDS.recorded))[0]).toMatchObject({
      status: 'WITHDRAWN',
      days_remaining: null,
    });
  });

  test('records an exit, after the notice the by-laws set', async ({ request }) => {
    const { exits, memberOf, post } = await client(request);
    const { row_version } = await memberOf(MEMBER_IDS.recorded);
    const path = `/members/${MEMBER_IDS.recorded}/exits`;
    const leaves = { kind: 'VOLUNTARY', row_version };
    for (const [body, code] of [
      [{ ...leaves, notice_given_on: '08-09-2026' }, 'exit_notice_date_invalid'],
      [{ ...leaves, resolution_reference: 'BR/1' }, 'exit_evidence_not_allowed'],
    ] as const) {
      expect(await codeOf(await post(path, body))).toEqual([422, `member.${code}`]);
    }
    expect((await post(path, { ...leaves, notice_given_on: '01-09-2026' })).status()).toBe(201);
    expect((await exits(MEMBER_IDS.recorded))[0]).toMatchObject({
      effective_on: '31-10-2026',
      previous_status: 'ACTIVE',
    });
    const member = await memberOf(MEMBER_IDS.recorded);
    expect(member.status).toBe('EXITING');
    expect(await codeOf(await post(path, { ...leaves, row_version: member.row_version }))).toEqual([
      409,
      'member.exit_not_allowed',
    ]);
  });

  test('takes the evidence of the kind alone', async ({ request }) => {
    const { at, exits, headers } = await client(request);
    const upload = (type: string) =>
      request.post(api(`${at(DEAD, EXIT_IDS.own)}/documents/${type}?row_version=1`), {
        headers: { ...headers, 'Idempotency-Key': randomUUID(), 'Content-Type': 'application/pdf' },
        data: Buffer.from('%PDF-1.4'),
      });
    expect(await codeOf(await upload('SIGNED_FORM'))).toEqual([
      422,
      'member.exit_evidence_not_allowed',
    ]);
    expect((await upload('DEATH_RECORD')).status()).toBe(201);
    expect(await codeOf(await upload('DEATH_RECORD'))).toEqual([409, 'member.exit_stale']);
    expect((await exits(DEAD))[0]?.missing_evidence).toEqual([]);
  });

  test('withdraws at once while the notice runs, and by two people after it', async ({
    request,
  }) => {
    const { at, exits, memberOf, post } = await client(request);
    const reason = 'They stay.';
    const notice = at(MEMBER_IDS.exiting, EXIT_IDS.notice);
    expect((await post(`${notice}/withdraw`, { row_version: 0, reason })).status()).toBe(200);
    expect((await memberOf(MEMBER_IDS.exiting)).status).toBe('ACTIVE');

    const own = at(DEAD, EXIT_IDS.own);
    expect(await codeOf(await post(`${own}/withdrawal/approve`, { row_version: 1 }))).toEqual([
      403,
      'member.exit_checker_is_requester',
    ]);
    expect((await post(`${own}/withdrawal/cancel`, { row_version: 1 })).status()).toBe(200);
    expect((await exits(DEAD))[0]).toMatchObject({
      withdrawal: null,
      dropped_cancellations: [{ outcome: 'TAKEN_BACK' }],
    });
    expect((await post(`${own}/withdraw`, { row_version: 2, reason })).status()).toBe(200);
    expect((await memberOf(DEAD)).status).toBe('EXITING');

    const theirs = at(MEMBER_IDS.dormant, EXIT_IDS.toDecide);
    expect(await codeOf(await post(`${theirs}/withdrawal/cancel`, { row_version: 3 }))).toEqual([
      403,
      'member.exit_withdrawal_not_requester',
    ]);
    expect((await post(`${theirs}/withdrawal/approve`, { row_version: 3 })).status()).toBe(200);
    expect((await memberOf(MEMBER_IDS.dormant)).status).toBe('DORMANT');
  });
});
