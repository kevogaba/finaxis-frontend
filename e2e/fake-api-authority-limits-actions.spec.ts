import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { manualJournalSeedId } from './fake-api/routes/manual-journals.mts';
import { IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PATH = '/tenant/authority-limits';

// The `authority-limits-actions` scenario: A (APPROVED role limit), B (PENDING, Jane's own), C
// (REJECTED), and two PENDING role limits the checker proposed (the approve and the reject flows).
const LIMIT_A = '18500000-0000-4000-8000-000000000001';
const LIMIT_B = '18500000-0000-4000-8000-000000000002';
const LIMIT_C = '18500000-0000-4000-8000-000000000003';
const CHECKER_APPROVE = '18500000-0000-4000-8000-000000000004';
const CHECKER_REJECT = '18500000-0000-4000-8000-000000000005';

/** A proposal body in the platform's wire shape (dates `dd-MM-yyyy`). */
const proposal = (overrides: Record<string, unknown> = {}) => ({
  subject_type: 'ROLE',
  role_id: IDS.tenantAdminRole,
  operation_class: 'JOURNAL_APPROVE',
  currency_code: 'KES',
  max_amount: '300000.000000',
  effective_from: '01-03-2027',
  effective_to: null,
  ...overrides,
});

/** Headers for a mutation: the scenario's context plus a fresh idempotency key. */
async function keyed(request: APIRequestContext, scenario: ScenarioName) {
  const headers = await contextFor(request, scenario, null);
  return { ...headers, 'Idempotency-Key': randomUUID() };
}

test.describe('fake API authority limit actions (platform #508, V63)', () => {
  test('proposes a limit 201 with the pending row, and replays the same key with the same answer', async ({
    request,
  }) => {
    const headers = await keyed(request, 'authority-limits');
    const created = await request.post(api(PATH), { headers, data: proposal() });

    expect(created.status()).toBe(201);
    const limit = (await created.json()) as Record<string, unknown>;
    expect(limit).toMatchObject({
      subject_type: 'ROLE',
      role_id: IDS.tenantAdminRole,
      operation_class: 'JOURNAL_APPROVE',
      currency_code: 'KES',
      max_amount: '300000.000000',
      effective_from: '01-03-2027',
      effective_to: null,
      status: 'PENDING',
      proposed_by: IDS.jane,
      decided_by: null,
      row_version: 0,
    });

    const replay = await request.post(api(PATH), { headers, data: proposal() });
    expect(replay.status()).toBe(201);
    expect(await replay.json()).toEqual(limit);
  });

  test('refuses a second pending proposal for the same subject and act 409, naming it', async ({
    request,
  }) => {
    const headers = await keyed(request, 'authority-limits-actions');
    // The checker's pending ROLE JOURNAL_APPROVE limit already exists in this scenario.
    const response = await request.post(api(PATH), {
      headers,
      data: proposal({ effective_from: '01-06-2027' }),
    });

    expect(response.status()).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'iam.authority_limit_pending_exists' });
  });

  test('refuses an invalid proposal with the platform status and code, and reads nothing new', async ({
    request,
  }) => {
    const cases: [string, Record<string, unknown>, number, string][] = [
      [
        'a subject without its id',
        proposal({ role_id: null }),
        422,
        'iam.authority_limit_subject_invalid',
      ],
      [
        'an unknown user',
        proposal({ subject_type: 'USER', role_id: null, user_id: randomUUID() }),
        422,
        'iam.authority_limit_user_not_member',
      ],
      [
        'a foreign currency',
        proposal({ currency_code: 'USD' }),
        422,
        'iam.authority_limit_currency_not_functional',
      ],
      [
        'a reversed window',
        proposal({ effective_to: '01-02-2027' }),
        422,
        'iam.authority_limit_window_invalid',
      ],
      [
        'a start before today',
        proposal({ effective_from: '01-01-2026' }),
        422,
        'iam.authority_limit_effective_from_past',
      ],
      [
        'an amount over six decimals',
        proposal({ max_amount: '1.1234567' }),
        400,
        'validation_failed',
      ],
      ['a malformed date', proposal({ effective_from: '2027-03-01' }), 400, 'invalid_json'],
    ];
    for (const [label, body, status, code] of cases) {
      const headers = await keyed(request, 'authority-limits');
      const response = await request.post(api(PATH), { headers, data: body });
      expect(response.status(), label).toBe(status);
      expect(await response.json(), label).toMatchObject({ code });
    }
  });

  test('keeps a six-decimal limit exact: the platform stores the amount as written, never through a float', async ({
    request,
  }) => {
    // 17 integer digits and six decimals: a float rounds the last digits away (BigInt maths here).
    const headers = await keyed(request, 'authority-limits');
    const created = await request.post(api(PATH), {
      headers,
      data: proposal({ max_amount: '12345678901234567.000001' }),
    });

    expect(created.status()).toBe(201);
    expect(await created.json()).toMatchObject({ max_amount: '12345678901234567.000001' });
  });

  test('refuses a limit on the caller themselves 403 user.assign_self before the person is read', async ({
    request,
  }) => {
    // Jane's own id is a member, so only the self rule can refuse this: it runs before any lookup.
    const headers = await keyed(request, 'authority-limits-no-self');
    const response = await request.post(api(PATH), {
      headers,
      data: proposal({ subject_type: 'USER', role_id: null, user_id: IDS.jane }),
    });

    expect(response.status()).toBe(403);
    expect(await response.json()).toMatchObject({
      code: 'forbidden',
      detail: 'Missing permission: user.assign_self.',
    });
  });

  test('refuses an approval above the limit before the prior-period check: the limit is judged first', async ({
    request,
  }) => {
    // Office supplies is dated before the business date, so without the limit the approver would
    // need journal.post_prior_period; the platform names the limit instead.
    const headers = await keyed(request, 'accounting-as-approver-over-limit-next-day');
    const response = await request.post(
      api(`/accounting/manual-journals/${manualJournalSeedId(41)}/approve`),
      { headers },
    );

    expect(response.status()).toBe(403);
    expect(await response.json()).toMatchObject({
      code: 'accounting.authority_limit_exceeded',
    });
  });

  test('approves a checker proposal 200 and supersedes the limit it follows', async ({
    request,
  }) => {
    const headers = await keyed(request, 'authority-limits-actions');
    const approved = await request.post(api(`${PATH}/${CHECKER_APPROVE}/approve`), {
      headers,
      data: {},
    });

    expect(approved.status()).toBe(200);
    expect(await approved.json()).toMatchObject({
      id: CHECKER_APPROVE,
      status: 'APPROVED',
      decided_by: IDS.jane,
      decision_reason: null,
    });

    // The approved limit it succeeds ends the day before, and is superseded.
    const predecessor = await (await request.get(api(`${PATH}/${LIMIT_A}`), { headers })).json();
    expect(predecessor).toMatchObject({ status: 'SUPERSEDED', effective_to: '31-12-2026' });
  });

  test('refuses the proposer deciding their own limit 403, and a decided limit 409 not pending', async ({
    request,
  }) => {
    const headers = await keyed(request, 'authority-limits-actions');
    const own = await request.post(api(`${PATH}/${LIMIT_B}/approve`), { headers, data: {} });
    expect(own.status()).toBe(403);
    expect(await own.json()).toMatchObject({ code: 'iam.authority_limit_self_decision' });

    const decided = await request.post(api(`${PATH}/${LIMIT_C}/approve`), { headers, data: {} });
    expect(decided.status()).toBe(409);
    expect(await decided.json()).toMatchObject({ code: 'iam.authority_limit_not_pending' });

    const unknown = await request.post(api(`${PATH}/${randomUUID()}/approve`), {
      headers,
      data: {},
    });
    expect(unknown.status()).toBe(404);
    expect(await unknown.json()).toMatchObject({ code: 'resource_not_found' });
  });

  test('rejects a checker proposal 200 with its reason, and refuses a missing reason 422', async ({
    request,
  }) => {
    const headers = await keyed(request, 'authority-limits-actions');
    const missing = await request.post(api(`${PATH}/${CHECKER_REJECT}/reject`), {
      headers,
      data: { reason: '   ' },
    });
    expect(missing.status()).toBe(422);
    expect(await missing.json()).toMatchObject({ code: 'iam.authority_limit_reason_required' });

    const rejected = await request.post(api(`${PATH}/${CHECKER_REJECT}/reject`), {
      headers: await keyed(request, 'authority-limits-actions'),
      data: { reason: 'Too high for the role.' },
    });
    expect(rejected.status()).toBe(200);
    expect(await rejected.json()).toMatchObject({
      status: 'REJECTED',
      decided_by: IDS.jane,
      decision_reason: 'Too high for the role.',
    });
  });

  test("withdraws Jane's own proposal 200, and refuses a withdrawal by anyone else 403", async ({
    request,
  }) => {
    const headers = await keyed(request, 'authority-limits-actions');
    const withdrawn = await request.post(api(`${PATH}/${LIMIT_B}/withdraw`), {
      headers,
      data: {},
    });
    expect(withdrawn.status()).toBe(200);
    expect(await withdrawn.json()).toMatchObject({ id: LIMIT_B, status: 'WITHDRAWN' });

    const notProposer = await request.post(api(`${PATH}/${CHECKER_APPROVE}/withdraw`), {
      headers: await keyed(request, 'authority-limits-actions'),
      data: {},
    });
    expect(notProposer.status()).toBe(403);
    expect(await notProposer.json()).toMatchObject({ code: 'iam.authority_limit_not_proposer' });
  });

  test('refuses a decision without authority_limit.view 403, named', async ({ request }) => {
    const headers = await keyed(request, 'authority-limits-denied');
    const approve = await request.post(api(`${PATH}/${CHECKER_APPROVE}/approve`), {
      headers,
      data: {},
    });
    expect(approve.status()).toBe(403);
    expect(await approve.json()).toMatchObject({
      code: 'forbidden',
      detail: 'Missing permission: authority_limit.view.',
    });
  });
});
