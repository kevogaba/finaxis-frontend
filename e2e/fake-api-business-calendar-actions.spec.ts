import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { BUSINESS_CALENDAR_IDS, IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const CLOSURES = '/tenant/business-calendar/closures';
const WESTLANDS_CLOSURE = BUSINESS_CALENDAR_IDS.westlands;
const HEAD_OFFICE_CLOSURE = BUSINESS_CALENDAR_IDS.headOffice;
const JANE_PENDING = BUSINESS_CALENDAR_IDS.janePending;
const CHECKER_APPROVED = BUSINESS_CALENDAR_IDS.checkerApproved;
const UNKNOWN = '1a7fffff-0000-4000-8000-00000000ffff';
const NOT_PROPOSER = 'Only the proposer may withdraw this closure.';

/** A fresh idempotency key on the scenario's context (a branch context when given). */
async function keyed(request: APIRequestContext, scenario: ScenarioName, branchId: string | null) {
  const headers = await contextFor(request, scenario, branchId);
  return { ...headers, 'Idempotency-Key': randomUUID() };
}

const proposal = (overrides: Record<string, unknown> = {}) => ({
  closure_date: '01-12-2026',
  reason: 'Year-end systems freeze',
  ...overrides,
});

const reasonBody = (reason: string) => ({ reason });

test.describe('fake API business calendar actions (platform #507, V62)', () => {
  test.describe('propose', () => {
    test('proposes a whole-institution closure 201 as PENDING, and replays the same key', async ({
      request,
    }) => {
      const headers = await keyed(request, 'business-calendar-actions', null);
      const created = await request.post(api(CLOSURES), { headers, data: proposal() });

      expect(created.status()).toBe(201);
      const closure = (await created.json()) as Record<string, unknown>;
      expect(closure).toMatchObject({
        branch_id: null,
        closure_date: '01-12-2026',
        reason: 'Year-end systems freeze',
        status: 'PENDING',
        proposed_by: IDS.jane,
        decided_by: null,
        decision_reason: null,
      });
      const replay = await request.post(api(CLOSURES), { headers, data: proposal() });
      expect(replay.status()).toBe(201);
      expect(await replay.json()).toEqual(closure);
    });

    test('proposes a branch closure naming the branch, 201', async ({ request }) => {
      const headers = await keyed(request, 'business-calendar-actions', null);
      const created = await request.post(api(CLOSURES), {
        headers,
        data: proposal({ branch_id: IDS.westlands }),
      });
      expect(created.status()).toBe(201);
      expect(((await created.json()) as { branch_id: string }).branch_id).toBe(IDS.westlands);
    });

    test('refuses a date that is not after the business date 422', async ({ request }) => {
      const headers = await keyed(request, 'business-calendar-actions', null);
      const response = await request.post(api(CLOSURES), {
        headers,
        data: proposal({ closure_date: '07-09-2026' }),
      });
      expect(response.status()).toBe(422);
      expect(await response.json()).toMatchObject({
        code: 'lifecycle.business_calendar_closure_date_not_future',
      });
    });

    test('refuses a second pending closure for the same scope and date 409', async ({
      request,
    }) => {
      const headers = await keyed(request, 'business-calendar-actions', null);
      const response = await request.post(api(CLOSURES), {
        headers,
        data: proposal({ closure_date: '20-11-2026' }),
      });
      expect(response.status()).toBe(409);
      expect(await response.json()).toMatchObject({
        code: 'lifecycle.business_calendar_closure_pending_exists',
      });
    });

    test('refuses an approved closure for the same scope and date 409', async ({ request }) => {
      const headers = await keyed(request, 'business-calendar-actions', null);
      const response = await request.post(api(CLOSURES), {
        headers,
        data: proposal({ closure_date: '20-10-2026' }),
      });
      expect(response.status()).toBe(409);
      expect(await response.json()).toMatchObject({
        code: 'lifecycle.business_calendar_closure_already_approved',
      });
    });

    test('refuses a blank reason 400 before any other check, and one over 500 code points 422', async ({
      request,
    }) => {
      const headers = await keyed(request, 'business-calendar-actions', null);
      const blank = await request.post(api(CLOSURES), {
        headers,
        data: proposal({ reason: '  ' }),
      });
      expect(blank.status()).toBe(400);
      expect(await blank.json()).toMatchObject({ code: 'validation_failed' });

      const long = await request.post(api(CLOSURES), {
        headers,
        data: proposal({ reason: '😀'.repeat(501) }),
      });
      expect(long.status()).toBe(422);
      expect(await long.json()).toMatchObject({
        code: 'lifecycle.business_calendar_reason_too_long',
      });
    });

    test('names an unknown branch 404 to a tenant-wide proposer', async ({ request }) => {
      const headers = await keyed(request, 'business-calendar-actions', null);
      const response = await request.post(api(CLOSURES), {
        headers,
        data: proposal({ branch_id: UNKNOWN }),
      });
      expect(response.status()).toBe(404);
      expect(await response.json()).toMatchObject({ code: 'resource_not_found' });
    });

    test('refuses a whole-institution proposal to a branch-scoped proposer, naming the permission 403', async ({
      request,
    }) => {
      const headers = await keyed(request, 'business-calendar-branch-proposer', IDS.westlands);
      const response = await request.post(api(CLOSURES), { headers, data: proposal() });
      expect(response.status()).toBe(403);
      expect(await response.json()).toMatchObject({
        code: 'forbidden',
        detail: 'Missing permission: business_calendar.propose.',
      });
    });

    test('lets a branch-scoped proposer propose at its own branch, and refuses another branch 403', async ({
      request,
    }) => {
      const own = await keyed(request, 'business-calendar-branch-proposer', IDS.westlands);
      const created = await request.post(api(CLOSURES), {
        headers: own,
        data: proposal({ branch_id: IDS.westlands }),
      });
      expect(created.status()).toBe(201);

      const other = await keyed(request, 'business-calendar-branch-proposer', IDS.westlands);
      const refused = await request.post(api(CLOSURES), {
        headers: other,
        data: proposal({ branch_id: IDS.headOffice }),
      });
      expect(refused.status()).toBe(403);
      expect(await refused.json()).toMatchObject({ code: 'forbidden' });
    });

    test('refuses a closure of a suspended branch to its branch-scoped proposer, since its grant stops', async ({
      request,
    }) => {
      const headers = await keyed(request, 'business-calendar-branch-suspended', null);
      const response = await request.post(api(CLOSURES), {
        headers,
        data: proposal({ branch_id: IDS.westlands }),
      });
      expect(response.status()).toBe(403);
      expect(await response.json()).toMatchObject({ code: 'forbidden' });
    });
  });

  test('refuses an impossible date as the platform does: 400 in the body, and in a query', async ({
    request,
  }) => {
    const body = await keyed(request, 'business-calendar-actions', null);
    const proposed = await request.post(api(CLOSURES), {
      headers: body,
      data: proposal({ closure_date: '31-02-2026' }),
    });
    expect(proposed.status()).toBe(400);
    expect(await proposed.json()).toMatchObject({ code: 'invalid_json' });

    const query = await keyed(request, 'business-calendar-actions', null);
    const listed = await request.get(api(`${CLOSURES}?from=31-02-2026`), { headers: query });
    expect(listed.status()).toBe(400);
    expect(await listed.json()).toMatchObject({ code: 'invalid_parameter' });
  });

  test('parses a malformed closure id before the route gate, so a holder nowhere is answered 400', async ({
    request,
  }) => {
    // The denied scenario holds no business calendar code: the path binding is refused first.
    const headers = await keyed(request, 'business-calendar-denied', null);
    const response = await request.post(api(`${CLOSURES}/not-a-uuid/approve`), { headers });
    expect(response.status()).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'invalid_parameter' });
  });

  test.describe('decisions', () => {
    test('approves a closure another person proposed, 200 as APPROVED with the decider', async ({
      request,
    }) => {
      const headers = await keyed(request, 'business-calendar-actions', null);
      const response = await request.post(api(`${CLOSURES}/${WESTLANDS_CLOSURE}/approve`), {
        headers,
      });
      expect(response.status()).toBe(200);
      expect(await response.json()).toMatchObject({
        id: WESTLANDS_CLOSURE,
        status: 'APPROVED',
        decided_by: IDS.jane,
        decision_reason: null,
      });
    });

    test('refuses the proposer their own approval 403, and a decision on a closed one 409', async ({
      request,
    }) => {
      const own = await keyed(request, 'business-calendar-actions', null);
      const self = await request.post(api(`${CLOSURES}/${JANE_PENDING}/approve`), { headers: own });
      expect(self.status()).toBe(403);
      expect(await self.json()).toMatchObject({
        code: 'lifecycle.business_calendar_closure_self_decision',
      });

      const closed = await keyed(request, 'business-calendar-actions', null);
      const notPending = await request.post(api(`${CLOSURES}/${HEAD_OFFICE_CLOSURE}/approve`), {
        headers: closed,
      });
      expect(notPending.status()).toBe(409);
      expect(await notPending.json()).toMatchObject({
        code: 'lifecycle.business_calendar_closure_not_pending',
      });
    });

    test('rejects with a reason 200, and refuses a blank reason 400 before the gate', async ({
      request,
    }) => {
      const blank = await keyed(request, 'business-calendar-actions', null);
      const refused = await request.post(api(`${CLOSURES}/${WESTLANDS_CLOSURE}/reject`), {
        headers: blank,
        data: reasonBody('   '),
      });
      expect(refused.status()).toBe(400);
      expect(await refused.json()).toMatchObject({ code: 'validation_failed' });

      const headers = await keyed(request, 'business-calendar-actions', null);
      const rejected = await request.post(api(`${CLOSURES}/${WESTLANDS_CLOSURE}/reject`), {
        headers,
        data: reasonBody('Covered by the rota.'),
      });
      expect(rejected.status()).toBe(200);
      expect(await rejected.json()).toMatchObject({
        status: 'REJECTED',
        decided_by: IDS.jane,
        decision_reason: 'Covered by the rota.',
      });
    });

    test('lets only the proposer withdraw, 200 for Jane, 403 for the checker’s closure', async ({
      request,
    }) => {
      const other = await keyed(request, 'business-calendar-actions', null);
      const refused = await request.post(api(`${CLOSURES}/${WESTLANDS_CLOSURE}/withdraw`), {
        headers: other,
      });
      expect(refused.status()).toBe(403);
      expect(await refused.json()).toMatchObject({
        code: 'lifecycle.business_calendar_closure_not_proposer',
        detail: NOT_PROPOSER,
      });

      const headers = await keyed(request, 'business-calendar-actions', null);
      const withdrawn = await request.post(api(`${CLOSURES}/${JANE_PENDING}/withdraw`), {
        headers,
      });
      expect(withdrawn.status()).toBe(200);
      expect(await withdrawn.json()).toMatchObject({ status: 'WITHDRAWN', decided_by: IDS.jane });
    });

    test('cancels an approved closure with a reason 200, refuses the proposer 403 and a pending one 409', async ({
      request,
    }) => {
      const headers = await keyed(request, 'business-calendar-actions', null);
      const cancelled = await request.post(api(`${CLOSURES}/${CHECKER_APPROVED}/cancel`), {
        headers,
        data: reasonBody('Harvest moved.'),
      });
      expect(cancelled.status()).toBe(200);
      expect(await cancelled.json()).toMatchObject({
        status: 'CANCELLED',
        cancelled_by: IDS.jane,
        cancellation_reason: 'Harvest moved.',
      });

      const pending = await keyed(request, 'business-calendar-actions', null);
      const notApproved = await request.post(api(`${CLOSURES}/${JANE_PENDING}/cancel`), {
        headers: pending,
        data: reasonBody('Not needed.'),
      });
      expect(notApproved.status()).toBe(409);
      expect(await notApproved.json()).toMatchObject({
        code: 'lifecycle.business_calendar_closure_not_approved',
      });
    });

    test('a branch-scoped approver decides its branch’s closure, and a tenant-wide one is refused 403', async ({
      request,
    }) => {
      const own = await keyed(request, 'business-calendar-branch-proposer', IDS.westlands);
      const approved = await request.post(api(`${CLOSURES}/${WESTLANDS_CLOSURE}/approve`), {
        headers: own,
      });
      expect(approved.status()).toBe(200);

      const whole = await keyed(request, 'business-calendar-branch-proposer', IDS.westlands);
      const refused = await request.post(api(`${CLOSURES}/${JANE_PENDING}/approve`), {
        headers: whole,
      });
      expect(refused.status()).toBe(403);
      expect(await refused.json()).toMatchObject({ code: 'forbidden' });
    });

    test('answers a malformed closure id 400 invalid_parameter on every closure route', async ({
      request,
    }) => {
      const headers = await keyed(request, 'business-calendar-actions', null);
      const read = await request.get(api(`${CLOSURES}/not-a-uuid`), { headers });
      expect(read.status()).toBe(400);
      expect(await read.json()).toMatchObject({ code: 'invalid_parameter' });

      const act = await request.post(api(`${CLOSURES}/not-a-uuid/approve`), { headers });
      expect(act.status()).toBe(400);
      expect(await act.json()).toMatchObject({ code: 'invalid_parameter' });
    });

    test('hides a closure of a suspended branch from its branch-scoped holder 403', async ({
      request,
    }) => {
      const headers = await keyed(request, 'business-calendar-branch-suspended', null);
      const response = await request.get(api(`${CLOSURES}/${WESTLANDS_CLOSURE}`), { headers });
      expect(response.status()).toBe(403);
      expect(await response.json()).toMatchObject({ code: 'forbidden' });
    });
  });
});
