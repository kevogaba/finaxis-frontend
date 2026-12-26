import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { CHANGE_IDS, IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const OF = `/members/${MEMBER_IDS.recorded}/changes`;

async function reader(request: APIRequestContext) {
  const headers = await contextFor(request, 'members-changes', null);
  return {
    get: (path: string) => request.get(api(path), { headers }),
    send: (path: string, data: Record<string, unknown>) =>
      request.post(api(path), { headers: { ...headers, 'Idempotency-Key': randomUUID() }, data }),
  };
}

const codeOf = async (response: APIResponse) => [
  response.status(),
  ((await response.json()) as { code: string }).code,
];
const phone = (value: string) => [{ identifier_type: 'PHONE', value }];

test.describe('fake API member changes (platform #545, #808)', () => {
  test('lists what waits, the oldest first, and a member’s own, the newest first', async ({
    request,
  }) => {
    const { get } = await reader(request);
    const queue = (await (await get('/member-changes')).json()) as {
      items: Record<string, unknown>[];
    };
    expect(queue.items.map(({ id }) => id)).toEqual([
      CHANGE_IDS.toDecide,
      CHANGE_IDS.own,
      CHANGE_IDS.incomplete,
    ]);
    expect(queue.items[0]).toEqual({
      id: CHANGE_IDS.toDecide,
      member_id: MEMBER_IDS.recorded,
      member_number: 'GF-000001',
      display_name: 'Achieng Sample',
      sections: ['IDENTITY', 'IDENTIFIERS', 'DOCUMENTS'],
      status: 'PENDING',
      proposed_by: IDS.checker,
      proposed_at: '2026-07-03T08:15:00Z',
      row_version: 1,
      people: [{ id: IDS.checker, display_name: 'Second Checker' }],
    });
    const own = (await (await get(OF)).json()) as { items: { id: string }[] };
    expect(own.items.map(({ id }) => id)).toEqual([
      CHANGE_IDS.toDecide,
      CHANGE_IDS.approved,
      CHANGE_IDS.rejected,
    ]);
    expect(await codeOf(await get('/member-changes?status=OPEN'))).toEqual([
      400,
      'invalid_parameter',
    ]);
    expect(await (await get(`/members/${MEMBER_IDS.recorded}`)).json()).toMatchObject({
      pending_change_id: CHANGE_IDS.toDecide,
    });
  });

  test('masks both sides but for who proposed it', async ({ request }) => {
    const { get } = await reader(request);
    const change = (await (await get(`${OF}/${CHANGE_IDS.toDecide}`)).json()) as {
      values: Record<string, { old: unknown; new: unknown; changed_fields: string[] } | null>;
    };
    expect(change.values.identity?.changed_fields).toEqual(['last_name']);
    expect(change.values.addresses).toBeNull();
    expect(change.values.identifiers?.changed_fields).toEqual(['phone.value']);
    expect(JSON.stringify(change.values.identifiers)).not.toContain('0700000199');
    expect(change.values.identifiers?.new).toContainEqual({
      identifier_type: 'PHONE',
      value: '*********0199',
      expires_on: null,
      changed: true,
    });
  });

  test('approves in the platform’s order of checks', async ({ request }) => {
    const { get, send } = await reader(request);
    const approve = (path: string, body: Record<string, unknown> = {}) =>
      send(`${path}/approve`, { row_version: 1, ...body });
    const change = `${OF}/${CHANGE_IDS.toDecide}`;
    expect(await codeOf(await approve(change, { row_version: 7 }))).toEqual([
      409,
      'member.change_stale',
    ]);
    expect(await codeOf(await approve(change))).toEqual([422, 'member.confirmation_required']);
    expect(await codeOf(await approve(change, { confirmations: phone('+254700000198') }))).toEqual([
      422,
      'member.confirmation_mismatch',
    ]);
    const approved = await approve(change, { confirmations: phone('0700 000 199') });
    expect(await approved.json()).toMatchObject({ status: 'APPROVED', row_version: 2 });
    expect(await (await get(`/members/${MEMBER_IDS.recorded}`)).json()).toMatchObject({
      display_name: 'Achieng Otieno',
      pending_change_id: null,
    });
    expect(
      await codeOf(await approve(change, { row_version: 2, confirmations: phone('0700000199') })),
    ).toEqual([409, 'member.change_not_pending']);
  });

  test('needs somebody else, and the file that proves it', async ({ request }) => {
    const { get, send } = await reader(request);
    const queue = (await (await get('/member-changes')).json()) as {
      items: { id: string; member_id: string }[];
    };
    const at = (id: string) =>
      `/members/${queue.items.find((item) => item.id === id)?.member_id ?? ''}/changes/${id}`;
    const body = { row_version: 1 };
    expect(await codeOf(await send(`${at(CHANGE_IDS.own)}/approve`, body))).toEqual([
      403,
      'member.change_checker_is_proposer',
    ]);
    expect(await codeOf(await send(`${at(CHANGE_IDS.toDecide)}/withdraw`, body))).toEqual([
      403,
      'member.change_not_proposer',
    ]);
    const incomplete = await send(`${at(CHANGE_IDS.incomplete)}/approve`, body);
    expect(await incomplete.json()).toMatchObject({
      code: 'member.document_required',
      violations: [{ field: 'MANDATE' }],
    });
    expect((await send(`${at(CHANGE_IDS.own)}/withdraw`, body)).status()).toBe(200);
    expect(
      await (
        await send(`${at(CHANGE_IDS.incomplete)}/reject`, { ...body, reason: 'No mandate' })
      ).json(),
    ).toMatchObject({ status: 'REJECTED' });
  });

  test('proposes only what differs, one change at a time', async ({ request }) => {
    const headers = await contextFor(request, 'members', null);
    const post = (path: string, data: Record<string, unknown>) =>
      request.post(api(path), { headers: { ...headers, 'Idempotency-Key': randomUUID() }, data });
    const body = { row_version: 3, preferred_language: 'en', documents: true };
    expect(await codeOf(await post(OF, { ...body, row_version: 9 }))).toEqual([
      409,
      'member.stale',
    ]);
    // One section that is what the record has refuses the rest with it.
    expect(await codeOf(await post(OF, { ...body, home_branch_id: IDS.headOffice }))).toEqual([
      422,
      'member.change_empty',
    ]);
    const proposed = await post(OF, body);
    expect(proposed.status()).toBe(201);
    const { id } = (await proposed.json()) as { id: string };
    expect(await codeOf(await post(OF, body))).toEqual([409, 'member.change_pending']);
    expect(
      await codeOf(
        await post(`/members/${MEMBER_IDS.exited}/changes`, { ...body, row_version: 3 }),
      ),
    ).toEqual([409, 'member.change_not_allowed']);

    const files = `${OF}/${id}/documents`;
    const upload = (path: string) =>
      request.post(api(`${files}/${path}`), {
        headers: { ...headers, 'Idempotency-Key': randomUUID(), 'Content-Type': 'application/pdf' },
        data: Buffer.from('%PDF-1.7'),
      });
    const scan = '1e600000-0000-4000-8000-000000000002';
    expect(await codeOf(await upload('PROOF_OF_PAYMENT?row_version=1'))).toEqual([
      422,
      'member.document_type_not_allowed',
    ]);
    expect(await codeOf(await upload(`MANDATE?row_version=1&replaces=${scan}`))).toEqual([
      422,
      'member.document_replacement_invalid',
    ]);
    const added = await upload(`ID_SCAN?row_version=1&expires_on=31-01-2032&replaces=${scan}`);
    expect(added.status()).toBe(201);
    const { document_id: documentId } = (await added.json()) as { document_id: string };
    const read = async () =>
      (await (await request.get(api(`${OF}/${id}`), { headers })).json()) as Record<
        string,
        unknown
      >;
    expect(await read()).toMatchObject({
      sections: ['LANGUAGE', 'DOCUMENTS'],
      row_version: 2,
      documents: [{ id: documentId, expires_on: '31-01-2032', replaces: [{ id: scan }] }],
    });
    expect((await post(`${files}/${documentId}/remove`, { row_version: 2 })).status()).toBe(200);
    expect(await read()).toMatchObject({ row_version: 3, documents: [] });
  });

  test('takes a set whole, and hides from its proposer nothing they typed', async ({ request }) => {
    const headers = await contextFor(request, 'members', null);
    const post = (data: Record<string, unknown>) =>
      request.post(api(OF), { headers: { ...headers, 'Idempotency-Key': randomUUID() }, data });
    const held = [
      { identifier_type: 'EMAIL', value: 'achieng@example.com' },
      { identifier_type: 'NATIONAL_ID', value: '11234567' },
      { identifier_type: 'PASSPORT', value: 'BK012345', expires_on: '30-06-2031' },
      { identifier_type: 'TAX_ID', value: 'A001234432Z' },
    ];
    const of = (phone: string) => ({
      row_version: 3,
      identifiers: [...held, { identifier_type: 'PHONE', value: phone }],
    });
    expect(await codeOf(await post(of('0700 000 101')))).toEqual([422, 'member.change_empty']);
    const refused = await post(of('07'));
    expect(await refused.json()).toMatchObject({
      code: 'member.identifier_invalid',
      violations: [{ field: 'identifiers[4]' }],
    });
    const { id } = (await (await post(of('0700 000 199'))).json()) as { id: string };
    const change = (await (await request.get(api(`${OF}/${id}`), { headers })).json()) as {
      values: { identifiers: { old: unknown[]; new: unknown[]; changed_fields: string[] } };
    };
    expect(change.values.identifiers.changed_fields).toEqual(['phone.value']);
    expect(change.values.identifiers.new).toContainEqual({
      identifier_type: 'PHONE',
      value: '+254700000199',
      expires_on: null,
      changed: true,
    });
  });

  test('keeps the entries a proposal names, and says what an approval still needs', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'members', null);
    const post = (data: Record<string, unknown>) =>
      request.post(api(OF), { headers: { ...headers, 'Idempotency-Key': randomUUID() }, data });
    const listed = (await (
      await request.get(api(`/members/${MEMBER_IDS.recorded}/identifiers`), { headers })
    ).json()) as { identifiers: { id: string; identifier_type: string }[] };
    const kept = listed.identifiers
      .filter(({ identifier_type: type }) => type !== 'PHONE')
      .map(({ id }) => id);
    const body = { row_version: 3, identifiers: phone('0700 000 199') };
    const unknown = await post({ ...body, kept_identifier_ids: [randomUUID()] });
    expect(await unknown.json()).toMatchObject({
      code: 'member.kept_entry_unknown',
      violations: [{ field: 'kept_identifier_ids[0]' }],
    });
    const proposed = (await (await post({ ...body, kept_identifier_ids: kept })).json()) as {
      id: string;
    };
    const change = (await (await request.get(api(`${OF}/${proposed.id}`), { headers })).json()) as {
      values: { identifiers: { changed_fields: string[]; new: unknown[] } };
      readiness: { requirements: { item: string }[]; blocked_by: string[] };
    };
    expect(change.values.identifiers.changed_fields).toEqual(['phone.value']);
    expect(change.values.identifiers.new).toHaveLength(kept.length + 1);
    expect(change.readiness.requirements.map(({ item }) => item)).toEqual(['SIGNED_FORM']);
    expect(change.readiness.blocked_by).toEqual([]);
  });
});
