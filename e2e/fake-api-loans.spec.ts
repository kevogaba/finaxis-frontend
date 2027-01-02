import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  IDS,
  LOAN_ACCOUNT_IDS,
  LOAN_IDS,
  MEMBER_IDS,
  seedScenario,
  type ScenarioName,
} from './fake-api/scenarios.mts';
import { repay, undoRepayment } from './fake-api/routes/loan-offsets.mts';
import { clearanceOf, positionOf } from './fake-api/routes/loans.mts';
import { api, contextFor } from './support/fake-api';

type Body = Record<string, unknown> & { items: Record<string, unknown>[] };

async function reader(request: APIRequestContext, scenario: ScenarioName = 'loan-accounts') {
  const headers = await contextFor(request, scenario, null);
  return async (path: string) => {
    const response = await request.get(api(`/loans${path}`), { headers });
    return { status: response.status(), body: (await response.json()) as Body };
  };
}
const numbers = ({ body }: { body: Body }) => body.items.map((item) => item.loan_number);

test.describe('fake API loans (platform #609 to #618)', () => {
  test('lists the loans, the newest first, and narrows them', async ({ request }) => {
    const get = await reader(request);
    expect(numbers(await get(''))).toEqual([
      ...['L-000008', 'OLD/2024/0117', 'L-000003', 'L-000005'],
      ...['L-000001', 'L-000002', 'L-000006', 'L-000004'],
    ]);
    expect(numbers(await get('?status=CLOSED'))).toEqual(['L-000004']);
    expect(numbers(await get(`?member_id=${MEMBER_IDS.recorded}`))).toEqual([
      'L-000001',
      'L-000004',
    ]);
    expect(numbers(await get(`?loan_product_id=${LOAN_IDS.emergency}&status=ACTIVE`))).toEqual([
      'L-000003',
    ]);
    // A number is matched whole, whatever its case.
    expect(numbers(await get('?loan_number=%20old/2024/0117'))).toEqual(['OLD/2024/0117']);
    expect(numbers(await get('?loan_number=L-0000'))).toEqual([]);
    expect((await get('?status=LATE')).status).toBe(400);
    expect((await get(`/${randomUUID()}`)).status).toBe(404);
  });

  test('tells what is owed and what is late of it', async ({ request }) => {
    const get = await reader(request);
    expect((await get(`/${LOAN_ACCOUNT_IDS.running}`)).body).toMatchObject({
      owed: { principal: '92518.56', interest: '60.834122', total: '92579.394122' },
      days_past_due: 0,
      payments: {
        instalments_paid: 6,
        instalments: 24,
        next_due_on: '05-10-2026',
        next_due_amount: '5642.00',
      },
    });
    expect((await get(`/${LOAN_ACCOUNT_IDS.late}`)).body).toMatchObject({
      owed: { penalty: '520.00' },
      principal_due: '12819.40',
      interest_due: '1784.60',
      past_due_since: '05-07-2026',
      days_past_due: 64,
    });
    expect((await get(`/${LOAN_ACCOUNT_IDS.repaid}`)).body).toMatchObject({
      status: 'CLOSED',
      closed_on: '10-03-2026',
      owed: { total: '0.00' },
      payments: null,
    });
  });

  test('keeps the plan that a change replaced', async ({ request }) => {
    const get = await reader(request);
    const loan = `/${LOAN_ACCOUNT_IDS.changed}`;
    const first = await get(`${loan}/schedule?schedule_version=1`);
    expect(first.body.items[0]).toMatchObject({ number: 1, due_on: '05-02-2026' });
    expect((await get(`${loan}/schedule`)).body.items[0]).toMatchObject({ due_on: '05-08-2026' });
    const missing = await get(`${loan}/schedule?schedule_version=3`);
    expect([missing.status, missing.body.code]).toEqual([404, 'lending.loan_schedule_not_found']);
    expect((await get(`${loan}/changes`)).body.items).toMatchObject([
      { kind: 'RESTRUCTURE', from_schedule_version: 1, to_schedule_version: 2 },
    ]);
  });

  test('tells what clears a running loan, and states the loan itself only', async ({ request }) => {
    const get = await reader(request);
    expect((await get(`/${LOAN_ACCOUNT_IDS.running}/clearance`)).body).toMatchObject({
      on: '07-09-2026',
      total: '92579.39',
    });
    const closed = await get(`/${LOAN_ACCOUNT_IDS.repaid}/clearance`);
    expect([closed.status, closed.body.code]).toEqual([409, 'lending.loan_not_active']);

    const window = `/${LOAN_ACCOUNT_IDS.changed}/statement?from=01-07-2026&to=31-08-2026`;
    const { body } = await get(`${window}&size=1`);
    expect(body.items).toMatchObject([{ movement_type: 'ARREARS_CAPITALISED', amount: '1284.00' }]);
    const next = await get(`${window}&size=1&cursor=${String(body.next_cursor)}`);
    expect(next.body).toMatchObject({
      opening_balance: body.closing_balance,
      next_cursor: null,
      items: [{ movement_type: 'REPAYMENT' }],
    });
  });

  test('finds the late loans and adds them up by how late they are', async ({ request }) => {
    const get = await reader(request);
    expect(numbers(await get('?late=true'))).toEqual(['L-000003', 'L-000002']);
    expect(numbers(await get('?late=true&days_late_from=31&days_late_to=90'))).toEqual([
      'L-000002',
    ]);
    const { body } = await get('/arrears-summary');
    expect(body.bands).toMatchObject([
      { band: 'DAYS_1_TO_30', from_days: 1, to_days: 30, loans: 1 },
      { band: 'DAYS_31_TO_90', currency_code: 'KES', loans: 1, overdue: '15124.00' },
    ]);
    expect((await get(`/arrears-summary?branch_id=${IDS.westlands}`)).body).toEqual({ bands: [] });
    expect((await get('?days_late_from=many')).status).toBe(400);
  });

  test('tells what a repayment would do to the payments to come', async ({ request }) => {
    const get = await reader(request);
    const ask = (amount: string) =>
      get(`/${LOAN_ACCOUNT_IDS.running}/repayment-outlook?amount=${amount}`);
    expect((await ask('5000')).body).toMatchObject({ clears: false, changes_schedule: false });
    const { body } = await ask('30000');
    expect(body).toMatchObject({
      changes_schedule: true,
      before: { instalments: 18, next_instalment: '5642.00' },
    });
    expect(body.after).toMatchObject({ next_instalment: '5642.00' });
    expect((body.after as { instalments: number }).instalments).toBeLessThan(18);
    expect((await ask('900000')).status).toBe(409);
    expect((await ask('0')).status).toBe(422);
  });

  // Straight on the state: whoever recorded a receipt never undoes it, and a run has one person.
  test('divides a payment whole, and undoing it puts the loan back', () => {
    const on = '2026-09-07';
    const state = seedScenario('loan-till');
    const loan = state.loans?.find(({ id }) => id === LOAN_ACCOUNT_IDS.running);
    if (!loan) throw new Error('The running loan is seeded.');
    const before = { owed: positionOf(state, loan, on).owed, paid: loan.paid };
    const clears = Number(clearanceOf(state, loan, on).total);
    for (const amount of [5_642, 30_000, before.owed.principal + 31, clears]) {
      const { done, parts } = repay(state, loan, on, amount, 'RECEIPT');
      const sum = parts.principal + parts.interest + parts.fees + parts.penalty;
      expect(sum).toBeCloseTo(amount, 1);
      expect(parts.principal).toBeLessThanOrEqual(before.owed.principal);
      expect(loan.status).toBe(amount === clears ? 'CLOSED' : 'ACTIVE');
      undoRepayment(state, loan.id, on, done);
      expect({ owed: positionOf(state, loan, on).owed, paid: loan.paid }).toEqual(before);
      expect(loan).toMatchObject({ status: 'ACTIVE', closedOn: null });
    }
  });

  test("keeps another branch's loans from a branch reader", async ({ request }) => {
    const get = await reader(request, 'loan-accounts-branch-scoped');
    expect(numbers(await get(''))).not.toContain('L-000005');
    expect((await get(`/${LOAN_ACCOUNT_IDS.westlands}`)).status).toBe(403);
    expect((await get(`/${randomUUID()}`)).status).toBe(403);
    expect((await get(`?branch_id=${IDS.westlands}`)).status).toBe(403);
    expect((await get(`/arrears-summary?branch_id=${IDS.westlands}`)).status).toBe(403);
    expect((await (await reader(request, 'loans'))('')).status).toBe(403);
  });
});
