import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { APPLICATION_IDS, IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

interface Body {
  code: string;
  status: string;
  loan_id: string;
  application: { row_version: number; status: string };
  [field: string]: unknown;
}

async function client(request: APIRequestContext, branchId: string | null = IDS.headOffice) {
  const headers = await contextFor(request, 'loan-payouts', branchId);
  const get = async (path: string) => {
    const response = await request.get(api(path), { headers });
    return (await response.json()) as Body;
  };
  const versionOf = async (id: string) =>
    (await get(`/loan-applications/${id}`)).application.row_version;
  const sent = async (path: string, more: object) => {
    const response = await request.post(api(path), {
      ...more,
      headers: {
        ...headers,
        ...(more as { headers?: object }).headers,
        'Idempotency-Key': randomUUID(),
      },
    });
    return { status: response.status(), body: (await response.json()) as Body };
  };
  return {
    get,
    sign: async (id: string, signers: readonly string[] = []) =>
      await sent(
        `/loan-applications/${id}/acceptance?row_version=${await versionOf(id)}${signers.map((signer) => `&signed_by=${signer}`).join('')}`,
        { headers: { 'Content-Type': 'application/pdf' }, data: Buffer.from('%PDF-1.4 signed') },
      ),
    pay: async (id: string, given: Record<string, unknown>) =>
      await sent(`/loan-applications/${id}/payouts`, {
        data: { row_version: await versionOf(id), ...given },
      }),
  };
}

test.describe('signing and paying out loans on the fake API', () => {
  test('a group signs by its mandate, and an individual names nobody', async ({ request }) => {
    const { get, sign } = await client(request);
    const { group, offered } = APPLICATION_IDS;
    expect((await sign(group)).body.code).toBe('lending.signatories_invalid');
    expect((await sign(group, [MEMBER_IDS.recorded, MEMBER_IDS.suspended])).body.code).toBe(
      'lending.signatories_invalid',
    );
    expect(await sign(group, [MEMBER_IDS.recorded, MEMBER_IDS.esther])).toMatchObject({
      ...{ status: 200, body: { status: 'ACCEPTED' } },
    });
    expect((await sign(offered, [MEMBER_IDS.recorded])).status).toBe(422);
    expect((await sign(offered)).status).toBe(200);
    expect((await sign(offered)).body.code).toBe('lending.application_wrong_state');
    expect(await get(`/loan-applications/${offered}/offer`)).toMatchObject({
      ...{ approved_amount: '30000.00', net_payout: '29550.00', expires_on: '17-09-2026' },
    });
  });

  test('a payout keeps the charges back and starts the loan', async ({ request }) => {
    const { get, pay } = await client(request);
    const id = APPLICATION_IDS.accepted;
    expect(await get(`/loan-applications/${id}/payout-outlook`)).toMatchObject({
      ...{ amount: '20000.00', net: '19700.00', parts_allowed: false, payer_bar: null },
    });
    expect((await pay(id, { channel: 'CASH' })).status).toBe(400);
    expect((await pay(id, { channel: 'BANK', amount: '5000' })).body.code).toBe(
      'lending.tranches_not_allowed',
    );
    const { status, body } = await pay(id, { channel: 'BANK' });
    expect(status).toBe(201);
    expect(await get(`/loans/${body.loan_id}`)).toMatchObject({
      ...{ loan_application_id: id, status: 'ACTIVE', approved_principal: '20000.00' },
    });
    expect((await pay(id, { channel: 'BANK' })).body.code).toBe('lending.loan_fully_paid_out');
  });

  test('a part is added to the loan, without charges', async ({ request }) => {
    const { get, pay } = await client(request);
    const id = APPLICATION_IDS.inParts;
    expect(await get(`/loan-applications/${id}/payout-outlook?amount=15000`)).toMatchObject({
      ...{ available: '40000.00', net: '15000.00', charges: [], parts_allowed: true },
    });
    const { body } = await pay(id, { channel: 'SAVINGS', amount: '15000' });
    expect(await get(`/loans/${body.loan_id}`)).toMatchObject({
      owed: { principal: '35000.00' },
      schedule_version: 2,
    });
  });

  test('nobody pays out what they approved, or from another branch', async ({ request }) => {
    const { pay, get } = await client(request);
    const id = APPLICATION_IDS.approvedByJane;
    expect(await get(`/loan-applications/${id}/payout-outlook`)).toMatchObject({
      payer_bar: 'APPROVED_LAST',
    });
    expect((await pay(id, { channel: 'BANK' })).body.code).toBe('lending.payer_approved_loan');
    const elsewhere = await client(request, IDS.westlands);
    expect((await elsewhere.pay(APPLICATION_IDS.accepted, { channel: 'BANK' })).body.code).toBe(
      'accounting.context_mismatch',
    );
  });
});
