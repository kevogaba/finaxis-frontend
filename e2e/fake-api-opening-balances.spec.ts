import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { glAccountIdForCode, OPENING_INTER_BRANCH_ID } from './fake-api/routes/gl-accounts.mts';
import { openingBatchSeedId } from './fake-api/routes/opening-balances.mts';
import { IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

// The fake's opening balances against the contract (completion contract, section 4): shapes, the
// order of refusals and the format of the row problems the app parses.

const BATCHES = api('/accounting/opening-balances');
const SEEDED = `${BATCHES}/${openingBatchSeedId(1)}`;
const EQUITY = glAccountIdForCode('3000-1.1');
const CASH = glAccountIdForCode('1000-1.2');
const USD = glAccountIdForCode('1000-3.2');

interface Batch {
  id: string;
  status: string;
  row_version: number;
  [key: string]: unknown;
}

const line = (account_id: string, side: string, amount: string, more: object = {}) => ({
  account_id,
  currency: 'KES',
  side,
  amount,
  ...more,
});
const BALANCED = [line(CASH, 'DEBIT', '100.00'), line(EQUITY, 'CREDIT', '100.00')];

async function run(request: APIRequestContext, scenario: ScenarioName) {
  const headers = await contextFor(request, scenario, null);
  return {
    get: (url: string) => request.get(url, { headers }),
    post: (url: string, data?: object, key = randomUUID()) =>
      request.post(url, { headers: { ...headers, 'Idempotency-Key': key }, data }),
    put: (url: string, data: object) =>
      request.put(url, { headers: { ...headers, 'Idempotency-Key': randomUUID() }, data }),
    patch: (url: string, data: object) =>
      request.patch(url, { headers: { ...headers, 'Idempotency-Key': randomUUID() }, data }),
  };
}

async function refused(response: APIResponse, status: number, code: string, detail?: string) {
  const body = (await response.json()) as { code: string; detail: string; violations: unknown };
  expect([response.status(), body.code]).toEqual([
    status,
    /^(forbidden|invalid_|validation_)/.test(code) ? code : `accounting.${code}`,
  ]);
  if (detail !== undefined) expect(body.detail).toBe(detail);
}

test('creates a draft dated the day before the business date, and only one', async ({
  request,
}) => {
  const caller = await run(request, 'opening-empty-as-preparer');
  const key = randomUUID();
  const created = await caller.post(BATCHES, { description: '  Old system ' }, key);
  expect(created.status()).toBe(201);
  const batch = (await created.json()) as Batch;
  expect(created.headers().location).toBe(`/api/v1/accounting/opening-balances/${batch.id}`);
  expect(batch).toMatchObject({
    opening_date: '06-09-2026',
    description: 'Old system',
    functional_currency_code: 'KES',
    status: 'DRAFT',
    row_version: 0,
    submitted_by: null,
    // Only GET /{id} counts, and nothing is posted yet.
    total_debit: null,
    line_count: null,
    journals: null,
  });
  const read = (await (await caller.get(`${BATCHES}/${batch.id}`)).json()) as Batch;
  expect(read).toMatchObject({ total_debit: '0', total_credit: '0', line_count: 0 });
  // The same key replays; a new one is a second batch.
  expect((await caller.post(BATCHES, { description: '  Old system ' }, key)).status()).toBe(201);
  await refused(await caller.post(BATCHES, {}), 409, 'opening_batch_exists');
});

test('refuses to create in the order of the contract', async ({ request }) => {
  const traded = await run(request, 'opening-after-trading-as-preparer');
  await refused(
    await traded.post(BATCHES, { description: 'x'.repeat(501), opening_date: '07-09-2026' }),
    422,
    'opening_description_too_long',
  );
  await refused(
    await traded.post(BATCHES, { opening_date: '07-09-2026' }),
    422,
    'opening_date_not_before_business_date',
  );
  await refused(await traded.post(BATCHES, {}), 409, 'opening_after_first_journal');
  await refused(await traded.post(BATCHES, { note: 'x' }), 400, 'invalid_json');

  const approver = await run(request, 'opening-pending-as-approver');
  await refused(
    await approver.post(BATCHES, {}),
    403,
    'forbidden',
    'You are not permitted to perform this action.',
  );
});

test('lists newest first with a status filter, and pages the lines', async ({ request }) => {
  const caller = await run(request, 'opening-draft-as-preparer');
  const list = (await (await caller.get(`${BATCHES}?size=10`)).json()) as {
    items: Batch[];
    page: object;
  };
  expect(list.items).toHaveLength(10);
  expect(list.items[0]).toMatchObject({ status: 'DRAFT', line_count: null });
  expect(list.page).toMatchObject({ total_items: 13, total_pages: 2 });
  const drafts = (await (await caller.get(`${BATCHES}?status=DRAFT`)).json()) as {
    items: Batch[];
  };
  expect(drafts.items).toHaveLength(1);
  await refused(await caller.get(`${BATCHES}?status=OPEN`), 400, 'invalid_parameter');
  await refused(await caller.get(`${BATCHES}?page=x`), 400, 'invalid_parameter');
  await refused(await caller.get(`${BATCHES}?size=101`), 422, 'history_page_invalid');

  const lines = (await (await caller.get(`${SEEDED}/lines?page=1&size=100`)).json()) as {
    items: object[];
    page: object;
  };
  expect(lines.page).toMatchObject({ total_items: 131 });
  expect(lines.items[30]).toEqual({
    line_number: 131,
    branch_id: null,
    account_id: EQUITY,
    account_code: '3000-1.1',
    account_name: 'Equity account 1.1',
    currency: 'KES',
    side: 'CREDIT',
    amount: '130000.000000',
    exchange_rate: '1.0000000000',
    functional_amount: '130000.000000',
    subledger_item_count: null,
  });
  // A bad page is refused before the batch is looked for.
  await refused(
    await caller.get(`${BATCHES}/${randomUUID()}/lines?size=0`),
    422,
    'history_page_invalid',
  );
  await refused(
    await caller.get(`${BATCHES}/${randomUUID()}/lines`),
    404,
    'opening_batch_not_found',
  );
});

test('amends the details: null keeps, blank clears, an old version is stale', async ({
  request,
}) => {
  const caller = await run(request, 'opening-draft-as-preparer');
  const kept = (await (
    await caller.patch(SEEDED, { row_version: 4, opening_date: '30-08-2026' })
  ).json()) as Batch;
  expect(kept).toMatchObject({ description: 'Balances from the old system', row_version: 5 });
  const cleared = (await (
    await caller.patch(SEEDED, { row_version: 5, description: ' ' })
  ).json()) as Batch;
  expect(cleared).toMatchObject({ description: null, opening_date: '30-08-2026' });
  await refused(await caller.patch(SEEDED, { row_version: 5 }), 409, 'opening_batch_stale');
  await refused(await caller.patch(SEEDED, {}), 400, 'validation_failed');
});

test('replaces the lines, converting half to even, or refuses all with each first problem', async ({
  request,
}) => {
  const caller = await run(request, 'opening-draft-as-preparer');
  const problems = [
    line(randomUUID(), 'DEBIT', '1'),
    line(glAccountIdForCode('1000'), 'DEBIT', '1'),
    line(OPENING_INTER_BRANCH_ID, 'DEBIT', '1'),
    line(CASH, 'DEBIT', '1', { branch_id: randomUUID() }),
    line(USD, 'DEBIT', '1'),
    line(CASH, 'DEBIT', '1.001'),
    line(USD, 'DEBIT', '1', { currency: 'USD' }),
    line(USD, 'DEBIT', '0.01', { currency: 'USD', exchange_rate: '0.1' }),
    line(CASH, 'DEBIT', '1'),
    line(CASH, 'CREDIT', '1'),
  ];
  await refused(
    await caller.put(`${SEEDED}/lines`, { row_version: 4, lines: problems }),
    422,
    'opening_lines_invalid',
    'Row 1: account_unknown. Row 2: account_not_postable. Row 3: account_restricted. ' +
      'Row 4: branch_unknown. Row 5: currency_mismatch. Row 6: amount_invalid. ' +
      'Row 7: rate_invalid. Row 8: rounds_to_zero. Row 10: duplicate_account.',
  );
  const many = Array.from({ length: 23 }, () => line(randomUUID(), 'DEBIT', '1'));
  const long = await caller.put(`${SEEDED}/lines`, { row_version: 4, lines: many });
  expect(((await long.json()) as { detail: string }).detail).toMatch(
    /Row 20: account_unknown\. and 3 more\.$/,
  );
  await refused(
    await caller.put(`${SEEDED}/lines`, { row_version: 4, lines: [] }),
    400,
    'validation_failed',
  );

  const saved = await caller.put(`${SEEDED}/lines`, {
    row_version: 4,
    lines: [
      line(USD, 'DEBIT', '0.05', { currency: 'USD', exchange_rate: '128.5' }),
      line(EQUITY, 'CREDIT', '6.42'),
    ],
  });
  expect(saved.status()).toBe(200);
  const read = (await (await caller.get(`${SEEDED}/lines`)).json()) as { items: object[] };
  expect(read.items).toHaveLength(2);
  expect(read.items[0]).toMatchObject({
    exchange_rate: '128.5000000000',
    functional_amount: '6.420000',
  });
});

test('judges the content at submit, in order, then waits for someone else', async ({ request }) => {
  const caller = await run(request, 'opening-draft-as-preparer');
  let version = 4;
  const replace = async (lines: object[]) => {
    const saved = await caller.put(`${SEEDED}/lines`, { row_version: version, lines });
    expect(saved.status()).toBe(200);
    version += 1;
  };
  const amend = async (opening_date: string) => {
    expect((await caller.patch(SEEDED, { row_version: version, opening_date })).status()).toBe(200);
    version += 1;
  };
  await amend('30-06-2026');
  await refused(await caller.post(`${SEEDED}/submit`), 409, 'fiscal_period_closed');
  await amend('31-08-2026');
  await replace(BALANCED.slice(0, 1));
  await refused(await caller.post(`${SEEDED}/submit`), 422, 'opening_batch_empty');
  await replace([line(CASH, 'DEBIT', '100.00'), line(EQUITY, 'CREDIT', '99.00')]);
  await refused(await caller.post(`${SEEDED}/submit`), 422, 'opening_batch_unbalanced');
  await replace([
    line(glAccountIdForCode('1000-2.1'), 'DEBIT', '100.00'),
    line(EQUITY, 'CREDIT', '100.00'),
  ]);
  await refused(
    await caller.post(`${SEEDED}/submit`),
    422,
    'opening_subledger_detail_unavailable',
    'No module answers for the TELLER_CASH subsidiary ledger yet, so an opening batch cannot open that control account.',
  );
  await replace(BALANCED);
  const submitted = (await (await caller.post(`${SEEDED}/submit`)).json()) as Batch;
  // Submitting clears the last rejection.
  expect(submitted).toMatchObject({
    status: 'PENDING_APPROVAL',
    status_reason: null,
    decided_by: null,
  });
  await refused(await caller.post(`${SEEDED}/submit`), 409, 'opening_batch_not_editable');
  await refused(await caller.post(`${SEEDED}/cancel`, {}), 409, 'opening_batch_not_editable');
});

test('approve posts one balanced journal per branch under one request', async ({ request }) => {
  const caller = await run(request, 'opening-pending-as-approver');
  await refused(
    await caller.post(`${SEEDED}/reject`, { reason: ' ' }),
    422,
    'opening_reject_reason_required',
  );
  const approved = (await (await caller.post(`${SEEDED}/approve`, {})).json()) as Batch & {
    journals: { journal_entry_id: string; branch_id: string | null }[];
  };
  expect(approved.status).toBe('POSTED');
  expect(approved.journals.map((journal) => journal.branch_id)).toEqual([null, IDS.westlands]);
  for (const journal of approved.journals) {
    const url = api(`/accounting/journals/${journal.journal_entry_id}`);
    const entry = (await (await caller.get(url)).json()) as {
      entry_type: string;
      posting_date: string;
      lines: { side: string; functional_amount: string; account_id: string }[];
    };
    expect(entry).toMatchObject({ entry_type: 'OPENING', posting_date: '31-08-2026' });
    const cents = (side: string) =>
      entry.lines
        .filter((posted) => posted.side === side)
        .reduce(
          (sum, posted) => sum + BigInt(posted.functional_amount.replace('.', '')),
          BigInt(0),
        );
    expect(cents('DEBIT')).toBe(cents('CREDIT'));
    expect(entry.lines.some((posted) => posted.account_id === OPENING_INTER_BRANCH_ID)).toBe(true);
    const lineage = (await (await caller.get(`${url}/lineage`)).json()) as {
      posting_request: object;
    };
    expect(lineage.posting_request).toMatchObject({
      id: approved.posting_request_id,
      source_entity_type: 'OPENING_BALANCE_BATCH',
      source_entity_id: approved.id,
    });
  }
  const read = (await (await caller.get(SEEDED)).json()) as Batch;
  expect(read).toMatchObject({
    journals: approved.journals,
    total_debit: '500000.000000',
    people: expect.arrayContaining([{ id: read.created_by, display_name: expect.any(String) }]),
  });
  // Each names the others, the first one first.
  const last = api(`/accounting/journals/${approved.journals[1]?.journal_entry_id ?? ''}`);
  expect(await (await caller.get(last)).json()).toMatchObject({
    posting_journals: approved.journals,
    reversed_only_by: null,
  });
});

test('lists everything a submission would refuse, and its maker takes it back', async ({
  request,
}) => {
  const maker = await run(request, 'opening-draft-as-preparer');
  const readiness = async () => (await maker.get(`${SEEDED}/readiness`)).json() as Promise<unknown>;
  await maker.put(`${SEEDED}/lines`, {
    row_version: 4,
    lines: [line(CASH, 'DEBIT', '100.00'), line(EQUITY, 'CREDIT', '99.00')],
  });
  await maker.patch(SEEDED, { row_version: 5, opening_date: '30-06-2026' });
  expect(await readiness()).toEqual({
    ready: false,
    problems: [
      {
        code: 'accounting.fiscal_period_closed',
        detail: 'The fiscal period is closed.',
        line_number: null,
      },
      {
        code: 'accounting.opening_batch_unbalanced',
        detail: 'The batch does not balance.',
        line_number: null,
      },
    ],
  });
  await maker.patch(SEEDED, { row_version: 6, opening_date: '31-08-2026' });
  await maker.put(`${SEEDED}/lines`, { row_version: 7, lines: BALANCED });
  expect(await readiness()).toEqual({ ready: true, problems: [] });

  await refused(
    await maker.post(`${SEEDED}/withdraw`),
    409,
    'opening_batch_transition_not_allowed',
  );
  await maker.post(`${SEEDED}/submit`);
  await refused(
    await maker.post(`${SEEDED}/withdraw`, { row_version: 1 }),
    409,
    'opening_batch_stale',
  );
  const back = (await (await maker.post(`${SEEDED}/withdraw`, { row_version: 9 })).json()) as Batch;
  expect(back).toMatchObject({ status: 'DRAFT', submitted_by: null, submitted_at: null });

  const administrator = await run(request, 'opening-pending-as-approver');
  expect(await (await administrator.get(`${SEEDED}/readiness`)).json()).toEqual({
    ready: true,
    problems: [],
  });
  const posted = await run(request, 'opening-posted-as-administrator');
  await refused(
    await posted.get(`${SEEDED}/readiness`),
    409,
    'opening_batch_transition_not_allowed',
  );
});

test('the two-person rules, and reversing the whole batch', async ({ request }) => {
  const maker = await run(request, 'opening-pending-as-preparer');
  await refused(await maker.post(`${SEEDED}/approve`, {}), 403, 'forbidden');

  const administrator = await run(request, 'opening-draft-as-administrator');
  await refused(
    await administrator.put(`${SEEDED}/lines`, { row_version: 0, lines: BALANCED }),
    403,
    'opening_batch_not_the_maker',
  );
  await refused(
    await administrator.post(`${SEEDED}/cancel-stranded`, {}),
    422,
    'draft_cancel_reason_required',
  );
  const cancelled = await administrator.post(`${SEEDED}/cancel-stranded`, { reason: 'They left' });
  expect(await cancelled.json()).toMatchObject({ status: 'CANCELLED', status_reason: 'They left' });

  const reverser = await run(request, 'opening-posted-as-administrator');
  await refused(
    await reverser.post(`${SEEDED}/reverse`, {}),
    422,
    'opening_reversal_reason_required',
  );
  const reversed = (await (
    await reverser.post(`${SEEDED}/reverse`, { reason: 'Wrong file' })
  ).json()) as Batch & { journals: { journal_entry_id: string }[] };
  expect(reversed).toMatchObject({ status: 'REVERSED', status_reason: null });
  expect(reversed.journals).toHaveLength(2);
  const first = reversed.journals[0]?.journal_entry_id ?? '';
  expect(await (await reverser.get(api(`/accounting/journals/${first}`))).json()).toMatchObject({
    entry_type: 'REVERSAL',
    posting_date: '31-08-2026',
    narrative: 'Wrong file',
  });
  // An opening and its reversal don't count as trading, so a new batch may start.
  expect((await reverser.post(BATCHES, {})).status()).toBe(201);
});

test.describe('import', () => {
  const HEADER =
    'account_code,branch_code,currency,direction,amount,exchange_rate,subledger_item_count';
  const file = (...rows: string[]) => [HEADER, ...rows].join('\n');

  test("replaces every line, reading a spreadsheet's line ends and mark", async ({ request }) => {
    const caller = await run(request, 'opening-draft-as-preparer');
    const csv = `\uFEFF${file('1000-1.2,,KES,DEBIT,129.50,,', ' 3000-1.1 ,,KES,CREDIT,129.50,1,7')}\n`;
    const response = await caller.post(`${SEEDED}/import`, {
      row_version: 4,
      csv: csv.replaceAll('\n', '\r\n'),
    });
    expect(response.status()).toBe(200);
    expect(((await response.json()) as Batch).row_version).toBe(5);
    const { items } = (await (await caller.get(`${SEEDED}/lines`)).json()) as { items: unknown[] };
    expect(items).toMatchObject([
      { line_number: 1, account_id: CASH, branch_id: null, side: 'DEBIT', amount: '129.500000' },
      { line_number: 2, account_id: EQUITY, side: 'CREDIT', subledger_item_count: 7 },
    ]);
  });

  test('reports the rows of the file, and layout problems before any rule', async ({ request }) => {
    const caller = await run(request, 'opening-draft-as-preparer');
    const send = (csv: string) => caller.post(`${SEEDED}/import`, { row_version: 4, csv });
    const code = 'opening_import_invalid';
    await refused(await send('code\n1'), 422, code, 'Row 1: header_invalid.');
    const unknown = '9999,,KES,DEBIT,1.00,,';
    await refused(
      await send(
        file(
          unknown,
          '1000-1.2,,KES,DEBIT,"1,000",,',
          '1000-1.2,,KES,DEBIT,1',
          '1000-1.2,,KES,debit,1.00,,',
          '1000-1.2,,KES,DEBIT,-1.00,,',
        ),
      ),
      422,
      code,
      'Row 3: quote_not_supported. Row 4: column_count. Row 5: direction_invalid. Row 6: number_invalid.',
    );
    await refused(
      await send(file(unknown, '1000-1.2,NOPE,KES,DEBIT,1.00,,', '1000-3.2,,USD,DEBIT,1.00,,')),
      422,
      code,
      'Row 2: account_unknown. Row 3: branch_unknown. Row 4: rate_invalid.',
    );
    const many = (count: number) => file(...Array.from({ length: count }, () => unknown));
    const listed = Array.from({ length: 20 }, (_, n) => `Row ${String(n + 2)}: account_unknown.`);
    await refused(await send(many(25)), 422, code, `${listed.join(' ')} and 5 more.`);
    await refused(await send(HEADER), 422, 'opening_batch_empty');
    await refused(await send(many(2001)), 422, 'opening_batch_too_large');
    await refused(
      await caller.post(`${SEEDED}/import`, { row_version: 3, csv: HEADER }),
      409,
      'opening_batch_stale',
    );
    await refused(
      await caller.post(`${SEEDED}/import`, { row_version: 4, csv: '' }),
      400,
      'validation_failed',
    );
  });
});
