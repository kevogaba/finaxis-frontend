import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { IDS, IMPORT_IDS, MEMBER_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const codeOf = async (response: APIResponse) => [
  response.status(),
  ((await response.json()) as { code?: string }).code,
];
interface Detail {
  batch: { id: string; status: string; row_version: number; [field: string]: unknown };
  highest_legacy_number: number | null;
  next_member_number: number;
}
const GOOD = '#a note\r\nMEMBER,5001\r\nIDENTIFIER,5001,PHONE,+254700000501\r\nMEMBER,5002\r\n';

async function client(request: APIRequestContext, scenario: ScenarioName = 'members-imports') {
  const headers = await contextFor(request, scenario, IDS.headOffice);
  const upload = (data: string | Buffer, type = 'text/csv', key: string = randomUUID()) =>
    request.post(api('/member-imports'), {
      headers: { ...headers, 'Content-Type': type, 'Idempotency-Key': key },
      data,
    });
  const get = (path: string) => request.get(api(`/member-imports${path}`), { headers });
  const detail = async (id: string) => (await (await get(`/${id}`)).json()) as Detail;
  const act = (id: string, verb: string, data: unknown) =>
    request.post(api(`/member-imports/${id}/${verb}`), {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data,
    });
  return { upload, get, detail, act };
}

test.describe('fake API member imports (platform #549)', () => {
  test('checks an uploaded file after the answer', async ({ request }) => {
    const { upload, get, detail } = await client(request);
    const key = randomUUID();
    const answer = await upload(GOOD, 'text/csv', key);
    expect(answer.status()).toBe(201);
    const { id, status } = (await answer.json()) as { id: string; status: string };
    expect(status).toBe('VALIDATING');
    expect(((await (await upload(GOOD, 'text/csv', key)).json()) as { id: string }).id).toBe(id);
    expect(await codeOf(await get(`/${id}/report`))).toEqual([409, 'member.import_not_validated']);
    expect(await codeOf(await upload(GOOD))).toEqual([409, 'member.import_already_open']);

    expect((await detail(id)).batch).toMatchObject({ status: 'VALIDATING', member_count: 0 });
    expect(await detail(id)).toMatchObject({
      batch: {
        status: 'PENDING',
        row_count: 3,
        member_count: 2,
        error_count: 0,
        warning_count: 1,
        flagged_count: 1,
        row_version: 1,
      },
      highest_legacy_number: 5002,
    });
    const report = await get(`/${id}/report`);
    expect(report.headers()['content-type']).toContain('text/csv');
    expect(await report.text()).toBe('line,severity,code,column\r\n4,WARNING,phone_missing,\r\n');
  });

  test('says what is wrong with a file, the errors first', async ({ request }) => {
    const { upload, get, detail } = await client(request);
    const { id } = (await (
      await upload('MEMBER,7001\nMEMBER,7001\nPERSON,1\nADDRESS,8,HOME\nMEMBER,\n')
    ).json()) as { id: string };
    await detail(id);
    expect((await detail(id)).batch).toMatchObject({ status: 'INVALID', error_count: 4 });
    expect((await (await get(`/${id}/report`)).text()).split('\r\n').slice(1, 6)).toEqual([
      '2,ERROR,member_number_repeated,member_number',
      '3,ERROR,unknown_record_type,',
      '4,ERROR,member_not_in_file,member_number',
      '5,ERROR,required,member_number',
      '2,WARNING,phone_missing,',
    ]);
    // An invalid one is closed, so another file can follow.
    expect((await upload(GOOD)).status()).toBe(201);
  });

  test('takes text alone, and only as CSV', async ({ request }) => {
    const { upload } = await client(request);
    expect(await codeOf(await upload(GOOD, 'application/vnd.ms-excel'))).toEqual([
      415,
      'unsupported_media_type',
    ]);
    expect(await codeOf(await upload(''))).toEqual([422, 'document_store.empty']);
    expect(await codeOf(await upload(Buffer.from([0x50, 0x4b, 0xff, 0x00])))).toEqual([
      422,
      'document_store.content_mismatch',
    ]);
  });

  test('lists the imports, the newest first, and gives the layout', async ({ request }) => {
    const { get } = await client(request);
    const ids = async (query: string) =>
      ((await (await get(query)).json()) as { items: { id: string }[] }).items.map(({ id }) => id);
    expect(await ids('?page=0&size=20')).toEqual([IMPORT_IDS.invalid, IMPORT_IDS.applied]);
    expect(await ids('?status=APPLIED')).toEqual([IMPORT_IDS.applied]);
    expect(await codeOf(await get('?status=NO'))).toEqual([400, 'invalid_parameter']);
    expect(await (await get('/template')).text()).toContain('#IDENTIFIER,member_number,');
    expect(await codeOf(await get(`/${MEMBER_IDS.recorded}`))).toEqual([404, 'resource_not_found']);
  });

  test('is read with either permission, and uploaded with its own', async ({ request }) => {
    const denied = await client(request, 'members-denied');
    expect(await codeOf(await denied.get(''))).toEqual([403, 'forbidden']);
    expect(await codeOf(await denied.upload(GOOD))).toEqual([403, 'forbidden']);
    const checker = await client(request, 'members-imports-checker');
    expect((await checker.get('')).status()).toBe(200);
    expect(await codeOf(await checker.upload(GOOD))).toEqual([403, 'forbidden']);
  });

  test('is decided by a second person, then applied', async ({ request }) => {
    const { act, upload, detail } = await client(request, 'members-imports-open');
    expect(await codeOf(await act(IMPORT_IDS.pending, 'withdraw', { row_version: 1 }))).toEqual([
      403,
      'member.import_not_author',
    ]);
    expect(await codeOf(await act(IMPORT_IDS.pending, 'approve', { row_version: 0 }))).toEqual([
      409,
      'member.import_stale',
    ]);
    const approved = await act(IMPORT_IDS.pending, 'approve', { row_version: 1 });
    expect(await approved.json()).toMatchObject({ status: 'APPROVED', row_version: 2 });
    expect((await detail(IMPORT_IDS.pending)).batch.status).toBe('APPROVED');
    expect((await detail(IMPORT_IDS.pending)).batch).toMatchObject({
      status: 'APPLIED',
      decided_by: IDS.jane,
      failure_code: null,
    });
    expect(await codeOf(await act(IMPORT_IDS.pending, 'approve', { row_version: 3 }))).toEqual([
      409,
      'member.import_not_open',
    ]);
    const { id: own } = (await (await upload(GOOD)).json()) as { id: string };
    await detail(own);
    expect(await codeOf(await act(own, 'approve', { row_version: 1 }))).toEqual([
      403,
      'member.import_checker_is_author',
    ]);
    expect(await (await act(own, 'withdraw', { row_version: 1 })).json()).toMatchObject({
      status: 'WITHDRAWN',
    });
  });

  test('is rejected with a reason', async ({ request }) => {
    const { act, detail } = await client(request, 'members-imports-open');
    expect((await act(IMPORT_IDS.pending, 'reject', { row_version: 1 })).status()).toBe(400);
    await act(IMPORT_IDS.pending, 'reject', { row_version: 1, reason: 'The wrong file.' });
    expect((await detail(IMPORT_IDS.pending)).batch).toMatchObject({
      status: 'REJECTED',
      decision_reason: 'The wrong file.',
    });
  });
});
