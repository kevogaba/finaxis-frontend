import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { appropriationSeedId } from './fake-api/routes/appropriations.mts';
import { APPROPRIATION_ACCOUNTS } from './fake-api/routes/gl-accounts.mts';
import type { ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

// The fake's surplus appropriations against the platform's (`SurplusAppropriationController`):
// shapes, permissions and the order of refusals.

const LIST = api('/accounting/surplus-appropriations');
const SEEDED = `${LIST}/${appropriationSeedId(1)}`;

interface Item {
  status: string;
  row_version: number;
  posting_request_id: string | null;
  lines: { kind: string; amount: string }[] | null;
  journal: { journal_entry_id: string } | null;
  [key: string]: unknown;
}

async function run(request: APIRequestContext, scenario: ScenarioName) {
  const headers = await contextFor(request, scenario, null);
  return {
    get: (url: string) => request.get(url, { headers }),
    post: (url: string, data?: object, key = randomUUID()) =>
      request.post(url, { headers: { ...headers, 'Idempotency-Key': key }, data }),
    put: (url: string, data: object) =>
      request.put(url, { headers: { ...headers, 'Idempotency-Key': randomUUID() }, data }),
  };
}

async function refused(response: APIResponse, status: number, code: string) {
  const body = (await response.json()) as { code: string };
  expect([response.status(), body.code]).toEqual([status, code]);
}
const itemOf = async (response: APIResponse) => {
  expect(response.status()).toBe(200);
  return (await response.json()) as Item;
};

test('lists without lines, by status, and reads one with them', async ({ request }) => {
  const caller = await run(request, 'appropriation-draft-as-preparer');
  const all = (await (await caller.get(LIST)).json()) as { items: Item[]; page: object };
  expect(all.page).toMatchObject({ total_items: 13 });
  expect(all.items[0]?.lines).toBeNull();
  const drafts = (await (await caller.get(`${LIST}?status=DRAFT`)).json()) as { items: Item[] };
  expect(drafts.items).toHaveLength(1);
  await refused(await caller.get(`${LIST}?status=NOPE`), 400, 'invalid_parameter');
  const item = await itemOf(await caller.get(SEEDED));
  expect(item).toMatchObject({ net_surplus: '500000.000000', minimum_percent: null });
  expect(item.lines).toHaveLength(2);
  await refused(
    await caller.get(`${LIST}/${appropriationSeedId(99)}`),
    404,
    'accounting.appropriation_not_found',
  );
});

test('submits once, replays a retry, and keeps a draft from a decision', async ({ request }) => {
  const caller = await run(request, 'appropriation-draft-as-preparer');
  const key = randomUUID();
  const first = await itemOf(await caller.post(`${SEEDED}/submit`, undefined, key));
  expect(first).toMatchObject({ status: 'PENDING_APPROVAL', row_version: 1 });
  expect(await itemOf(await caller.post(`${SEEDED}/submit`, undefined, key))).toEqual(first);
  await refused(
    await caller.post(`${SEEDED}/submit`),
    409,
    'accounting.appropriation_transition_not_allowed',
  );
  await refused(await caller.post(`${SEEDED}/approve`), 403, 'forbidden');
});

test('decides only on the version that was read, when one is named', async ({ request }) => {
  const caller = await run(request, 'appropriation-draft-as-preparer');
  await refused(
    await caller.post(`${SEEDED}/submit`, { row_version: 4 }),
    409,
    'accounting.appropriation_stale',
  );
  const sent = await itemOf(await caller.post(`${SEEDED}/submit`, { row_version: 0 }));
  expect(sent.status).toBe('PENDING_APPROVAL');
});

test('says what an open one is measured against, and lets an administrator cancel it', async ({
  request,
}) => {
  const caller = await run(request, 'appropriation-draft-as-administrator');
  expect(await itemOf(await caller.get(SEEDED))).toMatchObject({
    limits: { minimum_percent: '20', retained_earnings: '650000.000000' },
  });
  await refused(
    await caller.post(`${SEEDED}/cancel-stranded`, { reason: ' ' }),
    422,
    'accounting.draft_cancel_reason_required',
  );
  await itemOf(await caller.post(`${SEEDED}/cancel-stranded`, { reason: 'They left' }));
  expect(await itemOf(await caller.get(SEEDED))).toMatchObject({
    status: 'CANCELLED',
    limits: null,
  });
});

test('refuses a submission while the pack holds no minimum', async ({ request }) => {
  const caller = await run(request, 'appropriation-no-minimum-as-preparer');
  await refused(await caller.post(`${SEEDED}/submit`), 409, 'regulatory.parameter_missing');
});

test('approves with one journal, which only the appropriation reverses', async ({ request }) => {
  const caller = await run(request, 'appropriation-pending-as-approver');
  await refused(
    await caller.post(`${SEEDED}/reject`, { reason: ' ' }),
    422,
    'accounting.appropriation_reject_reason_required',
  );
  const posted = await itemOf(await caller.post(`${SEEDED}/approve`, { reason: 'Agreed' }));
  expect(posted).toMatchObject({
    status: 'POSTED',
    status_reason: 'Agreed',
    minimum_percent: '20.0000',
  });
  const journal = api(`/accounting/journals/${posted.journal?.journal_entry_id ?? ''}`);
  expect(await (await caller.get(journal)).json()).toMatchObject({
    entry_type: 'APPROPRIATION',
    total_functional_amount: '150000.000000',
  });
  expect((await itemOf(await caller.get(SEEDED))).journal).toEqual(posted.journal);
});

test('keeps the decider when a rejected draft is submitted again', async ({ request }) => {
  const caller = await run(request, 'appropriation-rejected-as-preparer');
  const again = await itemOf(await caller.post(`${SEEDED}/submit`));
  expect(again.status_reason).toBeNull();
  expect(again.decided_by).not.toBeNull();
});

test('reverses by a third person only, never through the journal', async ({ request }) => {
  const approver = await run(request, 'appropriation-posted-as-approver');
  await refused(
    await approver.post(`${SEEDED}/reverse`, { reason: 'Wrong year' }),
    403,
    'accounting.appropriation_self_reversal',
  );
  const caller = await run(request, 'appropriation-posted-as-administrator');
  await refused(
    await caller.post(`${SEEDED}/reverse`, {}),
    422,
    'accounting.appropriation_reversal_reason_required',
  );
  await refused(
    await caller.post(`${SEEDED}/reverse`, { reason: 'Wrong year', posting_date: '01-09-2026' }),
    422,
    'accounting.reversal_date_before_original',
  );
  const journals = (await (
    await caller.get(api('/accounting/journals?from=07-09-2026&to=07-09-2026'))
  ).json()) as { items: { id: string; entry_type: string }[] };
  const own = journals.items.find((entry) => entry.entry_type === 'APPROPRIATION');
  await refused(
    await caller.post(api(`/accounting/journals/${own?.id ?? ''}/reversal`), { reason: 'No' }),
    422,
    'accounting.appropriation_journal_not_reversible',
  );
  expect(
    await itemOf(await caller.post(`${SEEDED}/reverse`, { reason: 'Wrong year' })),
  ).toMatchObject({ status: 'REVERSED', status_reason: 'Wrong year' });
});

const DRAFT = {
  year_end_date: '31-12-2025',
  agm_date: '28-08-2026',
  posting_date: '07-09-2026',
  surplus_source: 'LEDGER',
  declared_net_surplus: null,
  statutory_reserve_amount: '120000.00',
  transfers: [{ gl_account_id: APPROPRIATION_ACCOUNTS.welfare, amount: '30000' }],
  narrative: null,
};

test('creates a draft with the surplus the ledger holds', async ({ request }) => {
  const caller = await run(request, 'appropriation-draft-as-preparer');
  const key = randomUUID();
  const created = await caller.post(LIST, DRAFT, key);
  expect(created.status()).toBe(201);
  const item = (await created.json()) as Item;
  expect(item).toMatchObject({
    status: 'DRAFT',
    row_version: 0,
    net_surplus: '500000.000000',
    narrative: null,
  });
  expect(item.lines).toMatchObject([
    { kind: 'STATUTORY_RESERVE', amount: '120000.000000' },
    { kind: 'RESERVE_TRANSFER', amount: '30000.000000' },
  ]);
  expect(((await (await caller.post(LIST, DRAFT, key)).json()) as Item).id).toBe(item.id);
  const approver = await run(request, 'appropriation-pending-as-approver');
  await refused(await approver.post(LIST, DRAFT), 403, 'forbidden');
});

test('keeps a dividend as its own line, after the transfers', async ({ request }) => {
  const caller = await run(request, 'appropriation-draft-as-preparer');
  const dividend = { gl_account_id: APPROPRIATION_ACCOUNTS.dividend, amount: '200000.00' };
  const created = await caller.post(LIST, { ...DRAFT, dividend });
  expect(created.status()).toBe(201);
  const item = (await created.json()) as Item;
  expect(item.lines?.at(-1)).toMatchObject({ kind: 'DIVIDEND', amount: '200000.000000' });
  await refused(
    await caller.post(LIST, { ...DRAFT, dividend: { amount: '1.00' } }),
    400,
    'validation_failed',
  );
});

test('refuses a draft in the order the platform judges it', async ({ request }) => {
  const caller = await run(request, 'appropriation-draft-as-preparer');
  const cases: [object, number, string][] = [
    [{ agm_date: null }, 400, 'validation_failed'],
    [{ statutory_reserve_amount: '1,000' }, 400, 'validation_failed'],
    [{ surplus_source: 'OTHER' }, 400, 'invalid_json'],
    [{ narrative: 'x'.repeat(501) }, 422, 'accounting.appropriation_narrative_too_long'],
    [{ declared_net_surplus: '5' }, 422, 'accounting.appropriation_surplus_source_invalid'],
    [{ agm_date: '31-12-2025' }, 422, 'accounting.appropriation_dates_invalid'],
    [
      { transfers: [{ gl_account_id: randomUUID(), amount: '1' }] },
      404,
      'accounting.gl_account_not_found',
    ],
    [
      { transfers: [{ gl_account_id: APPROPRIATION_ACCOUNTS.statutory, amount: '1' }] },
      422,
      'accounting.appropriation_lines_invalid',
    ],
    [{ statutory_reserve_amount: '1.005' }, 422, 'accounting.appropriation_lines_invalid'],
    [
      { statutory_reserve_amount: null, transfers: [] },
      422,
      'accounting.appropriation_lines_invalid',
    ],
    [
      { surplus_source: 'DECLARED', declared_net_surplus: '-5' },
      422,
      'accounting.appropriation_declared_surplus_not_allowed',
    ],
    [{ year_end_date: '30-06-2026' }, 409, 'accounting.appropriation_year_not_closed'],
  ];
  for (const [change, status, code] of cases) {
    await refused(await caller.post(LIST, { ...DRAFT, ...change }), status, code);
  }
});

test('replaces a draft whole, at its version, for its maker alone', async ({ request }) => {
  const caller = await run(request, 'appropriation-rejected-as-preparer');
  await refused(await caller.put(SEEDED, DRAFT), 400, 'validation_failed');
  await refused(
    await caller.put(SEEDED, { ...DRAFT, row_version: 1 }),
    409,
    'accounting.appropriation_stale',
  );
  const changed = await itemOf(
    await caller.put(SEEDED, { ...DRAFT, row_version: 2, transfers: [] }),
  );
  expect(changed).toMatchObject({
    status: 'DRAFT',
    row_version: 3,
    narrative: null,
    // Why it was rejected stays until it is submitted again.
    status_reason: 'The AGM resolved 60,000 for welfare.',
  });
  expect(changed.lines).toHaveLength(1);
  const waiting = await run(request, 'appropriation-pending-as-preparer');
  await refused(
    await waiting.put(SEEDED, { ...DRAFT, row_version: 1 }),
    409,
    'accounting.appropriation_transition_not_allowed',
  );
});
