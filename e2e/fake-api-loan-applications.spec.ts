import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  APPLICATION_IDS,
  APPLICATION_PAPER_ID,
  IDS,
  LOAN_IDS,
  MEMBER_IDS,
  type ScenarioName,
} from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

type Body = Record<string, unknown> & {
  items: Record<string, unknown>[];
  application: Record<string, unknown>;
  stages: Record<string, unknown>[];
};

async function client(request: APIRequestContext, scenario: ScenarioName = 'loan-applications') {
  const headers = await contextFor(request, scenario, null);
  const url = (path: string) => api(`/loan-applications${path}`);
  const answer = async (response: Awaited<ReturnType<typeof request.get>>) => ({
    status: response.status(),
    body: (await response.json()) as Body,
  });
  const keyed = () => ({ ...headers, 'Idempotency-Key': randomUUID() });
  return {
    get: async (path: string) => answer(await request.get(url(path), { headers })),
    post: async (path: string, data: unknown) =>
      answer(await request.post(url(path), { headers: keyed(), data })),
    put: async (path: string, data: unknown) =>
      answer(await request.put(url(path), { headers: keyed(), data })),
    file: async (path: string, contentType: string, text: string) =>
      answer(
        await request.post(url(path), {
          headers: { ...keyed(), 'Content-Type': contentType },
          data: Buffer.from(text),
        }),
      ),
  };
}
const numbers = ({ body }: { body: Body }) => body.items.map((item) => item.application_number);

const ANSWERS = {
  ...{ amount: '50000', instalments: 12, purpose: 'School fees', economic_sector: 'EDUCATION' },
  ...{ insider_declared: false, credit_consent: true },
};

test.describe('fake API loan applications (platform #608)', () => {
  test('lists them the newest first, and narrows them', async ({ request }) => {
    const { get } = await client(request);
    expect(numbers(await get(''))).toEqual([108, 107, 106, 105, 104, 103, 102, 101]);
    expect(numbers(await get('?status=IN_REVIEW'))).toEqual([105, 104, 103]);
    expect(numbers(await get('?open_stage=COMMITTEE'))).toEqual([105]);
    expect(numbers(await get('?overdue=true'))).toEqual([103]);
    expect(numbers(await get(`?member_id=${MEMBER_IDS.esther}`))).toEqual([107, 104, 103]);
    expect(numbers(await get(`?branch_id=${IDS.westlands}`))).toEqual([105]);
    expect((await get('?status=LATE')).status).toBe(400);
    expect((await get(`/${randomUUID()}`)).status).toBe(404);
  });

  test('tells what waits for a person, never what they wrote down', async ({ request }) => {
    const { get } = await client(request);
    // The most urgent first; 104 is their own.
    expect(numbers(await get('?waiting_for_me=true'))).toEqual([103, 105]);
    const reader = await client(request, 'loan-applications-reader');
    expect(numbers(await reader.get('?waiting_for_me=true'))).toEqual([]);
  });

  test('keeps what an applicant earns from a reader, and from everybody the other branches', async ({
    request,
  }) => {
    const reader = await client(request, 'loan-applications-reader');
    expect((await reader.get(`/${APPLICATION_IDS.overdue}`)).status).toBe(200);
    expect((await reader.get(`/${APPLICATION_IDS.overdue}/finances`)).status).toBe(403);
    expect((await reader.get(`/${APPLICATION_IDS.overdue}/appraisal`)).status).toBe(403);
    const scoped = await client(request, 'loan-applications-branch-scoped');
    expect(numbers(await scoped.get(''))).not.toContain(105);
    expect((await scoped.get(`/${APPLICATION_IDS.westlands}`)).status).toBe(403);
  });

  test('writes one down, changes it and sends it along the product’s route', async ({
    request,
  }) => {
    const { get, post, put } = await client(request);
    const started = await post('', {
      ...{ member_id: MEMBER_IDS.recorded, loan_product_id: LOAN_IDS.normal, kind: 'NEW' },
      answers: {
        ...ANSWERS,
        insider_declared: null,
        finances: { monthly_income: '78000', other_loans: [] },
      },
    });
    expect(started).toMatchObject({ status: 201, body: { status: 'DRAFT', row_version: 0 } });
    const path = `/${String(started.body.id)}`;
    expect(await post(`${path}/submit`, { row_version: 0 })).toMatchObject({
      status: 422,
      body: { code: 'lending.application_incomplete' },
    });
    expect((await put(path, { row_version: 3, answers: ANSWERS })).body.code).toBe(
      'lending.application_stale',
    );
    expect((await put(path, { row_version: 0, answers: ANSWERS })).status).toBe(200);
    // The income was left out of the change, so it stays.
    expect((await get(`${path}/finances`)).body).toMatchObject({
      monthly_income: '78000.00',
      other_loans: [],
    });
    expect((await post(`${path}/submit`, { row_version: 1 })).body.status).toBe('IN_REVIEW');
    const { application, stages } = (await get(path)).body;
    expect(application).toMatchObject({
      ...{ application_number: 109, round: 1, submitted_on: '07-09-2026' },
      decide_by: '21-09-2026',
    });
    expect(stages.map(({ stage_type: type, status }) => [type, status])).toEqual([
      ['APPRAISAL', 'OPEN'],
      ['EMPLOYER_CONFIRMATION', 'WAITING'],
      ['APPROVAL', 'WAITING'],
    ]);
    expect(
      await post(`${path}/withdraw`, { row_version: 2, reason: 'Found the money' }),
    ).toMatchObject({ status: 200, body: { status: 'WITHDRAWN' } });
  });

  test('refuses what the product does not lend, and somebody else’s draft', async ({ request }) => {
    const { post, put } = await client(request);
    const ask = { member_id: MEMBER_IDS.recorded, loan_product_id: LOAN_IDS.normal };
    expect(
      (await post('', { ...ask, answers: { ...ANSWERS, instalments: 48 } })).body,
    ).toMatchObject({ code: 'lending.application_invalid' });
    expect(
      (await put(`/${APPLICATION_IDS.sentBack}`, { row_version: 1, answers: ANSWERS })).body.code,
    ).toBe('lending.application_not_captor');
  });

  test('checks the loan against the rules and the law', async ({ request }) => {
    const { get } = await client(request);
    const { body } = await get(`/${APPLICATION_IDS.overdue}/appraisal`);
    expect(body).toMatchObject({ provisional: true, currency_code: 'KES' });
    expect((body.findings as { rule: string }[]).map(({ rule }) => rule)).toEqual([
      ...['DEPOSIT_MULTIPLE', 'NET_PAY', 'TENURE', 'SINGLE_BORROWER', 'IN_DEFAULT'],
    ]);
    expect((await get(`/${APPLICATION_IDS.offered}/appraisal`)).status).toBe(409);
    expect((await get(`/${APPLICATION_IDS.sentBack}/security`)).body).toMatchObject({
      met: false,
      security: [{ kind: 'GUARANTORS', state: 'NOT_AVAILABLE' }],
    });
  });

  test('takes papers and gives them back', async ({ request }) => {
    const { get, post, file } = await client(request);
    const path = `/${APPLICATION_IDS.draft}/documents`;
    expect(
      (await file(`${path}/PROOF_OF_INCOME?row_version=0`, 'application/pdf', 'no pdf')).body.code,
    ).toBe('document_store.content_mismatch');
    const added = await file(
      `${path}/PROOF_OF_INCOME?row_version=0`,
      'application/pdf',
      '%PDF-1.4 payslip',
    );
    expect(added.status).toBe(201);
    expect((await get(path)).body).toMatchObject({
      ...{ row_version: 1, may_open: true },
      documents: [{ document_type: 'APPLICATION_FORM' }, { document_type: 'PROOF_OF_INCOME' }],
    });
    expect((await post(`${path}/${APPLICATION_PAPER_ID}/remove`, { row_version: 1 })).status).toBe(
      200,
    );
    expect(((await get(path)).body.documents as unknown[]).length).toBe(1);
    expect(
      (
        await file(
          `/${APPLICATION_IDS.own}/documents/AGREEMENT?row_version=1`,
          'application/pdf',
          '%PDF-1.4',
        )
      ).body.code,
    ).toBe('lending.document_type_not_allowed');
  });
});
