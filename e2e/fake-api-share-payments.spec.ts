import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  IDS,
  MEMBER_IDS,
  SHARE_ACCOUNT_IDS,
  SHARE_IDS,
  type ScenarioName,
} from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

async function officer(
  request: APIRequestContext,
  scenario: ScenarioName = 'share-payments',
  branchId: string | null = IDS.headOffice,
) {
  const headers = await contextFor(request, scenario, branchId);
  const send = async (method: 'POST' | 'PUT', path: string, data: object) => {
    const response = await request.fetch(api(path), {
      method,
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data,
    });
    return { status: response.status(), body: (await response.json()) as Record<string, unknown> };
  };
  const pay = (more: object = {}) =>
    send('POST', '/share-contributions', {
      member_id: MEMBER_IDS.recorded,
      share_product_id: SHARE_IDS.ordinary,
      amount: '1000.00',
      receipt_number: 'RCT-000300',
      ...more,
    });
  return { send, pay };
}

test.describe('fake API share payments (platform #554, #555, #564)', () => {
  test('replays a receipt, and refuses it for another amount or once reversed', async ({
    request,
  }) => {
    const { pay } = await officer(request);
    const first = await pay();
    expect(first).toMatchObject({
      status: 201,
      body: { movement_type: 'CONTRIBUTION', source_reference: 'officer:RCT-000300' },
    });
    expect((await pay()).body.id).toBe(first.body.id);
    expect((await pay({ amount: '900.00' })).body.code).toBe('accounting.posting_request_conflict');
    expect((await pay({ receipt_number: 'RCT-000131' })).body.code).toBe(
      'shares.contribution_reversed',
    );
  });

  test('takes every amount in whole cents, and no smaller part', async ({ request }) => {
    const { pay } = await officer(request);
    for (const [index, amount] of ['10.12', '10.13', '1.10', '10.1300'].entries()) {
      const paid = await pay({ amount, receipt_number: `RCT-00040${String(index)}` });
      expect(paid.status, amount).toBe(201);
    }
    expect((await pay({ amount: '10.123' })).body.code).toBe('shares.amount_invalid');
    expect((await pay({ amount: '0.00' })).status).toBe(400);
  });

  test('refuses who and what cannot be paid for', async ({ request }) => {
    const { pay } = await officer(request);
    expect((await pay({ receipt_number: 'RCT 1' })).status).toBe(400);
    expect((await pay({ member_id: MEMBER_IDS.exited })).body.code).toBe(
      'shares.member_not_eligible',
    );
    expect((await pay({ share_product_id: SHARE_IDS.school })).body.code).toBe(
      'shares.product_not_in_force',
    );
    expect((await pay({ member_id: MEMBER_IDS.westlands })).body.code).toBe(
      'accounting.context_mismatch',
    );
    const reader = await officer(request, 'share-accounts');
    expect((await reader.pay()).status).toBe(403);
  });

  test('reverses once, never by the person who paid it in', async ({ request }) => {
    const { pay, send } = await officer(request);
    const own = (await pay()).body.id as string;
    const reverse = (id: string) =>
      send('POST', `/share-movements/${id}/reversals`, { reason: 'Wrong member' });
    expect((await reverse(own)).body.code).toBe('accounting.journal_self_reversal');
    const payment = '5b100000-0000-4000-8000-000000000002';
    expect(await reverse(payment)).toMatchObject({ status: 201, body: { status: 'APPROVED' } });
    expect((await reverse(payment)).body.code).toBe('shares.movement_already_reversed');
  });

  test('waits for a second person, unless the society turned that off', async ({ request }) => {
    const { send } = await officer(request, 'share-payments-second-person');
    const payment = '5b100000-0000-4000-8000-000000000002';
    expect(
      await send('POST', `/share-movements/${payment}/reversals`, { reason: 'Wrong member' }),
    ).toMatchObject({ status: 201, body: { status: 'PENDING' } });
  });

  test('chooses where dividends go, and goes back to the by-laws', async ({ request }) => {
    const { send } = await officer(request);
    const choose = (id: string, route: string | null) =>
      send('PUT', `/share-accounts/${id}/dividend-payout-route`, { route });
    expect((await choose(SHARE_ACCOUNT_IDS.recorded, 'CASH')).body.dividend_payout_route).toBe(
      'CASH',
    );
    expect((await choose(SHARE_ACCOUNT_IDS.recorded, null)).body.dividend_payout_route).toBeNull();
    expect((await choose(SHARE_ACCOUNT_IDS.recorded, 'BANK')).status).toBe(400);
    expect((await choose(SHARE_ACCOUNT_IDS.exited, 'CASH')).body.code).toBe(
      'shares.account_closed',
    );
  });
});
