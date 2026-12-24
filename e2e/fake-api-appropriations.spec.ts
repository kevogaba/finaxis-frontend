import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { appropriationSeedId } from './fake-api/routes/appropriations.mts';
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
  // Read again, it no longer names the journal.
  expect((await itemOf(await caller.get(SEEDED))).journal).toBeNull();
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
