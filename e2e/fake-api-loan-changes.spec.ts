import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { APPLICATION_IDS, IDS, LOAN_ACCOUNT_IDS, LOAN_IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

interface Body {
  code: string;
  status: string;
  loan_id: string;
  member_id: string;
  application: { row_version: number };
  [field: string]: unknown;
}

async function client(request: APIRequestContext, branchId: string | null = IDS.headOffice) {
  const headers = await contextFor(request, 'loan-changes', branchId);
  const get = async (path: string) =>
    (await (await request.get(api(path), { headers })).json()) as Body;
  const post = async (path: string, data: object) => {
    const response = await request.post(api(path), {
      data,
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
    });
    return { status: response.status(), body: (await response.json()) as Body };
  };
  const ask = async (loanId: string, kind: string, more: object = {}) =>
    await post('/loan-applications', {
      member_id: (await get(`/loans/${loanId}`)).member_id,
      loan_product_id: LOAN_IDS.normal,
      answers: { amount: '90000', instalments: 24, purpose: 'Fees' },
      ...{ kind, changes_loan_id: loanId },
      ...more,
    });
  const start = async (id: string) =>
    await post(`/loan-applications/${id}/new-schedule`, {
      row_version: (await get(`/loan-applications/${id}`)).application.row_version,
    });
  return { get, post, ask, start };
}

test.describe('changing running loans on the fake API', () => {
  test('a change names a running loan, and one is asked for at a time', async ({ request }) => {
    const { ask } = await client(request);
    const { running } = LOAN_ACCOUNT_IDS;
    expect((await ask(running, 'NEW')).status).toBe(422);
    expect(
      (await ask(running, 'RESCHEDULE', { loan_product_id: LOAN_IDS.emergency })).body.code,
    ).toBe('lending.changed_loan_invalid');
    expect((await ask(running, 'TOP_UP')).status).toBe(201);
    expect((await ask(running, 'RESCHEDULE')).body.code).toBe('lending.loan_change_pending');
  });

  test('a late loan fails the check of the loan that would clear it', async ({ request }) => {
    const { get, post, ask } = await client(request);
    const waits = `/loan-applications/${APPLICATION_IDS.toStart}`;
    await post(`${waits}/withdraw`, {
      row_version: (await get(waits)).application.row_version,
      reason: 'They want more money instead.',
    });
    const inDefault = async (kind: string) => {
      const { status, body } = await ask(LOAN_ACCOUNT_IDS.late, kind);
      expect(status).toBe(201);
      const found = await get(`/loan-applications/${body.id as string}/appraisal`);
      return (found.figures as { in_default: boolean }).in_default;
    };
    expect(await inDefault('TOP_UP')).toBe(true);
  });

  test('new payments start once, and keep the earlier ones', async ({ request }) => {
    const { get, start } = await client(request);
    const { status, body } = await start(APPLICATION_IDS.toStart);
    expect(status).toBe(200);
    expect(body).toMatchObject({ status: 'DISBURSED', loan_id: LOAN_ACCOUNT_IDS.late });
    const loan = await get(`/loans/${LOAN_ACCOUNT_IDS.late}`);
    expect(loan).toMatchObject({ days_past_due: 0, schedule_version: 2 });
    expect((await start(APPLICATION_IDS.toStart)).body.code).toBe(
      'lending.application_wrong_state',
    );
  });

  test('nobody starts what they approved, from another branch, or a loan for money', async ({
    request,
  }) => {
    const { start } = await client(request);
    expect((await start(APPLICATION_IDS.startByOther)).body.code).toBe(
      'lending.payer_approved_loan',
    );
    expect((await start(APPLICATION_IDS.topUp)).body.code).toBe('lending.application_wrong_kind');
    const elsewhere = await client(request, IDS.westlands);
    expect((await elsewhere.start(APPLICATION_IDS.toStart)).body.code).toBe(
      'accounting.context_mismatch',
    );
  });
});
