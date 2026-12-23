import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mappingSetSeedId } from './fake-api/routes/account-mappings.mts';
import { glAccountIdForCode } from './fake-api/routes/gl-accounts.mts';
import { postingRuleSeedId, ruleVersionSeedId } from './fake-api/routes/posting-rules.mts';
import { IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

// The posting rule routes of the fake API (completion contract section 10), at the API level.

const RULES = '/accounting/posting-rules';
const VERSIONS = '/accounting/posting-rule-versions';
const DEPOSIT = postingRuleSeedId(1);
const WITHDRAWAL = postingRuleSeedId(12);
const DEPOSIT_ACTIVE = ruleVersionSeedId(1, 2);
const DEPOSIT_PENDING = ruleVersionSeedId(1, 3);
const FEE_PENDING = ruleVersionSeedId(2, 2);
const FX_ACTIVE = ruleVersionSeedId(3, 1);
const LOAN_DRAFT = ruleVersionSeedId(4, 1);
const OTHER_DRAFT = ruleVersionSeedId(5, 1);
const OWN_PENDING = ruleVersionSeedId(6, 1);
const UNKNOWN = '99999999-9999-4999-8999-999999999999';

type Headers = Record<string, string>;
interface VersionWire {
  id: string;
  version_number: number;
  status: string;
  status_reason: string | null;
  effective_to: string | null;
  row_version: number;
  legs: Record<string, unknown>[];
}

const as = (request: APIRequestContext, scenario: ScenarioName) =>
  contextFor(request, scenario, null);
const post = (
  request: APIRequestContext,
  headers: Headers,
  path: string,
  data: unknown = {},
  key: string = randomUUID(),
) => request.post(api(path), { headers: { ...headers, 'Idempotency-Key': key }, data });
const read = async <T>(request: APIRequestContext, headers: Headers, path: string) =>
  (await (await request.get(api(path), { headers })).json()) as T;

async function expectProblem(response: APIResponse, status: number, code: string) {
  expect([response.status(), ((await response.json()) as { code: string }).code]).toEqual([
    status,
    code,
  ]);
}

const leg = (side: string, code: string, fields: object = {}) => ({
  side,
  account_id: glAccountIdForCode(code),
  amount_source: 'PAID',
  ...fields,
});
const LEGS = [leg('DEBIT', '1000-2.2'), leg('CREDIT', '4000-2.2')];
const draft = (legs: unknown = LEGS) => ({ effective_from: '01-10-2026', legs });
const fact = (code: string, amount: string, fields: object = {}) => ({
  code,
  amount,
  currency_code: 'KES',
  ...fields,
});

test.describe('fake API posting rules', () => {
  test('pages the rules by code and filters by the whole event code', async ({ request }) => {
    const headers = await as(request, 'accounting-rules-reader');
    interface Page {
      items: { code: string }[];
      next_cursor: string | null;
    }
    const first = await read<Page>(request, headers, `${RULES}?size=6`);
    expect(first.items.map((rule) => rule.code)).toEqual([
      ...['DEPOSIT', 'FEE', 'FX-SALE', 'LOAN-DISBURSEMENT', 'LOAN-REPAYMENT', 'SHARE-PURCHASE'],
    ]);
    const next = String(first.next_cursor);
    const second = await read<Page>(request, headers, `${RULES}?size=6&cursor=${next}`);
    expect(second.items).toHaveLength(6);
    // A page that is exactly full still gives a cursor, and the page behind it is empty.
    const last = String(second.next_cursor);
    expect((await read<Page>(request, headers, `${RULES}?size=6&cursor=${last}`)).items).toEqual(
      [],
    );
    const fee = await read<Page>(request, headers, `${RULES}?event_code=MEMBERSHIP_FEE`);
    expect(fee.items.map((rule) => rule.code)).toEqual(['FEE']);
    for (const query of ['?event_code=fee', '?cursor=nope', '?size=101']) {
      await expectProblem(
        await request.get(api(`${RULES}${query}`), { headers }),
        400,
        'invalid_parameter',
      );
    }
  });

  test('lists versions newest first without legs, and a version with them', async ({ request }) => {
    const headers = await as(request, 'accounting-rules-reader');
    const page = await read<{ items: VersionWire[] }>(
      request,
      headers,
      `${RULES}/${DEPOSIT}/versions`,
    );
    expect(page.items.map((version) => [version.version_number, version.status])).toEqual([
      [3, 'PENDING_APPROVAL'],
      [2, 'ACTIVE'],
      [1, 'SUPERSEDED'],
    ]);
    expect(page.items[0]).not.toHaveProperty('legs');
    const version = await read<VersionWire>(request, headers, `${VERSIONS}/${FX_ACTIVE}`);
    expect(version.legs[1]).toMatchObject({ leg_number: 2, settles_at_carrying: true });
    await expectProblem(
      await request.get(api(`${RULES}/${UNKNOWN}`), { headers }),
      404,
      'accounting.posting_rule_not_found',
    );
    await expectProblem(await post(request, headers, RULES, {}), 403, 'forbidden');
  });

  test('a view held at one branch only reads nothing: every check is tenant-wide', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-rules-branch-reader', IDS.westlands);
    const paths = [
      RULES,
      `${RULES}/${DEPOSIT}`,
      `${RULES}/${UNKNOWN}/versions`,
      `${VERSIONS}/${DEPOSIT_ACTIVE}`,
    ];
    for (const path of paths) {
      const response = await request.get(api(path), { headers });
      expect([response.status(), await response.json()]).toEqual([
        403,
        expect.objectContaining({ detail: 'Missing permission: posting_rule.view.' }),
      ]);
    }
  });

  test('creates a rule once, and refuses the same code or the same event', async ({ request }) => {
    const headers = await as(request, 'accounting-rules-as-accountant');
    const body = { code: 'NEW', name: 'New', selector: { event_code: 'NEW_EVENT' } };
    const created = await post(request, headers, RULES, body);
    expect(created.status()).toBe(201);
    expect(created.headers().location).toContain('/api/v1/accounting/posting-rules/');
    for (const other of [
      { ...body, selector: { event_code: 'OTHER' } },
      { ...body, code: 'OTHER' },
    ]) {
      await expectProblem(
        await post(request, headers, RULES, other),
        409,
        'accounting.posting_rule_duplicate',
      );
    }
  });

  test('checks a draft in order: the rule, the version in progress, then the accounts', async ({
    request,
  }) => {
    const headers = await as(request, 'accounting-rules-as-accountant');
    const create = (rule: string, body: unknown) =>
      post(request, headers, `${RULES}/${rule}/versions`, body);
    const closed = [leg('DEBIT', '1000'), leg('CREDIT', '4000-2.2')];
    await expectProblem(await create(UNKNOWN, draft()), 404, 'accounting.posting_rule_not_found');
    await expectProblem(
      await create(DEPOSIT, draft(closed)),
      409,
      'accounting.posting_rule_version_in_progress',
    );
    await expectProblem(
      await create(WITHDRAWAL, draft(closed)),
      422,
      'accounting.account_not_postable',
    );
    await expectProblem(
      await create(WITHDRAWAL, draft([leg('DEBIT', '4000-2.1')])),
      422,
      'accounting.fx_realised_account_restricted',
    );
    await expectProblem(
      await create(WITHDRAWAL, draft([{ rounding: true, ...leg('DEBIT', '1000-2.2') }])),
      422,
      'accounting.posting_rule_legs_invalid',
    );
    await expectProblem(await create(WITHDRAWAL, draft([])), 400, 'validation_failed');
    // Legs that can't balance are saved as a draft all the same.
    const oneSided = await create(WITHDRAWAL, draft([leg('DEBIT', '1000-2.2')]));
    expect(oneSided.status()).toBe(201);
    expect(((await oneSided.json()) as VersionWire).version_number).toBe(2);
  });

  test('only the author amends a draft, and only the version they read', async ({ request }) => {
    const headers = await as(request, 'accounting-rules-as-accountant');
    const amend = (id: string, body: object) =>
      request.patch(api(`${VERSIONS}/${id}`), {
        headers: { ...headers, 'Idempotency-Key': randomUUID() },
        data: body,
      });
    const change = { ...draft(), row_version: 0 };
    await expectProblem(
      await amend(OTHER_DRAFT, change),
      403,
      'accounting.posting_rule_not_the_maker',
    );
    await expectProblem(
      await amend(DEPOSIT_PENDING, change),
      409,
      'accounting.posting_rule_version_not_editable',
    );
    await expectProblem(
      await amend(LOAN_DRAFT, { ...change, row_version: 5 }),
      409,
      'accounting.posting_rule_version_stale',
    );
    const saved = (await (await amend(LOAN_DRAFT, change)).json()) as VersionWire;
    expect(saved).toMatchObject({ row_version: 1, legs: [{ side: 'DEBIT' }, { side: 'CREDIT' }] });
  });

  test('a submission needs sound legs and a sample for each amount that balances', async ({
    request,
  }) => {
    const headers = await as(request, 'accounting-rules-as-accountant');
    const submit = (id: string, facts?: unknown[], more: object = {}) =>
      post(request, headers, `${VERSIONS}/${id}/submit`, { preview_facts: facts, ...more });
    const loan = (reference: string | null) =>
      fact('PRINCIPAL', '1000.01', { position_reference: reference });
    for (const [facts, code] of [
      [undefined, 'posting_rule_preview_required'],
      [[fact('OTHER', '1')], 'posting_rule_fact_unused'],
      [[loan('L'), loan('L')], 'posting_rule_fact_duplicated'],
      [[fact('PRINCIPAL', '0', { position_reference: 'L' })], 'amount_not_positive'],
      [[loan(null)], 'control_account_reference_required'],
      [[{ ...loan('L'), currency_code: 'USD' }], 'leg_currency_not_account_currency'],
    ] as const) {
      await expectProblem(
        await submit(LOAN_DRAFT, facts ? [...facts] : undefined),
        422,
        `accounting.${code}`,
      );
    }
    await expectProblem(
      await submit(LOAN_DRAFT, [loan('L')], { mapping_set_id: UNKNOWN }),
      404,
      'accounting.mapping_set_not_found',
    );
    const key = randomUUID();
    const path = `${VERSIONS}/${LOAN_DRAFT}/submit`;
    const body = { preview_facts: [loan('LN-1')], mapping_set_id: mappingSetSeedId(1) };
    const sent = await post(request, headers, path, body, key);
    expect(((await sent.json()) as VersionWire).status).toBe('PENDING_APPROVAL');
    expect((await post(request, headers, path, body, key)).status()).toBe(200);
    await expectProblem(
      await post(request, headers, path, body),
      409,
      'accounting.posting_rule_transition_not_allowed',
    );
  });

  test('approving closes the current version the day before, once a second person decides', async ({
    request,
  }) => {
    const headers = await as(request, 'accounting-rules-as-approver');
    const approved = await post(request, headers, `${VERSIONS}/${DEPOSIT_PENDING}/approve`);
    expect((await approved.json()) as VersionWire).toMatchObject({ status: 'ACTIVE' });
    const old = await read<VersionWire>(request, headers, `${VERSIONS}/${DEPOSIT_ACTIVE}`);
    expect(old).toMatchObject({
      status: 'SUPERSEDED',
      effective_to: '31-12-2026',
      status_reason: 'Superseded by version 3',
    });
    // The current version starts later than this one.
    await expectProblem(
      await post(request, headers, `${VERSIONS}/${FEE_PENDING}/approve`),
      409,
      'accounting.posting_rule_window_invalid',
    );
    const self = await as(request, 'accounting-rules-as-all-roles');
    await expectProblem(
      await post(request, self, `${VERSIONS}/${OWN_PENDING}/approve`),
      403,
      'accounting.posting_rule_self_approval',
    );
  });

  test('returning, cancelling and retiring take a reason and follow their own rules', async ({
    request,
  }) => {
    const headers = await as(request, 'accounting-rules-as-approver');
    const move = (id: string, verb: string, body: object) =>
      post(request, headers, `${VERSIONS}/${id}/${verb}`, body);
    await expectProblem(
      await move(UNKNOWN, 'reject', {}),
      422,
      'accounting.posting_rule_reason_required',
    );
    const returned = await move(DEPOSIT_PENDING, 'reject', { reason: 'Use the till' });
    expect((await returned.json()) as VersionWire).toMatchObject({
      status: 'DRAFT',
      status_reason: 'Use the till',
    });
    const cancelled = await move(LOAN_DRAFT, 'cancel', { reason: 'Not needed' });
    expect(((await cancelled.json()) as VersionWire).status).toBe('CANCELLED');

    await expectProblem(
      await move(DEPOSIT_ACTIVE, 'retire', { reason: 'Old', effective_to: '31-12-2026' }),
      403,
      'accounting.posting_rule_self_approval',
    );
    const other = await as(request, 'accounting-rules-as-all-roles');
    const retire = (body: object) =>
      post(request, other, `${VERSIONS}/${DEPOSIT_ACTIVE}/retire`, { reason: 'Old', ...body });
    await expectProblem(await retire({}), 422, 'accounting.posting_rule_effective_to_required');
    await expectProblem(
      await retire({ effective_to: '06-09-2026' }),
      422,
      'accounting.posting_rule_window_invalid',
    );
    expect(
      (await (await retire({ effective_to: '07-09-2026' })).json()) as VersionWire,
    ).toMatchObject({ status: 'RETIRED', effective_to: '07-09-2026' });
  });

  test('a preview answers with the legs and the first problem, and changes nothing', async ({
    request,
  }) => {
    const headers = await as(request, 'accounting-rules-reader');
    const preview = (id: string, facts: unknown[], more: object = {}) =>
      post(request, headers, `${VERSIONS}/${id}/preview`, { facts, ...more });
    const kes = fact('KES_RECEIVED', '1295');
    const usd = (rate: string | null) =>
      fact('USD_SOLD', '10', { currency_code: 'USD', functional_per_unit_rate: rate });
    const good = (await (await preview(FX_ACTIVE, [kes, usd('129.5')])).json()) as object;
    expect(good).toMatchObject({
      version: { version_number: 1 },
      rule: { code: 'FX-SALE' },
      functional_currency: 'KES',
      selector_matches_facts_currency: true,
      legs: [
        { side: 'DEBIT', amount: '1295.00', functional_amount: null },
        { side: 'CREDIT', amount: '10.00', currency_code: 'USD', functional_amount: '1295.00' },
      ],
      problem: null,
    });
    for (const [facts, code] of [
      [[kes, usd('130')], 'unbalanced_posting'],
      [[kes, usd(null)], 'exchange_rate_required'],
    ] as const) {
      const answer = await preview(FX_ACTIVE, [...facts]);
      expect(answer.status()).toBe(200);
      expect(((await answer.json()) as { problem: object }).problem).toMatchObject({
        code: `accounting.${code}`,
      });
      await expectProblem(
        await preview(FX_ACTIVE, [...facts], { mode: 'STRICT' }),
        422,
        `accounting.${code}`,
      );
    }
    // The facts and the shape are refused outright in either mode.
    await expectProblem(
      await preview(FX_ACTIVE, [kes]),
      422,
      'accounting.posting_rule_fact_missing',
    );
    await expectProblem(
      await preview(OTHER_DRAFT, [fact('PAID', '1')]),
      422,
      'accounting.posting_rule_legs_one_sided',
    );
    expect((await preview(FX_ACTIVE, [])).status()).toBe(400);
  });

  test('a preview of role legs needs an approved set that has every role', async ({ request }) => {
    const headers = await as(request, 'accounting-rules-reader');
    const preview = (more: object = {}) =>
      post(request, headers, `${VERSIONS}/${DEPOSIT_PENDING}/preview`, {
        facts: [fact('DEPOSIT', '50', { position_reference: 'SAV-1' })],
        ...more,
      });
    expect(await (await preview()).json()).toMatchObject({
      legs: [],
      problem: { code: 'accounting.mapping_set_required' },
    });
    for (const [id, status, code] of [
      [UNKNOWN, 404, 'mapping_set_not_found'],
      [mappingSetSeedId(2), 409, 'mapping_set_not_approved'],
      [mappingSetSeedId(1), 422, 'mapping_role_missing'],
    ] as const) {
      await expectProblem(await preview({ mapping_set_id: id }), status, `accounting.${code}`);
    }

    // A new version of the retired rule, whose roles the approved set has.
    const maker = await as(request, 'accounting-rules-as-all-roles');
    const role = (side: string, name: string) => ({
      side,
      account_role: name,
      amount_source: 'FEE',
    });
    const created = (await (
      await post(request, maker, `${RULES}/${WITHDRAWAL}/versions`, {
        ...draft([role('DEBIT', 'CASH'), role('CREDIT', 'FEES')]),
      })
    ).json()) as VersionWire;
    const mapped = await post(request, maker, `${VERSIONS}/${created.id}/preview`, {
      facts: [fact('FEE', '50')],
      mapping_set_id: mappingSetSeedId(1),
    });
    expect(await mapped.json()).toMatchObject({
      legs: [
        { account_id: glAccountIdForCode('1000-2.2'), side: 'DEBIT', amount: '50.00' },
        { account_id: glAccountIdForCode('4000-2.2'), side: 'CREDIT', amount: '50.00' },
      ],
      problem: null,
    });
  });

  test('a dry run picks the version in force on the date, and refuses when none is', async ({
    request,
  }) => {
    const headers = await as(request, 'accounting-rules-reader');
    const run = (event: string, date: string, facts: unknown[], more: object = {}) =>
      post(request, headers, `${RULES}/dry-run`, {
        event_code: event,
        posting_date: date,
        facts,
        ...more,
      });
    const deposit = [fact('DEPOSIT', '50', { position_reference: 'SAV-1' })];
    const chosen = async (response: Promise<APIResponse>) =>
      ((await (await response).json()) as { posting_rule_version_id: string })
        .posting_rule_version_id;
    expect(await chosen(run('SAVINGS_DEPOSIT', '07-09-2026', deposit))).toBe(DEPOSIT_ACTIVE);
    // A replaced version still answers for its own days.
    expect(await chosen(run('SAVINGS_DEPOSIT', '30-06-2026', [fact('AMOUNT', '50')]))).toBe(
      ruleVersionSeedId(1, 1),
    );
    for (const [event, date] of [
      ['SAVINGS_DEPOSIT', '31-12-2025'],
      ['SAVINGS_WITHDRAWAL', '01-09-2026'],
      ['LOAN_REPAYMENT', '01-10-2026'],
    ] as const) {
      await expectProblem(
        await run(event, date, deposit),
        422,
        'accounting.posting_rule_not_found',
      );
    }
    // STRICT unless told otherwise, unlike the preview.
    const bare = [fact('DEPOSIT', '50')];
    await expectProblem(
      await run('SAVINGS_DEPOSIT', '07-09-2026', bare),
      422,
      'accounting.control_account_reference_required',
    );
    const reported = await run('SAVINGS_DEPOSIT', '07-09-2026', bare, { mode: 'REPORT_PROBLEM' });
    expect(reported.status()).toBe(200);
    await expectProblem(
      await run('NOTHING', '07-09-2026', bare, { mapping_set_id: UNKNOWN }),
      404,
      'accounting.mapping_set_not_found',
    );
  });
});
