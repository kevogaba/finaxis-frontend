import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  IDS,
  MEMBER_IDS,
  SHARE_ACCOUNT_IDS,
  SHARE_REQUEST_IDS,
  type ScenarioName,
} from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

async function officer(
  request: APIRequestContext,
  scenario: ScenarioName = 'share-requests',
  branchId: string | null = IDS.headOffice,
) {
  const headers = await contextFor(request, scenario, branchId);
  const read = async (path: string) => {
    const response = await request.get(api(path), { headers });
    return { status: response.status(), body: (await response.json()) as Record<string, unknown> };
  };
  const send = async (path: string, data: object = {}) => {
    const response = await request.post(api(path), {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data,
    });
    return { status: response.status(), body: (await response.json()) as Record<string, unknown> };
  };
  return { read, send };
}

const MINUTE = { committee_minute_reference: 'MC/4', committee_met_on: '04-09-2026' };

test.describe('fake API share requests (platform #554, #556, #558)', () => {
  test('moves the shares once, on a second person’s approval', async ({ request }) => {
    const { read, send } = await officer(request);
    const path = `/share-transfers/${SHARE_REQUEST_IDS.transfer}`;
    expect(await send(`${path}/approve`, MINUTE)).toMatchObject({
      status: 200,
      body: { status: 'APPROVED', to_account_id: SHARE_ACCOUNT_IDS.daudi, self_approved: false },
    });
    expect((await send(`${path}/approve`, MINUTE)).body.code).toBe('shares.transfer_not_pending');
    expect((await read(`/share-accounts/${SHARE_ACCOUNT_IDS.daudi}`)).body.paid_amount).toBe(
      '24000.00',
    );
    const own = `/share-transfers/${SHARE_REQUEST_IDS.ownTransfer}`;
    expect((await send(`${own}/approve`, MINUTE)).body.code).toBe('shares.transfer_self_decision');
    expect((await send(`${own}/reject`, { reason: 'No' })).body.code).toBe(
      'shares.transfer_self_decision',
    );
  });

  test('refuses what a transfer may not do', async ({ request }) => {
    const { send } = await officer(request);
    const ask = (more: object) =>
      send('/share-transfers', {
        from_account_id: SHARE_ACCOUNT_IDS.recorded,
        to_member_id: MEMBER_IDS.daudi,
        amount: '100.00',
        reason: 'Asked in writing',
        ...more,
      });
    expect((await ask({})).status).toBe(201);
    expect((await ask({ to_member_id: MEMBER_IDS.recorded })).body.code).toBe(
      'shares.transfer_to_self',
    );
    expect((await ask({ to_member_id: MEMBER_IDS.exited })).body.code).toBe(
      'shares.transferee_not_active',
    );
    expect((await ask({ amount: '900000' })).body.code).toBe('shares.transfer_exceeds_balance');
    expect(
      (await send(`/share-transfers/${SHARE_REQUEST_IDS.toApplicant}/approve`, MINUTE)).body.code,
    ).toBe('shares.transferee_not_active');
  });

  test('lists one status, and has no route that approves an offset', async ({ request }) => {
    const { read, send } = await officer(request);
    const listed = await read('/share-transfers?status=REJECTED');
    expect(listed.body.items).toHaveLength(1);
    expect((await read('/share-transfers?status=DONE')).status).toBe(400);
    const offset = `/share-offsets/${SHARE_REQUEST_IDS.offset}`;
    expect((await send(`${offset}/approve`)).status).toBe(404);
    expect((await send(`${offset}/withdraw`)).body.code).toBe('shares.offset_not_requester');
    const reader = await officer(request, 'share-requests-reader');
    expect((await reader.send(`${offset}/reject`, { reason: 'No' })).status).toBe(403);
  });
});
