import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  DEPOSIT_ACCOUNT_IDS,
  IDS,
  LEAVING_IDS,
  LOAN_ACCOUNT_IDS,
  SHARE_ACCOUNT_IDS,
  SHARE_REQUEST_IDS,
  type ScenarioName,
} from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

type Body = Record<string, unknown> & { code: string };

async function client(
  request: APIRequestContext,
  scenario: ScenarioName = 'loan-offsets',
  branchId: string | null = IDS.headOffice,
) {
  const headers = await contextFor(request, scenario, branchId);
  const get = async (path: string) =>
    (await (await request.get(api(path), { headers })).json()) as Body;
  const post = async (path: string, data: object = {}) => {
    const response = await request.post(api(path), {
      data,
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
    });
    return { status: response.status(), body: (await response.json()) as Body };
  };
  const ask = (loanId: string, data: object) =>
    post(`/loans/${loanId}/offsets`, {
      ...{ payer: 'DEPOSITS', amount: '1000', notice_given_on: '03-08-2026', reason: 'Late' },
      ...data,
    });
  const approve = (loanId: string, id: string) => post(`/loans/${loanId}/offsets/${id}/approve`);
  return { get, ask, approve };
}
const { running, late } = LOAN_ACCOUNT_IDS;
const BOSA = `/deposits/bosa-accounts/${DEPOSIT_ACCOUNT_IDS.deposits}`;
const principal = (loan: Body) => Number((loan.owed as { principal: string }).principal);

test.describe('loans paid from deposits and shares on the fake API', () => {
  test('approving moves the loan and the account together, once', async ({ request }) => {
    const { get, approve } = await client(request);
    const [loan, account] = [await get(`/loans/${running}`), await get(BOSA)];
    expect((await approve(running, LEAVING_IDS.toDecide)).status).toBe(200);
    const [after, left] = [await get(`/loans/${running}`), await get(BOSA)];
    expect(principal(after)).toBeLessThan(principal(loan));
    expect(Number(account.balance) - Number(left.balance)).toBeCloseTo(12_000);
    // What was kept for the loan is let go by as much, so what is free stays.
    expect(left.available_balance).toBe(account.available_balance);
    expect((await approve(running, LEAVING_IDS.toDecide)).body.code).toBe(
      'deposits.offset_not_pending',
    );
  });

  test('approving needs another person, the loan it names and its branch', async ({ request }) => {
    const { approve } = await client(request);
    expect((await approve(running, LEAVING_IDS.own)).body.code).toBe(
      'deposits.offset_self_decision',
    );
    expect((await approve(late, LEAVING_IDS.toDecide)).body.code).toBe(
      'lending.offset_not_waiting',
    );
    const elsewhere = await client(request, 'loan-offsets', IDS.westlands);
    expect((await elsewhere.approve(running, LEAVING_IDS.toDecide)).body.code).toBe(
      'accounting.context_mismatch',
    );
    const alone = await client(request, 'loan-offsets-self-approval');
    expect((await alone.approve(running, LEAVING_IDS.own)).status).toBe(200);
  });

  test('asks only for what the borrower has, one at a time for an account', async ({ request }) => {
    const { ask, approve } = await client(request);
    const code = async (loanId: string, data: object) => (await ask(loanId, data)).body.code;
    const { deposits, schoolFees, fixed, child } = DEPOSIT_ACCOUNT_IDS;
    expect(await code(running, { account_id: deposits })).toBe('deposits.offset_already_requested');
    expect(await code(running, { account_id: child })).toBe('lending.offset_invalid');
    expect(await code(running, { account_id: fixed })).toBe('deposits.term_running');
    expect(await code(running, { account_id: schoolFees, amount: '99999999' })).toMatch(
      /^lending\.loan_movement_exceeds_balance$/,
    );
    const asked = await ask(running, { account_id: schoolFees, notice_given_on: '01-09-2026' });
    expect(asked.status).toBe(201);
    expect((await approve(running, asked.body.offset_id as string)).body.code).toMatch(
      /offset_(self_decision|notice_running)/,
    );
  });

  test('shares need a kind and officers, and pay once approved', async ({ request }) => {
    const { get, ask, approve } = await client(request);
    const shares = { payer: 'SHARES', account_id: SHARE_ACCOUNT_IDS.daudi };
    expect((await ask(late, shares)).body.code).toBe('lending.offset_invalid');
    const leaving = { share_offset_kind: 'EXIT_NETTING', approving_officers: [IDS.checker] };
    expect((await ask(late, { ...shares, ...leaving })).status).toBe(201);
    const own = { payer: 'SHARES', account_id: SHARE_ACCOUNT_IDS.recorded, ...leaving };
    expect((await ask(running, own)).body.code).toBe('shares.offset_member_not_leaving');
    const before = await get(`/loans/${late}`);
    expect((await approve(late, SHARE_REQUEST_IDS.offset)).status).toBe(200);
    expect(principal(await get(`/loans/${late}`))).toBeLessThan(principal(before));
  });
});
