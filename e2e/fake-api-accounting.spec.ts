import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { withViews } from '../auth/permission-views';
import { ProblemError, type Problem } from './fake-api/http.mts';
import { keysetPage } from './fake-api/keyset.mts';
import { glAccountIdForCode } from './fake-api/routes/gl-accounts.mts';
import {
  closeRequestSeedId,
  fiscalPeriodSeedId,
  fiscalYearSeedId,
} from './fake-api/routes/fiscal-calendar.mts';
import { journalEntrySeedId, postingRequestSeedId } from './fake-api/ledger.mts';
import { sealLedgerCursor } from './fake-api/report-cursor.mts';
import { manualJournalSeedId } from './fake-api/routes/manual-journals.mts';
import {
  ACCOUNTING_BASELINE,
  ACCOUNTING_SCENARIO_IDS,
  ACCOUNTING_SETS,
  IDS,
  type ScenarioName,
} from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

// Slice 1 fake-API tests (API level only; the browser shell tests come in a later step).
//
// `keysetPage` is pure, and no accounting route exists in the fake yet (`routes/accounting.mts` is
// empty until slices 2-6 add theirs), so it is exercised by importing it here rather than through
// a route. A throwaway route registered inside one run would need a change to the server's route
// table that no slice needs, so it was not added.

/** The codes the accounting areas own; `/auth/me` reports them with the rest of the member's. */
const ACCOUNTING_CODE =
  /^(gl_account|journal|fiscal_period|accounting_report|accounting_draft|posting_rule|reconciliation)\./;

type Codes = readonly string[];

const MEMBERS: readonly [scenario: ScenarioName, codes: Codes][] = [
  ['accounting-as-accountant', ACCOUNTING_SETS.accountant],
  ['accounting-as-approver', ACCOUNTING_SETS.approver],
  ['accounting-as-controller', ACCOUNTING_SETS.controller],
  [
    'accounting-as-all-roles',
    [...ACCOUNTING_SETS.accountant, ...ACCOUNTING_SETS.approver, ...ACCOUNTING_SETS.controller],
  ],
  ['accounting-as-no-accounting', []],
];

/** The problem a read refused with; fails the test if it did not refuse with a problem. */
function refusal(read: () => unknown): Problem {
  try {
    read();
  } catch (error) {
    if (error instanceof ProblemError) {
      return error.problem;
    }
    throw error;
  }
  throw new Error('expected the read to be refused');
}

test.describe('fake API accounting (slice 1)', () => {
  for (const [scenario, codes] of MEMBERS) {
    test(`${scenario}: /auth/me holds the baseline and exactly its accounting set`, async ({
      request,
    }) => {
      const headers = await contextFor(request, scenario, null);
      const me = (await (await request.get(api('/auth/me'), { headers })).json()) as {
        permissions: string[];
      };
      const accounting = me.permissions.filter((code) => ACCOUNTING_CODE.test(code));
      expect(accounting).toEqual([...new Set(codes)].sort());
      expect(me.permissions).toEqual([...new Set([...ACCOUNTING_BASELINE, ...codes])].sort());
    });
  }

  test('the default tenant actor holds no accounting code', async ({ request }) => {
    const headers = await contextFor(request, 'accounting', null);
    const me = (await (await request.get(api('/auth/me'), { headers })).json()) as {
      permissions: string[];
    };
    expect(me.permissions.filter((code) => ACCOUNTING_CODE.test(code))).toEqual([]);
  });

  test('each accounting set grants the views its mutations are paired with', () => {
    for (const [name, codes] of Object.entries(ACCOUNTING_SETS)) {
      expect(withViews([...codes]).sort(), name).toEqual([...codes].sort());
    }
  });
});

test.describe('fake API keyset paging (contract A.2)', () => {
  const items = Array.from({ length: 60 }, (_, index) => index);

  test('pages through items with an opaque cursor, default size 25, last page without one', () => {
    const first = keysetPage(items, new URLSearchParams());
    expect(first.items).toEqual(items.slice(0, 25));
    expect(first.page_size).toBe(25);
    expect(first.next_cursor).toMatch(/^[A-Za-z0-9_-]+$/);

    const second = keysetPage(items, new URLSearchParams({ cursor: first.next_cursor ?? '' }));
    expect(second.items).toEqual(items.slice(25, 50));

    const last = keysetPage(
      items,
      new URLSearchParams({ cursor: second.next_cursor ?? '', size: '100' }),
    );
    expect(last).toEqual({ items: items.slice(50), next_cursor: null, page_size: 100 });
  });

  test('applies a default size other than 25 when the caller gives one', () => {
    expect(keysetPage(items, new URLSearchParams(), 10).page_size).toBe(10);
    expect(keysetPage(items, new URLSearchParams(), 10).items).toHaveLength(10);
  });

  test('an empty list is one page with no cursor', () => {
    expect(keysetPage([], new URLSearchParams())).toEqual({
      items: [],
      next_cursor: null,
      page_size: 25,
    });
  });

  test('refuses a malformed or hand-edited cursor as 400 invalid_parameter', () => {
    // 'AAA' decodes to bytes that are not digits; 'MA==' is padded, not the canonical form.
    for (const cursor of ['not a cursor', '%%%', 'AAA', 'MA==']) {
      expect(
        refusal(() => keysetPage(items, new URLSearchParams({ cursor }))),
        cursor,
      ).toMatchObject({
        status: 400,
        code: 'invalid_parameter',
        detail: 'The cursor is not valid.',
      });
    }
  });

  test('refuses a size outside 1-100 or not a whole number as 400 invalid_parameter', () => {
    for (const size of ['0', '101', '-1', '2.5', 'abc']) {
      expect(
        refusal(() => keysetPage(items, new URLSearchParams({ size }))),
        size,
      ).toMatchObject({ status: 400, code: 'invalid_parameter' });
    }
  });
});

test.describe('keysetPage full-page cursors (chart and manual-journal lists, contract A.2)', () => {
  const items = Array.from({ length: 50 }, (_, index) => index);

  test('returns a cursor after a full last page, and an empty page after it', () => {
    const second = keysetPage(
      items,
      new URLSearchParams({
        cursor: keysetPage(items, new URLSearchParams(), 25).next_cursor ?? '',
      }),
      25,
      { cursorWhenFull: true },
    );
    expect(second.items).toHaveLength(25);
    expect(second.next_cursor).not.toBeNull();

    const third = keysetPage(items, new URLSearchParams({ cursor: second.next_cursor ?? '' }), 25, {
      cursorWhenFull: true,
    });
    expect(third.items).toEqual([]);
    expect(third.next_cursor).toBeNull();
  });
});

// Accounting slice 2: the chart of accounts (contract section B). The chart is seeded per run:
// 60 accounts, of which 59 are listed (one is CANCELLED, which the list omits), codes in code order.
// Tests address accounts by code, never by id, so they do not depend on the seed's id scheme.

const GL_ACCOUNTS = api('/accounting/gl-accounts');

interface GlAccountWire {
  id: string;
  code: string;
  name: string;
  status: string;
  is_control_account: boolean;
  row_version: number;
  parent_account_id: string | null;
}

interface GlAccountPageWire {
  items: GlAccountWire[];
  next_cursor: string | null;
  page_size: number;
}

/** Every problem body a refused call answers with. */
async function problemOf(response: { status(): number; json(): Promise<unknown> }) {
  return {
    status: response.status(),
    body: (await response.json()) as Problem,
  };
}

/** The seeded account with `code`, read from the list (the seed keeps codes unique). */
async function accountByCode(
  request: APIRequestContext,
  headers: Record<string, string>,
  code: string,
): Promise<GlAccountWire> {
  let cursor: string | null = null;
  let guard = 0;
  do {
    const query = new URLSearchParams({ size: '100' });
    if (cursor !== null) query.set('cursor', cursor);
    const page = (await (
      await request.get(`${GL_ACCOUNTS}?${query.toString()}`, { headers })
    ).json()) as GlAccountPageWire;
    const found = page.items.find((account) => account.code === code);
    if (found) return found;
    cursor = page.next_cursor;
    guard += 1;
  } while (cursor !== null && guard < 10);
  throw new Error(`no seeded account ${code}`);
}

test.describe('fake API chart of accounts (slice 2, contract B)', () => {
  test('pages the 59 listed accounts 25 at a time by next_cursor, ending with a null cursor', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-approver', null);
    const first = (await (await request.get(GL_ACCOUNTS, { headers })).json()) as GlAccountPageWire;
    expect(first.page_size).toBe(25);
    expect(first.items).toHaveLength(25);
    expect(first.next_cursor).not.toBeNull();

    const second = (await (
      await request.get(`${GL_ACCOUNTS}?cursor=${first.next_cursor ?? ''}`, { headers })
    ).json()) as GlAccountPageWire;
    expect(second.items).toHaveLength(25);
    expect(second.next_cursor).not.toBeNull();

    const third = (await (
      await request.get(`${GL_ACCOUNTS}?cursor=${second.next_cursor ?? ''}`, { headers })
    ).json()) as GlAccountPageWire;
    expect(third.items).toHaveLength(9);
    expect(third.next_cursor).toBeNull();

    const codes = [...first.items, ...second.items, ...third.items].map((account) => account.code);
    expect(codes).toHaveLength(59);
    expect([...codes].sort()).toEqual(codes);
    expect(codes).not.toContain('6000-1.2');
  });

  test('a full last page is followed by an empty page with a null cursor, not an error', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-approver', null);
    const whole = (await (
      await request.get(`${GL_ACCOUNTS}?size=59`, { headers })
    ).json()) as GlAccountPageWire;
    expect(whole.items).toHaveLength(59);
    expect(whole.next_cursor).not.toBeNull();

    const after = await request.get(`${GL_ACCOUNTS}?size=59&cursor=${whole.next_cursor ?? ''}`, {
      headers,
    });
    expect(after.status()).toBe(200);
    expect(await after.json()).toEqual({ items: [], next_cursor: null, page_size: 59 });
  });

  test('control=true returns only the five control accounts, control=false the rest', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-approver', null);
    const controls = (await (
      await request.get(`${GL_ACCOUNTS}?control=true&size=100`, { headers })
    ).json()) as GlAccountPageWire;
    expect(controls.items.map((account) => account.code)).toEqual([
      '1000-1.1',
      '1000-2.1',
      '1000-3.1',
      '2000-1.1',
      '2000-2.1',
    ]);
    expect(controls.items.every((account) => account.is_control_account)).toBe(true);

    const others = (await (
      await request.get(`${GL_ACCOUNTS}?control=false&size=100`, { headers })
    ).json()) as GlAccountPageWire;
    expect(others.items).toHaveLength(54);
    expect(others.items.some((account) => account.is_control_account)).toBe(false);
  });

  test('a malformed cursor is 400 invalid_parameter, and a bad size or control is refused', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-approver', null);
    const badCursor = await problemOf(
      await request.get(`${GL_ACCOUNTS}?cursor=${encodeURIComponent('not a code!')}`, { headers }),
    );
    expect(badCursor).toMatchObject({ status: 400, body: { code: 'invalid_parameter' } });

    for (const size of ['0', '101']) {
      expect(
        await problemOf(await request.get(`${GL_ACCOUNTS}?size=${size}`, { headers })),
      ).toMatchObject({ status: 422, body: { code: 'accounting.gl_account_invalid_page_size' } });
    }
    expect(
      await problemOf(await request.get(`${GL_ACCOUNTS}?control=maybe`, { headers })),
    ).toMatchObject({ status: 400, body: { code: 'invalid_parameter' } });
  });

  test('without gl_account.view the list and the record are 403 forbidden', async ({ request }) => {
    const headers = await contextFor(request, 'accounting-as-no-accounting', null);
    expect(await problemOf(await request.get(GL_ACCOUNTS, { headers }))).toMatchObject({
      status: 403,
      body: { code: 'forbidden' },
    });
  });

  test('a record and its ancestry: root first, the account itself excluded', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-approver', null);
    const account = await accountByCode(request, headers, '1000-1.1');
    const record = await request.get(`${GL_ACCOUNTS}/${account.id}`, { headers });
    expect(record.status()).toBe(200);
    expect(await record.json()).toMatchObject({ code: '1000-1.1', status: 'ACTIVE' });

    const ancestry = (await (
      await request.get(`${GL_ACCOUNTS}/${account.id}/ancestry`, { headers })
    ).json()) as { items: GlAccountWire[] };
    expect(ancestry.items.map((item) => item.code)).toEqual(['1000', '1000-1']);

    const unknown = await problemOf(
      await request.get(`${GL_ACCOUNTS}/${randomUUID()}`, { headers }),
    );
    expect(unknown).toMatchObject({
      status: 404,
      body: { code: 'accounting.gl_account_not_found' },
    });
  });

  test('create answers 201 with a Location, then the maker cannot approve their own account', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-all-roles', null);
    const created = await request.post(GL_ACCOUNTS, {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: {
        code: 'TEST.1-A_x',
        name: 'Suspense for tests',
        account_class: 'ASSET',
        usage: 'POSTABLE',
        currency_code: 'KES',
      },
    });
    expect(created.status()).toBe(201);
    expect(created.headers().location).toMatch(
      /\/api\/v1\/accounting\/gl-accounts\/[0-9a-f-]{36}$/,
    );
    const draft = (await created.json()) as GlAccountWire & {
      status: string;
      normal_balance: string;
    };
    expect(draft).toMatchObject({ code: 'TEST.1-A_x', status: 'DRAFT', row_version: 1 });
    expect(draft.normal_balance).toBe('DEBIT');

    const submitted = await request.post(`${GL_ACCOUNTS}/${draft.id}/submit`, {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: {},
    });
    expect(submitted.status()).toBe(200);
    expect(await submitted.json()).toMatchObject({ status: 'PENDING_APPROVAL' });

    const selfApproval = await problemOf(
      await request.post(`${GL_ACCOUNTS}/${draft.id}/approve`, {
        headers: { ...headers, 'Idempotency-Key': randomUUID() },
        data: { reason: 'Looks right to me' },
      }),
    );
    expect(selfApproval).toMatchObject({
      status: 403,
      body: { code: 'accounting.gl_account_self_approval' },
    });
    const stillPending = await request.get(`${GL_ACCOUNTS}/${draft.id}`, { headers });
    expect(await stillPending.json()).toMatchObject({ status: 'PENDING_APPROVAL' });
  });

  test('an approver approves the seeded pending account (submitted by another member): 200 ACTIVE', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-approver', null);
    const pending = await accountByCode(request, headers, '4000-1.1');
    expect(pending.status).toBe('PENDING_APPROVAL');

    const approved = await request.post(`${GL_ACCOUNTS}/${pending.id}/approve`, {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: {},
    });
    expect(approved.status()).toBe(200);
    expect(await approved.json()).toMatchObject({ id: pending.id, status: 'ACTIVE' });
  });

  test('replaying one Idempotency-Key returns the stored response; a different body under it is 409', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-all-roles', null);
    const key = randomUUID();
    const body = {
      code: 'REPLAY.1',
      name: 'Replayed account',
      account_class: 'EXPENSE',
      usage: 'POSTABLE',
    };
    const first = await request.post(GL_ACCOUNTS, {
      headers: { ...headers, 'Idempotency-Key': key },
      data: body,
    });
    const replay = await request.post(GL_ACCOUNTS, {
      headers: { ...headers, 'Idempotency-Key': key },
      data: body,
    });
    expect(first.status()).toBe(201);
    expect(replay.status()).toBe(201);
    expect(replay.headers()['idempotency-replayed']).toBe('true');
    expect(await replay.json()).toEqual(await first.json());

    const reused = await problemOf(
      await request.post(GL_ACCOUNTS, {
        headers: { ...headers, 'Idempotency-Key': key },
        data: { ...body, name: 'Another name' },
      }),
    );
    expect(reused.status).toBe(409);
  });

  test("an author cannot amend another member's draft; a duplicate code is 409", async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-all-roles', null);
    const draft = await accountByCode(request, headers, '5000-2.2');
    expect(draft.status).toBe('DRAFT');

    expect(
      await problemOf(
        await request.patch(`${GL_ACCOUNTS}/${draft.id}`, {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          data: { name: 'Taken over' },
        }),
      ),
    ).toMatchObject({ status: 403, body: { code: 'accounting.gl_account_not_the_maker' } });

    expect(
      await problemOf(
        await request.post(GL_ACCOUNTS, {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          data: { code: '1000-1.1', name: 'Duplicate', account_class: 'ASSET', usage: 'POSTABLE' },
        }),
      ),
    ).toMatchObject({ status: 409, body: { code: 'accounting.gl_account_duplicate_code' } });
  });

  test('the approver lacks gl_account.create: 403 forbidden; an unknown currency is 422', async ({
    request,
  }) => {
    const approver = await contextFor(request, 'accounting-as-approver', null);
    expect(
      await problemOf(
        await request.post(GL_ACCOUNTS, {
          headers: { ...approver, 'Idempotency-Key': randomUUID() },
          data: { code: 'NEW.1', name: 'Denied', account_class: 'ASSET', usage: 'POSTABLE' },
        }),
      ),
    ).toMatchObject({ status: 403, body: { code: 'forbidden' } });

    const accountant = await contextFor(request, 'accounting-as-accountant', null);
    expect(
      await problemOf(
        await request.post(GL_ACCOUNTS, {
          headers: { ...accountant, 'Idempotency-Key': randomUUID() },
          data: {
            code: 'NEW.2',
            name: 'Bad currency',
            account_class: 'ASSET',
            usage: 'POSTABLE',
            currency_code: 'ZZZ',
          },
        }),
      ),
    ).toMatchObject({ status: 422, body: { code: 'accounting.currency_invalid' } });
  });
});

// Accounting slice 3: the fiscal calendar (contract section C). The seed is per run: 24 years,
// FY2005 to FY2028, FY2026 monthly with a mix of statuses and two close requests for August. Tests
// address years and periods by their seeded ids (the helpers export the schemes) and mint their own
// run through `contextFor`, so no test depends on another's writes.

const FISCAL_YEARS = api('/accounting/fiscal-years');
const FISCAL_PERIODS = api('/accounting/fiscal-periods');
const CLOSE_REQUESTS = api('/accounting/fiscal-period-close-requests');

interface FiscalYearWire {
  id: string;
  code: string;
  start_date: string;
  end_date: string;
  status: {
    period_count: number;
    covered_days: number;
    year_days: number;
    fully_divided: boolean;
    closed: boolean;
    locked: boolean;
    periods_by_status: Record<string, number>;
  };
}

interface FiscalPeriodWire {
  id: string;
  fiscal_year_id: string;
  number: number;
  name: string;
  start_date: string;
  end_date: string;
  status: string;
}

interface CloseRequestWire {
  id: string;
  fiscal_period_id: string;
  status: string;
  close_before_period_end: boolean;
  request_reason: string;
  requested_by: string;
  requested_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_reason: string | null;
  row_version: number;
}

interface PageWire<T> {
  items: T[];
  page: {
    number: number;
    size: number;
    total_items: number;
    total_pages: number;
    has_next: boolean;
    has_previous: boolean;
  };
}

interface EvidenceWire {
  period_start: string;
  period_end: string;
  business_date: string;
  debit_total: string;
  credit_total: string;
  accounts_moved: number;
  period_end_overridden: boolean;
  accounts_revalued: number;
}

const FY2026 = fiscalYearSeedId(2026);
const FY2028 = fiscalYearSeedId(2028);
const AUGUST_PENDING = closeRequestSeedId(2);
const AUGUST_REJECTED = closeRequestSeedId(1);
const MAKER_CHECKER_OFF = 'accounting-as-controller';

test.describe('fake API fiscal calendar (slice 3, contract C)', () => {
  test('lists 24 years newest first, 20 then 4, with page totals', async ({ request }) => {
    const headers = await contextFor(request, 'accounting-as-approver', null);
    const first = (await (
      await request.get(`${FISCAL_YEARS}?size=20`, { headers })
    ).json()) as PageWire<FiscalYearWire>;
    expect(first.items).toHaveLength(20);
    expect(first.items[0]?.code).toBe('FY2028');
    expect(first.items[19]?.code).toBe('FY2009');
    expect(first.page).toEqual({
      number: 0,
      size: 20,
      total_items: 24,
      total_pages: 2,
      has_next: true,
      has_previous: false,
    });

    const second = (await (
      await request.get(`${FISCAL_YEARS}?page=1&size=20`, { headers })
    ).json()) as PageWire<FiscalYearWire>;
    expect(second.items.map((year) => year.code)).toEqual(['FY2008', 'FY2007', 'FY2006', 'FY2005']);
    expect(second.page.has_next).toBe(false);
  });

  test('a page size of 101 is 422 accounting.fiscal_calendar_page_invalid', async ({ request }) => {
    const headers = await contextFor(request, 'accounting-as-approver', null);
    expect(
      await problemOf(await request.get(`${FISCAL_YEARS}?size=101`, { headers })),
    ).toMatchObject({ status: 422, body: { code: 'accounting.fiscal_calendar_page_invalid' } });
  });

  test('FY2026 status counts every period status and is neither closed nor locked', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-approver', null);
    const year = (await (
      await request.get(`${FISCAL_YEARS}/${FY2026}`, { headers })
    ).json()) as FiscalYearWire;
    expect(year.start_date).toBe('01-01-2026');
    expect(year.end_date).toBe('31-12-2026');
    expect(year.status).toMatchObject({
      period_count: 12,
      fully_divided: true,
      closed: false,
      locked: false,
      periods_by_status: { FUTURE: 3, OPEN: 2, CLOSED: 6, LOCKED: 1 },
    });
  });

  test('FY2028 is undivided: zero periods, not fully divided', async ({ request }) => {
    const headers = await contextFor(request, 'accounting-as-approver', null);
    const year = (await (
      await request.get(`${FISCAL_YEARS}/${FY2028}`, { headers })
    ).json()) as FiscalYearWire;
    expect(year.status).toMatchObject({
      period_count: 0,
      fully_divided: false,
      closed: false,
      locked: false,
      periods_by_status: { FUTURE: 0, OPEN: 0, CLOSED: 0, LOCKED: 0 },
    });
    const periods = (await (
      await request.get(`${FISCAL_PERIODS}?fiscal_year_id=${FY2028}`, { headers })
    ).json()) as PageWire<FiscalPeriodWire>;
    expect(periods.items).toEqual([]);
  });

  test('lists FY2026 periods in date order and filters by status=OPEN', async ({ request }) => {
    const headers = await contextFor(request, 'accounting-as-approver', null);
    const all = (await (
      await request.get(`${FISCAL_PERIODS}?fiscal_year_id=${FY2026}&size=100`, { headers })
    ).json()) as PageWire<FiscalPeriodWire>;
    expect(all.items.map((period) => period.number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
    expect(all.items[0]).toMatchObject({ name: 'January 2026', start_date: '01-01-2026' });

    const open = (await (
      await request.get(`${FISCAL_PERIODS}?fiscal_year_id=${FY2026}&status=OPEN&size=100`, {
        headers,
      })
    ).json()) as PageWire<FiscalPeriodWire>;
    expect(open.items.map((period) => period.name)).toEqual(['August 2026', 'September 2026']);
  });

  test('close evidence is 200 for a closed period and 204 for an open one never closed', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-approver', null);
    const closed = await request.get(
      `${FISCAL_PERIODS}/${fiscalPeriodSeedId(2026, 6)}/close-evidence`,
      {
        headers,
      },
    );
    expect(closed.status()).toBe(200);
    expect(await closed.json()).toMatchObject({
      period_start: '01-06-2026',
      period_end: '30-06-2026',
      business_date: '01-07-2026',
      debit_total: '1250000.000000',
      credit_total: '1250000.000000',
      accounts_moved: 14,
      period_end_overridden: false,
      accounts_revalued: 0,
    } satisfies Partial<EvidenceWire>);

    const never = await request.get(
      `${FISCAL_PERIODS}/${fiscalPeriodSeedId(2026, 9)}/close-evidence`,
      {
        headers,
      },
    );
    expect(never.status()).toBe(204);
    expect(await never.text()).toBe('');
  });

  test('opens a future period; opening it again is 409 transition_not_allowed', async ({
    request,
  }) => {
    const headers = await contextFor(request, MAKER_CHECKER_OFF, null);
    const url = `${FISCAL_PERIODS}/${fiscalPeriodSeedId(2026, 10)}/open`;
    const opened = await request.post(url, {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: {},
    });
    expect(opened.status()).toBe(200);
    expect(await opened.json()).toMatchObject({ number: 10, status: 'OPEN' });

    expect(
      await problemOf(
        await request.post(url, {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          data: {},
        }),
      ),
    ).toMatchObject({
      status: 409,
      body: { code: 'accounting.fiscal_period_transition_not_allowed' },
    });
  });

  test('a direct close of September before its end is 409 not_ended, and with close_before_period_end is 409 previous_not_closed', async ({
    request,
  }) => {
    const headers = await contextFor(request, MAKER_CHECKER_OFF, null);
    const url = `${FISCAL_PERIODS}/${fiscalPeriodSeedId(2026, 9)}/close`;
    expect(
      await problemOf(
        await request.post(url, {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          data: { reason: 'Closing September early' },
        }),
      ),
    ).toMatchObject({ status: 409, body: { code: 'accounting.fiscal_period_not_ended' } });

    expect(
      await problemOf(
        await request.post(url, {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          data: { reason: 'Closing September early', close_before_period_end: true },
        }),
      ),
    ).toMatchObject({
      status: 409,
      body: { code: 'accounting.fiscal_period_previous_not_closed' },
    });
  });

  test('the close readiness of September names both, and one with an early close', async ({
    request,
  }) => {
    const headers = await contextFor(request, MAKER_CHECKER_OFF, null);
    const read = async (month: number, query = '') =>
      request.get(`${FISCAL_PERIODS}/${fiscalPeriodSeedId(2026, month)}/close-readiness${query}`, {
        headers,
      });
    const codes = async (response: APIResponse) => {
      const body = (await response.json()) as { ready: boolean; problems: { code: string }[] };
      return [body.ready, ...body.problems.map((found) => found.code)];
    };
    expect(await codes(await read(9))).toEqual([
      false,
      'accounting.fiscal_period_not_ended',
      'accounting.fiscal_period_previous_not_closed',
    ]);
    expect(await codes(await read(9, '?before_period_end=true'))).toEqual([
      false,
      'accounting.fiscal_period_previous_not_closed',
    ]);
    expect(await codes(await read(8))).toEqual([true]);
    expect((await read(12)).status()).toBe(409);
  });

  test('a direct close of August with its pending request is 409 close_request_pending', async ({
    request,
  }) => {
    const headers = await contextFor(request, MAKER_CHECKER_OFF, null);
    expect(
      await problemOf(
        await request.post(`${FISCAL_PERIODS}/${fiscalPeriodSeedId(2026, 8)}/close`, {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          data: { reason: 'August reconciled' },
        }),
      ),
    ).toMatchObject({
      status: 409,
      body: { code: 'accounting.fiscal_period_close_request_pending' },
    });
  });

  test('the year-end close: previews, posts closing journals, and reopens in order', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-year-end-as-all-roles', null);
    const year = `/accounting/fiscal-years/${fiscalYearSeedId(2026)}/close-preview`;
    const before = await (await request.get(api(year), { headers })).json();
    expect(before).toMatchObject({
      as_of: '31-12-2026',
      functional_currency_code: 'KES',
      retained_earnings_designated: true,
    });
    expect(before.scopes[0]).toMatchObject({ branch_id: null });
    expect(before.scopes.length).toBeGreaterThan(1);

    const act = (period: number, verb: string) =>
      request.post(`${FISCAL_PERIODS}/${fiscalPeriodSeedId(2026, period)}/${verb}`, {
        headers: { ...headers, 'Idempotency-Key': randomUUID() },
        data: { reason: 'Year end' },
      });
    expect((await act(12, 'close')).status()).toBe(200);

    const day = 'from=31-12-2026&to=31-12-2026';
    const journals = await (
      await request.get(api(`/accounting/journals?${day}`), { headers })
    ).json();
    expect(journals.items.map((item: { entry_type: string }) => item.entry_type)).toEqual(
      before.scopes.map(() => 'CLOSING'),
    );
    const after = await (await request.get(api(year), { headers })).json();
    expect(after.scopes).toEqual([]);

    const income = async (query: string) => {
      const report = (await (
        await request.get(api(`/accounting/reports/trial-balance?${day}${query}`), {
          headers,
        })
      ).json()) as { lines: { account_class: string; closing_signed: string }[] };
      return report.lines
        .filter((line) => line.account_class === 'INCOME')
        .map((line) => Number(line.closing_signed) === 0);
    };
    expect((await income('')).every(Boolean)).toBe(true);
    expect((await income('&exclude_closing_journals=true')).some((zero) => !zero)).toBe(true);

    expect(await problemOf(await act(11, 'reopen'))).toMatchObject({
      status: 409,
      body: { code: 'accounting.fiscal_year_closed' },
    });
    expect(await problemOf(await act(12, 'reopen'))).toMatchObject({
      status: 403,
      body: { code: 'accounting.fiscal_period_self_approval' },
    });
  });

  test('with the switch on, a direct close is 409 close_requires_approval and a request is 201', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-close-approval-as-controller', null);
    const september = fiscalPeriodSeedId(2026, 9);
    expect(
      await problemOf(
        await request.post(`${FISCAL_PERIODS}/${september}/close`, {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          data: { reason: 'September reconciled' },
        }),
      ),
    ).toMatchObject({
      status: 409,
      body: { code: 'accounting.fiscal_period_close_requires_approval' },
    });

    const requested = await request.post(`${FISCAL_PERIODS}/${september}/close-requests`, {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: { reason: 'September reconciled' },
    });
    expect(requested.status()).toBe(201);
    expect(requested.headers().location).toMatch(
      /\/api\/v1\/accounting\/fiscal-period-close-requests\/[0-9a-f-]{36}$/,
    );
    expect(await requested.json()).toMatchObject({
      fiscal_period_id: september,
      status: 'PENDING',
      close_before_period_end: false,
      request_reason: 'September reconciled',
      decided_by: null,
      decided_at: null,
    });
  });

  test('the controller cannot approve its own request (403 close_self_approval); all-roles approves it and August is CLOSED with evidence', async ({
    request,
  }) => {
    const controller = await contextFor(request, 'accounting-close-approval-as-controller', null);
    expect(
      await problemOf(
        await request.post(`${CLOSE_REQUESTS}/${AUGUST_PENDING}/approve`, {
          headers: { ...controller, 'Idempotency-Key': randomUUID() },
          data: {},
        }),
      ),
    ).toMatchObject({
      status: 403,
      body: { code: 'accounting.fiscal_period_close_self_approval' },
    });

    const allRoles = await contextFor(request, 'accounting-close-approval-as-all-roles', null);
    const approved = await request.post(`${CLOSE_REQUESTS}/${AUGUST_PENDING}/approve`, {
      headers: { ...allRoles, 'Idempotency-Key': randomUUID() },
      data: {},
    });
    expect(approved.status()).toBe(200);
    expect(await approved.json()).toMatchObject({
      id: fiscalPeriodSeedId(2026, 8),
      number: 8,
      status: 'CLOSED',
    });

    const evidence = await request.get(
      `${FISCAL_PERIODS}/${fiscalPeriodSeedId(2026, 8)}/close-evidence`,
      {
        headers: allRoles,
      },
    );
    expect(evidence.status()).toBe(200);
    expect(await evidence.json()).toMatchObject({
      period_end: '31-08-2026',
      business_date: '07-09-2026',
      debit_total: '0.000000',
      accounts_moved: 0,
      period_end_overridden: false,
    } satisfies Partial<EvidenceWire>);
  });

  test('only the requester withdraws (403 close_not_the_requester for all-roles); the requester withdraws the pending request', async ({
    request,
  }) => {
    const allRoles = await contextFor(request, 'accounting-close-approval-as-all-roles', null);
    expect(
      await problemOf(
        await request.post(`${CLOSE_REQUESTS}/${AUGUST_PENDING}/withdraw`, {
          headers: { ...allRoles, 'Idempotency-Key': randomUUID() },
          data: {},
        }),
      ),
    ).toMatchObject({
      status: 403,
      body: { code: 'accounting.fiscal_period_close_not_the_requester' },
    });

    const controller = await contextFor(request, 'accounting-close-approval-as-controller', null);
    const withdrawn = await request.post(`${CLOSE_REQUESTS}/${AUGUST_PENDING}/withdraw`, {
      headers: { ...controller, 'Idempotency-Key': randomUUID() },
      data: {},
    });
    expect(withdrawn.status()).toBe(200);
    expect(await withdrawn.json()).toMatchObject({ id: AUGUST_PENDING, status: 'WITHDRAWN' });
  });

  test('reject without a reason is 422 fiscal_period_reason_required', async ({ request }) => {
    const allRoles = await contextFor(request, 'accounting-close-approval-as-all-roles', null);
    expect(
      await problemOf(
        await request.post(`${CLOSE_REQUESTS}/${AUGUST_PENDING}/reject`, {
          headers: { ...allRoles, 'Idempotency-Key': randomUUID() },
          data: {},
        }),
      ),
    ).toMatchObject({ status: 422, body: { code: 'accounting.fiscal_period_reason_required' } });
  });

  test('a rejected request stays in the history as REJECTED with its decision', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-controller', null);
    const history = (await (
      await request.get(`${FISCAL_PERIODS}/${fiscalPeriodSeedId(2026, 8)}/close-requests?size=10`, {
        headers,
      })
    ).json()) as PageWire<CloseRequestWire>;
    expect(history.items.map((item) => item.id)).toEqual([AUGUST_PENDING, AUGUST_REJECTED]);
    expect(history.items[1]).toMatchObject({
      status: 'REJECTED',
      decision_reason: 'Bank reconciliation not attached',
      requested_at: '2026-09-01T08:00:00Z',
      decided_at: '2026-09-01T10:00:00Z',
    });
    expect(history.items[0]?.requested_at).toBe('2026-09-02T08:00:00+03:00');
  });

  test('all-roles reopens June (closed by the controller) and is refused reopening July (403 self_approval)', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-all-roles', null);
    const june = await request.post(`${FISCAL_PERIODS}/${fiscalPeriodSeedId(2026, 6)}/reopen`, {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: { reason: 'Late supplier invoice' },
    });
    expect(june.status()).toBe(200);
    expect(await june.json()).toMatchObject({ status: 'OPEN' });

    expect(
      await problemOf(
        await request.post(`${FISCAL_PERIODS}/${fiscalPeriodSeedId(2026, 7)}/reopen`, {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          data: { reason: 'Late supplier invoice' },
        }),
      ),
    ).toMatchObject({ status: 403, body: { code: 'accounting.fiscal_period_self_approval' } });
    // Its own read says who that was, so nobody has to try.
    const july = await request.get(`${FISCAL_PERIODS}/${fiscalPeriodSeedId(2026, 7)}`, { headers });
    expect(await july.json()).toMatchObject({
      closed_by: { display_name: expect.any(String) as unknown },
    });
  });

  test('the approver lacks fiscal_period.lock: 403 forbidden', async ({ request }) => {
    const headers = await contextFor(request, 'accounting-as-approver', null);
    expect(
      await problemOf(
        await request.post(`${FISCAL_PERIODS}/${fiscalPeriodSeedId(2026, 6)}/lock`, {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          data: { reason: 'Year-end lock' },
        }),
      ),
    ).toMatchObject({ status: 403, body: { code: 'forbidden' } });
  });

  test('creates FY2029 as CALENDAR_MONTHS with 12 FUTURE periods; FY2029 again is 409 fiscal_year_code_taken; a year overlapping FY2026 is 409 fiscal_year_overlaps', async ({
    request,
  }) => {
    const headers = await contextFor(request, MAKER_CHECKER_OFF, null);
    const created = await request.post(FISCAL_YEARS, {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: {
        code: 'FY2029',
        name: 'Fiscal year 2029',
        layout: { kind: 'CALENDAR_MONTHS', start_year: 2029, start_month: 1 },
      },
    });
    expect(created.status()).toBe(201);
    expect(created.headers().location).toMatch(
      /\/api\/v1\/accounting\/fiscal-years\/[0-9a-f-]{36}$/,
    );
    const year = (await created.json()) as FiscalYearWire;
    expect(year).toMatchObject({
      code: 'FY2029',
      start_date: '01-01-2029',
      end_date: '31-12-2029',
    });

    const periods = (await (
      await request.get(`${FISCAL_PERIODS}?fiscal_year_id=${year.id}&size=100`, { headers })
    ).json()) as PageWire<FiscalPeriodWire>;
    expect(periods.items).toHaveLength(12);
    expect(periods.items.every((period) => period.status === 'FUTURE')).toBe(true);

    expect(
      await problemOf(
        await request.post(FISCAL_YEARS, {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          data: {
            code: 'FY2029',
            name: 'Fiscal year 2029 again',
            layout: { kind: 'CALENDAR_MONTHS', start_year: 2030, start_month: 1 },
          },
        }),
      ),
    ).toMatchObject({ status: 409, body: { code: 'accounting.fiscal_year_code_taken' } });

    expect(
      await problemOf(
        await request.post(FISCAL_YEARS, {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          data: {
            code: 'FY2026B',
            name: 'Overlapping',
            layout: { kind: 'CALENDAR_MONTHS', start_year: 2026, start_month: 1 },
          },
        }),
      ),
    ).toMatchObject({ status: 409, body: { code: 'accounting.fiscal_year_overlaps' } });
  });

  test('an UNDIVIDED layout carrying start_year is 400 validation_failed', async ({ request }) => {
    const headers = await contextFor(request, MAKER_CHECKER_OFF, null);
    expect(
      await problemOf(
        await request.post(FISCAL_YEARS, {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          data: {
            code: 'FY2030',
            name: 'Undivided',
            layout: {
              kind: 'UNDIVIDED',
              start_date: '01-01-2030',
              end_date: '31-12-2030',
              start_year: 2030,
            },
          },
        }),
      ),
    ).toMatchObject({ status: 400, body: { code: 'validation_failed' } });
  });

  test('adds January 2028 to FY2028; a period not starting at the slot is 422 not_contiguous', async ({
    request,
  }) => {
    const headers = await contextFor(request, MAKER_CHECKER_OFF, null);
    const url = `${FISCAL_YEARS}/${FY2028}/periods`;
    const january = await request.post(url, {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: { name: 'January 2028', start_date: '01-01-2028', end_date: '31-01-2028' },
    });
    expect(january.status()).toBe(201);
    expect(await january.json()).toMatchObject({
      fiscal_year_id: FY2028,
      number: 1,
      status: 'FUTURE',
      start_date: '01-01-2028',
    });

    expect(
      await problemOf(
        await request.post(url, {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          data: { name: 'February 2028', start_date: '05-02-2028', end_date: '29-02-2028' },
        }),
      ),
    ).toMatchObject({ status: 422, body: { code: 'accounting.fiscal_period_not_contiguous' } });
  });

  test('replaying one Idempotency-Key on close-requests returns the stored 201', async ({
    request,
  }) => {
    const headers = await contextFor(request, MAKER_CHECKER_OFF, null);
    const key = randomUUID();
    const url = `${FISCAL_PERIODS}/${fiscalPeriodSeedId(2026, 9)}/close-requests`;
    const body = { reason: 'September reconciled' };
    const first = await request.post(url, {
      headers: { ...headers, 'Idempotency-Key': key },
      data: body,
    });
    const replay = await request.post(url, {
      headers: { ...headers, 'Idempotency-Key': key },
      data: body,
    });
    expect(first.status()).toBe(201);
    expect(replay.status()).toBe(201);
    expect(replay.headers()['idempotency-replayed']).toBe('true');
    expect(await replay.json()).toEqual(await first.json());
  });
});

// Accounting slice 4: manual journals (contract D). One run per test, seeded with 45 journals:
// 1-30 posted, 31-34 cancelled, 35-40 drafts, 41-45 pending approval (routes/manual-journals.mts).

const MANUAL_JOURNALS = api('/accounting/manual-journals');

interface JournalLineWire {
  line_number: number;
  account_id: string;
  side: string;
  amount: string;
  currency_code: string;
  narrative: string | null;
  functional_per_unit_rate: string | null;
  functional_amount: string | null;
}

interface JournalWire {
  id: string;
  status: string;
  title: string;
  narrative: string;
  external_reference: string | null;
  branch_id: string | null;
  transaction_date: string | null;
  value_date: string | null;
  posting_date: string | null;
  status_reason: string | null;
  journal_entry_id: string | null;
  row_version: number;
  lines: JournalLineWire[];
}

type JournalSummaryWire = Omit<JournalWire, 'lines'>;

interface JournalPageWire {
  items: JournalSummaryWire[];
  next_cursor: string | null;
  page_size: number;
}

interface RevisionWire {
  revision_number: number;
  replaced_row_version: number;
  title: string;
  lines: JournalLineWire[];
  amended_by: string;
}

interface ApprovalWire {
  manual_journal: JournalWire;
  journal_entry_id: string;
  entry_number: string;
  business_date: string;
  line_count: number;
}

const journalN = (n: number): string => manualJournalSeedId(n);

test('a journal preview is for one not posted yet, and tells what stands in its way', async ({
  request,
}) => {
  const headers = await contextFor(request, 'accounting-as-all-roles', null);
  const read = (n: number) => request.get(`${MANUAL_JOURNALS}/${journalN(n)}/preview`, { headers });
  const codes = async (n: number) =>
    ((await (await read(n)).json()) as { problems: { code: string }[] }).problems.map(
      (found) => found.code,
    );
  expect(await codes(36)).toEqual([]);
  expect(await codes(37)).toEqual(['accounting.exchange_rate_required']);
  expect((await read(1)).status()).toBe(409);
});

/** A balanced draft in KES: debit `1000-1.2`, credit `4000-1.2`. */
function kesDraft(title: string, amount = '100.00'): Record<string, unknown> {
  return {
    title,
    narrative: `${title} narrative`,
    lines: [
      { side: 'DEBIT', account_id: glAccountIdForCode('1000-1.2'), amount, currency_code: 'KES' },
      { side: 'CREDIT', account_id: glAccountIdForCode('4000-1.2'), amount, currency_code: 'KES' },
    ],
  };
}

const withKey = (headers: Record<string, string>) => ({
  ...headers,
  'Idempotency-Key': randomUUID(),
});

test.describe('fake API manual journals (slice 4, contract D)', () => {
  test('lists 45 journals newest first in pages of 20, 20 and 5, the third ending with next_cursor null', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-accountant', null);
    const first = (await (
      await request.get(`${MANUAL_JOURNALS}?size=20`, { headers })
    ).json()) as JournalPageWire;
    expect(first.items).toHaveLength(20);
    expect(first.items[0]?.id).toBe(journalN(45));
    expect(first.next_cursor).toBe(journalN(26));

    const second = (await (
      await request.get(`${MANUAL_JOURNALS}?size=20&cursor=${first.next_cursor ?? ''}`, { headers })
    ).json()) as JournalPageWire;
    expect(second.items).toHaveLength(20);
    expect(second.next_cursor).toBe(journalN(6));

    const third = (await (
      await request.get(`${MANUAL_JOURNALS}?size=20&cursor=${second.next_cursor ?? ''}`, {
        headers,
      })
    ).json()) as JournalPageWire;
    expect(third.items.map((item) => item.id)).toEqual([5, 4, 3, 2, 1].map((n) => journalN(n)));
    expect(third.next_cursor).toBeNull();
  });

  test('a full last page is followed by an empty page with a null cursor, not an error', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-accountant', null);
    let cursor = '';
    for (let page = 1; page <= 9; page += 1) {
      const query = cursor === '' ? 'size=5' : `size=5&cursor=${cursor}`;
      const body = (await (
        await request.get(`${MANUAL_JOURNALS}?${query}`, { headers })
      ).json()) as JournalPageWire;
      expect(body.items).toHaveLength(5);
      expect(body.next_cursor).not.toBeNull();
      cursor = body.next_cursor ?? '';
    }
    const empty = (await (
      await request.get(`${MANUAL_JOURNALS}?size=5&cursor=${cursor}`, { headers })
    ).json()) as JournalPageWire;
    expect(empty).toEqual({ items: [], next_cursor: null, page_size: 5 });
  });

  test('a cursor of abc is 400 invalid_parameter, a size of 101 is 400', async ({ request }) => {
    const headers = await contextFor(request, 'accounting-as-accountant', null);
    expect(
      await problemOf(await request.get(`${MANUAL_JOURNALS}?cursor=abc`, { headers })),
    ).toMatchObject({ status: 400, body: { code: 'invalid_parameter' } });
    expect(
      await problemOf(await request.get(`${MANUAL_JOURNALS}?size=101`, { headers })),
    ).toMatchObject({ status: 400, body: { code: 'invalid_parameter' } });
  });

  test('status=PENDING_APPROVAL lists 41 to 45', async ({ request }) => {
    const headers = await contextFor(request, 'accounting-as-accountant', null);
    const page = (await (
      await request.get(`${MANUAL_JOURNALS}?status=PENDING_APPROVAL`, { headers })
    ).json()) as JournalPageWire;
    expect(page.items.map((item) => item.id)).toEqual([45, 44, 43, 42, 41].map(journalN));
    expect(page.items.every((item) => item.status === 'PENDING_APPROVAL')).toBe(true);
    expect(page.next_cursor).toBeNull();
  });

  test('from=01-09-2026&to=07-09-2026 excludes undated drafts; to before from is 422 report_range_invalid', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-accountant', null);
    const window = (await (
      await request.get(`${MANUAL_JOURNALS}?from=01-09-2026&to=07-09-2026&size=100`, { headers })
    ).json()) as JournalPageWire;
    expect(window.items.map((item) => item.id)).toEqual([43, 42, 41, 40, 39, 37, 36].map(journalN));
    expect(
      await problemOf(
        await request.get(`${MANUAL_JOURNALS}?from=07-09-2026&to=01-09-2026`, { headers }),
      ),
    ).toMatchObject({ status: 422, body: { code: 'accounting.report_range_invalid' } });
  });

  test('accounting-branch-journal-viewer at Head Office is refused the list and a record 403 forbidden', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-branch-journal-viewer', IDS.headOffice);
    expect(await problemOf(await request.get(MANUAL_JOURNALS, { headers }))).toMatchObject({
      status: 403,
      body: { code: 'forbidden' },
    });
    expect(
      await problemOf(await request.get(`${MANUAL_JOURNALS}/${journalN(42)}`, { headers })),
    ).toMatchObject({ status: 403, body: { code: 'forbidden' } });
  });

  test('creates a balanced KES draft with no branch_id at All branches (branch_id null) and at Head Office (Head Office)', async ({
    request,
  }) => {
    const all = await contextFor(request, 'accounting-as-all-roles', null);
    const created = await request.post(MANUAL_JOURNALS, {
      headers: withKey(all),
      data: kesDraft('Created at all branches'),
    });
    expect(created.status()).toBe(201);
    expect(created.headers().location).toMatch(/\/accounting\/manual-journals\/[0-9a-f-]{36}$/);
    const draft = (await created.json()) as JournalWire;
    expect(draft).toMatchObject({ status: 'DRAFT', row_version: 1, branch_id: null });
    expect(draft.lines).toHaveLength(2);

    const atHeadOffice = await contextFor(
      request,
      'accounting-at-head-office-as-all-roles',
      IDS.headOffice,
    );
    const headOffice = (await (
      await request.post(MANUAL_JOURNALS, {
        headers: withKey(atHeadOffice),
        data: kesDraft('Created at Head Office'),
      })
    ).json()) as JournalWire;
    expect(headOffice.branch_id).toBe(IDS.headOffice);
  });

  test('a one-line journal is 422 manual_journal_lines_invalid; an unbalanced one is 422 unbalanced_posting; an ISO date is 400 invalid_json', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-accountant', null);
    const draft = kesDraft('Shape checks');
    const lines = draft.lines as Record<string, unknown>[];

    expect(
      await problemOf(
        await request.post(MANUAL_JOURNALS, {
          headers: withKey(headers),
          data: { ...draft, lines: [lines[0]] },
        }),
      ),
    ).toMatchObject({ status: 422, body: { code: 'accounting.manual_journal_lines_invalid' } });

    const unbalanced = [lines[0], { ...lines[1], amount: '200.00' }];
    expect(
      await problemOf(
        await request.post(MANUAL_JOURNALS, {
          headers: withKey(headers),
          data: { ...draft, lines: unbalanced },
        }),
      ),
    ).toMatchObject({ status: 422, body: { code: 'accounting.unbalanced_posting' } });

    expect(
      await problemOf(
        await request.post(MANUAL_JOURNALS, {
          headers: withKey(headers),
          data: { ...draft, posting_date: '2026-09-07' },
        }),
      ),
    ).toMatchObject({ status: 400, body: { code: 'invalid_json' } });
  });

  test('a USD line with a rate and no functional amount is 422 exchange_rate_required; a wrong functional amount is 422 functional_amount_mismatch', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-accountant', null);
    const usd = (extra: Record<string, string>) => ({
      side: 'DEBIT',
      account_id: glAccountIdForCode('1000-3.2'),
      amount: '1000.00',
      currency_code: 'USD',
      ...extra,
    });
    const credit = {
      side: 'CREDIT',
      account_id: glAccountIdForCode('4000-1.2'),
      amount: '129500.00',
      currency_code: 'KES',
    };

    expect(
      await problemOf(
        await request.post(MANUAL_JOURNALS, {
          headers: withKey(headers),
          data: {
            title: 'USD rate only',
            narrative: 'USD rate only',
            lines: [usd({ functional_per_unit_rate: '129.5000000000' }), credit],
          },
        }),
      ),
    ).toMatchObject({ status: 422, body: { code: 'accounting.exchange_rate_required' } });

    expect(
      await problemOf(
        await request.post(MANUAL_JOURNALS, {
          headers: withKey(headers),
          data: {
            title: 'USD wrong functional',
            narrative: 'USD wrong functional',
            lines: [
              usd({ functional_per_unit_rate: '129.5000000000', functional_amount: '129000.00' }),
              credit,
            ],
          },
        }),
      ),
    ).toMatchObject({ status: 422, body: { code: 'accounting.functional_amount_mismatch' } });
  });

  test('amend without row_version is 400; with a stale one 409 manual_journal_stale; by another member 403 not_the_maker; success records a revision', async ({
    request,
  }) => {
    const accountant = await contextFor(request, 'accounting-as-accountant', null);
    const amend = `${MANUAL_JOURNALS}/${journalN(35)}`;

    expect(
      await problemOf(
        await request.patch(amend, { headers: withKey(accountant), data: { title: 'No version' } }),
      ),
    ).toMatchObject({ status: 400, body: { code: 'validation_failed' } });

    expect(
      await problemOf(
        await request.patch(amend, {
          headers: withKey(accountant),
          data: { row_version: 1, title: 'Stale' },
        }),
      ),
    ).toMatchObject({ status: 409, body: { code: 'accounting.manual_journal_stale' } });

    const allRoles = await contextFor(request, 'accounting-as-all-roles', null);
    expect(
      await problemOf(
        await request.patch(amend, {
          headers: withKey(allRoles),
          data: { row_version: 3, title: 'Not my draft' },
        }),
      ),
    ).toMatchObject({ status: 403, body: { code: 'accounting.manual_journal_not_the_maker' } });

    const revised = await request.patch(amend, {
      headers: withKey(accountant),
      data: { row_version: 3, title: 'Accrue August rent (revised)' },
    });
    expect(revised.status()).toBe(200);
    expect(await revised.json()).toMatchObject({
      title: 'Accrue August rent (revised)',
      row_version: 4,
    });

    const revisions = (await (
      await request.get(`${amend}/revisions?size=10`, { headers: accountant })
    ).json()) as PageWire<RevisionWire>;
    expect(revisions.page.total_items).toBe(3);
    expect(revisions.items.map((revision) => revision.revision_number)).toEqual([1, 2, 3]);
    expect(revisions.items[2]).toMatchObject({
      replaced_row_version: 3,
      title: 'Accrue August rent',
    });
  });

  test('settles_at_carrying is kept on a foreign monetary line, and refused on a functional one or twice on one account', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-accountant', null);
    const save = (lines: unknown[]) =>
      request.post(MANUAL_JOURNALS, {
        headers: withKey(headers),
        data: { title: 'Collect USD', narrative: 'Collect USD', lines },
      });
    const credit = (code: string, currency: string, extra: Record<string, unknown> = {}) => ({
      side: 'CREDIT',
      account_id: glAccountIdForCode(code),
      amount: '10.00',
      currency_code: currency,
      settles_at_carrying: true,
      ...extra,
    });
    const debit = {
      side: 'DEBIT',
      account_id: glAccountIdForCode('1000-1.2'),
      amount: '10.00',
      currency_code: 'KES',
    };

    const saved = await save([debit, credit('1000-3.2', 'USD')]);
    expect(saved.status()).toBe(201);
    const { lines } = (await saved.json()) as { lines: { settles_at_carrying: boolean }[] };
    expect(lines.map((line) => line.settles_at_carrying)).toEqual([false, true]);

    expect(await problemOf(await save([debit, credit('4000-1.2', 'KES')]))).toMatchObject({
      status: 422,
      body: { code: 'accounting.settlement_not_reducing' },
    });
    expect(
      await problemOf(await save([debit, credit('1000-3.2', 'USD'), credit('1000-3.2', 'USD')])),
    ).toMatchObject({
      status: 422,
      body: { code: 'accounting.settlement_lines_not_combined' },
    });
  });

  test('submitting 37 (no rate) is 422 exchange_rate_required', async ({ request }) => {
    const headers = await contextFor(request, 'accounting-as-accountant', null);
    expect(
      await problemOf(
        await request.post(`${MANUAL_JOURNALS}/${journalN(37)}/submit`, {
          headers: withKey(headers),
        }),
      ),
    ).toMatchObject({ status: 422, body: { code: 'accounting.exchange_rate_required' } });
  });

  test('all-roles approving 45 is 403 self_approval; the approver approves 45 and it is POSTED with entry_number 1031', async ({
    request,
  }) => {
    const allRoles = await contextFor(request, 'accounting-as-all-roles', null);
    expect(
      await problemOf(
        await request.post(`${MANUAL_JOURNALS}/${journalN(45)}/approve`, {
          headers: withKey(allRoles),
        }),
      ),
    ).toMatchObject({ status: 403, body: { code: 'accounting.manual_journal_self_approval' } });

    const approver = await contextFor(request, 'accounting-as-approver', null);
    const approved = await request.post(`${MANUAL_JOURNALS}/${journalN(45)}/approve`, {
      headers: withKey(approver),
    });
    expect(approved.status()).toBe(200);
    const body = (await approved.json()) as ApprovalWire;
    expect(body.entry_number).toBe('1031');
    expect(body.business_date).toBe('07-09-2026');
    expect(body.line_count).toBe(2);
    expect(body.manual_journal).toMatchObject({ id: journalN(45), status: 'POSTED' });
    expect(body.manual_journal.journal_entry_id).toBe(body.journal_entry_id);
  });

  test('the approver at All branches approving 42 is 403 branch_mismatch; at Head Office it posts', async ({
    request,
  }) => {
    const approver = await contextFor(request, 'accounting-as-approver', null);
    expect(
      await problemOf(
        await request.post(`${MANUAL_JOURNALS}/${journalN(42)}/approve`, {
          headers: withKey(approver),
        }),
      ),
    ).toMatchObject({ status: 403, body: { code: 'accounting.manual_journal_branch_mismatch' } });

    const atHeadOffice = await contextFor(
      request,
      'accounting-at-head-office-as-approver',
      IDS.headOffice,
    );
    const posted = await request.post(`${MANUAL_JOURNALS}/${journalN(42)}/approve`, {
      headers: withKey(atHeadOffice),
    });
    expect(posted.status()).toBe(200);
    expect(((await posted.json()) as ApprovalWire).manual_journal.status).toBe('POSTED');
  });

  test('approving 44 is 403 forbidden for journal.post_prior_period', async ({ request }) => {
    const approver = await contextFor(request, 'accounting-as-approver', null);
    const refused = await problemOf(
      await request.post(`${MANUAL_JOURNALS}/${journalN(44)}/approve`, {
        headers: withKey(approver),
      }),
    );
    expect(refused).toMatchObject({ status: 403, body: { code: 'forbidden' } });
    expect(refused.body.detail).toBe('Missing permission: journal.post_prior_period.');
  });

  test('reject without a reason is 422 manual_journal_reason_required, with one returns DRAFT', async ({
    request,
  }) => {
    const approver = await contextFor(request, 'accounting-as-approver', null);
    const reject = `${MANUAL_JOURNALS}/${journalN(41)}/reject`;
    expect(
      await problemOf(await request.post(reject, { headers: withKey(approver) })),
    ).toMatchObject({ status: 422, body: { code: 'accounting.manual_journal_reason_required' } });

    const rejected = await request.post(reject, {
      headers: withKey(approver),
      data: { reason: 'Needs the supplier invoice' },
    });
    expect(rejected.status()).toBe(200);
    expect(await rejected.json()).toMatchObject({
      status: 'DRAFT',
      status_reason: 'Needs the supplier invoice',
    });
  });

  test('cancel-stranded of 38 needs a reason and cancels it', async ({ request }) => {
    const approver = await contextFor(request, 'accounting-as-approver', null);
    const cancel = `${MANUAL_JOURNALS}/${journalN(38)}/cancel-stranded`;
    expect(
      await problemOf(await request.post(cancel, { headers: withKey(approver) })),
    ).toMatchObject({ status: 422, body: { code: 'accounting.draft_cancel_reason_required' } });

    const cancelled = await request.post(cancel, {
      headers: withKey(approver),
      data: { reason: 'Stranded by the migration' },
    });
    expect(cancelled.status()).toBe(200);
    expect(await cancelled.json()).toMatchObject({
      status: 'CANCELLED',
      status_reason: 'Stranded by the migration',
    });
  });

  test('replaying one Idempotency-Key on approve returns the stored 200 and posts once', async ({
    request,
  }) => {
    const approver = await contextFor(request, 'accounting-as-approver', null);
    const key = randomUUID();
    const approve = `${MANUAL_JOURNALS}/${journalN(45)}/approve`;
    const first = await request.post(approve, { headers: { ...approver, 'Idempotency-Key': key } });
    const replay = await request.post(approve, {
      headers: { ...approver, 'Idempotency-Key': key },
    });
    expect(first.status()).toBe(200);
    expect(replay.status()).toBe(200);
    expect(replay.headers()['idempotency-replayed']).toBe('true');
    expect(await replay.json()).toEqual(await first.json());

    // Only one posting took 1031, so the next approval issues 1032.
    const next = await request.post(`${MANUAL_JOURNALS}/${journalN(41)}/approve`, {
      headers: withKey(approver),
    });
    expect(((await next.json()) as ApprovalWire).entry_number).toBe('1032');
  });
});

test.describe('fake API posted journals (slice 5, contract E)', () => {
  const JOURNALS = api('/accounting/journals');
  const WINDOW = 'from=01-01-2026&to=07-09-2026';
  const CURSOR_SHAPE =
    /^\d{4}-\d{2}-\d{2}\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

  interface LineWire {
    line_number: number;
    account_id: string;
    side: string;
    amount: string;
    currency_code: string;
    functional_amount: string;
    functional_currency_code: string;
    functional_per_unit_rate: string;
    narrative: string | null;
    subledger_reference: string | null;
    source_module: string;
  }

  interface EntryWire {
    id: string;
    entry_number: string;
    entry_type: string;
    branch_id: string | null;
    fiscal_period_id: string;
    posting_date: string;
    business_date: string;
    currency_code: string;
    functional_currency_code: string;
    total_functional_amount: string;
    line_count: number;
    narrative: string | null;
    reverses_journal_entry_id: string | null;
    posted_at: string;
    reversed_by_journal_entry_id: string | null;
    lines: LineWire[];
  }

  interface SearchWire {
    items: Omit<EntryWire, 'lines' | 'reversed_by_journal_entry_id'>[];
    next_cursor: string | null;
    page_size: number;
  }

  interface ReversalWire {
    reversal: EntryWire;
    reversed_journal_entry_id: string;
    replayed: boolean;
  }

  interface LineageWire {
    posting_request: {
      id: string;
      source_entity_type: string;
      source_entity_id: string;
      source_reference: string;
      event_code: string;
    };
    journal: EntryWire;
    reversed_by_journal_entry_id: string | null;
    corrected_by_posting_request_id: string | null;
  }

  /** A response's status and the problem code it carried. */
  async function refusedWith(response: APIResponse) {
    const body = (await response.json()) as { code?: string };
    return { status: response.status(), code: body.code };
  }

  async function search(
    request: APIRequestContext,
    query: string,
    headers: Record<string, string>,
  ) {
    const response = await request.get(`${JOURNALS}?${query}`, { headers });
    expect(response.status()).toBe(200);
    return (await response.json()) as SearchWire;
  }

  const flipSide = (side: string) => (side === 'DEBIT' ? 'CREDIT' : 'DEBIT');

  test('searches 01-01-2026..07-09-2026 in pages of 20, 20 and 5, newest first (1000, 999, 998, 997, 996 …), the third with next_cursor null', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-accountant', null);
    const first = await search(request, `${WINDOW}&size=20`, headers);
    expect(first.items).toHaveLength(20);
    expect(first.items.slice(0, 5).map((item) => item.entry_number)).toEqual([
      '1000',
      '999',
      '998',
      '997',
      '996',
    ]);
    expect(first.next_cursor).toMatch(CURSOR_SHAPE);

    const second = await search(
      request,
      `${WINDOW}&size=20&cursor=${first.next_cursor ?? ''}`,
      headers,
    );
    expect(second.items).toHaveLength(20);

    const third = await search(
      request,
      `${WINDOW}&size=20&cursor=${second.next_cursor ?? ''}`,
      headers,
    );
    expect(third.items).toHaveLength(5);
    expect(third.next_cursor).toBeNull();
  });

  test('the cursor is <ISO date>.<uuid> and a malformed one (abc, 2026-02-30.<uuid>) is 400 invalid_parameter', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-accountant', null);
    for (const cursor of ['abc', `2026-02-30.${randomUUID()}`]) {
      expect(
        await refusedWith(await request.get(`${JOURNALS}?${WINDOW}&cursor=${cursor}`, { headers })),
        cursor,
      ).toEqual({ status: 400, code: 'invalid_parameter' });
    }
  });

  test('missing to is 400 missing_parameter; an ISO from is 400 invalid_parameter; to before from is 422 report_range_invalid; 367 days is 422 report_range_too_wide; size 101 is 400', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-accountant', null);
    const refuse = async (query: string) =>
      refusedWith(await request.get(`${JOURNALS}?${query}`, { headers }));
    expect(await refuse('from=01-01-2026')).toEqual({ status: 400, code: 'missing_parameter' });
    expect(await refuse('from=2026-01-01&to=07-09-2026')).toEqual({
      status: 400,
      code: 'invalid_parameter',
    });
    expect(await refuse('from=07-09-2026&to=01-01-2026')).toEqual({
      status: 422,
      code: 'accounting.report_range_invalid',
    });
    // 01-01-2026 to 02-01-2027 is 367 days inclusive; 366 (to 01-01-2027) is allowed.
    expect(await refuse('from=01-01-2026&to=02-01-2027')).toEqual({
      status: 422,
      code: 'accounting.report_range_too_wide',
    });
    expect(await refuse(`${WINDOW}&size=101`)).toEqual({ status: 400, code: 'invalid_parameter' });
  });

  test('branch_id Head Office lists 16', async ({ request }) => {
    const headers = await contextFor(request, 'accounting-as-accountant', null);
    const page = await search(request, `${WINDOW}&branch_id=${IDS.headOffice}`, headers);
    expect(page.items).toHaveLength(16);
    expect(page.next_cursor).toBeNull();
  });

  test('the branch viewer at Head Office: without branch_id 403, with Head Office 16, with Westlands 403', async ({
    request,
  }) => {
    const viewer = await contextFor(request, 'accounting-branch-journal-viewer', IDS.headOffice);
    expect(
      await refusedWith(await request.get(`${JOURNALS}?${WINDOW}`, { headers: viewer })),
    ).toEqual({ status: 403, code: 'forbidden' });
    const own = await search(request, `${WINDOW}&branch_id=${IDS.headOffice}`, viewer);
    expect(own.items).toHaveLength(16);
    expect(
      await refusedWith(
        await request.get(`${JOURNALS}?${WINDOW}&branch_id=${IDS.westlands}`, { headers: viewer }),
      ),
    ).toEqual({ status: 403, code: 'forbidden' });
  });

  test('the branch viewer gets 403 for a Westlands journal, a branchless journal and an unknown id; a tenant-wide reader gets 404 for the unknown id', async ({
    request,
  }) => {
    const viewer = await contextFor(request, 'accounting-branch-journal-viewer', IDS.headOffice);
    const accountant = await contextFor(request, 'accounting-as-accountant', null);
    for (const id of [journalEntrySeedId(41), journalEntrySeedId(40), randomUUID()]) {
      expect(
        await refusedWith(await request.get(`${JOURNALS}/${id}`, { headers: viewer })),
      ).toEqual({ status: 403, code: 'forbidden' });
    }
    expect(
      await refusedWith(await request.get(`${JOURNALS}/${randomUUID()}`, { headers: accountant })),
    ).toEqual({ status: 404, code: 'accounting.journal_not_found' });
  });

  test('by-number 1001 returns journalEntrySeedId(1); 01x is 400; 999999 is 404', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-accountant', null);
    const found = await request.get(`${JOURNALS}/by-number/1001`, { headers });
    expect(found.status()).toBe(200);
    expect(((await found.json()) as EntryWire).id).toBe(journalEntrySeedId(1));
    expect(await refusedWith(await request.get(`${JOURNALS}/by-number/01x`, { headers }))).toEqual({
      status: 400,
      code: 'invalid_parameter',
    });
    expect(
      await refusedWith(await request.get(`${JOURNALS}/by-number/999999`, { headers })),
    ).toEqual({ status: 404, code: 'accounting.journal_not_found' });
  });

  test("lineage of 1005 names MANUAL_JOURNAL and manualJournalSeedId(5); of 996 names reversed_by 997 and corrected_by 998's request", async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-accountant', null);
    const manual = (await (
      await request.get(`${JOURNALS}/${journalEntrySeedId(5)}/lineage`, { headers })
    ).json()) as LineageWire;
    expect(manual.posting_request).toMatchObject({
      source_entity_type: 'MANUAL_JOURNAL',
      source_entity_id: manualJournalSeedId(5),
    });

    const corrected = (await (
      await request.get(`${JOURNALS}/${journalEntrySeedId(41)}/lineage`, { headers })
    ).json()) as LineageWire;
    expect(corrected.reversed_by_journal_entry_id).toBe(journalEntrySeedId(42));
    expect(corrected.corrected_by_posting_request_id).toBe(postingRequestSeedId(43));
  });

  test('an approval writes a MANUAL entry numbered 1031 that GET /journals/{id} returns', async ({
    request,
  }) => {
    const approver = await contextFor(request, 'accounting-as-approver', null);
    const approved = await request.post(`${MANUAL_JOURNALS}/${journalN(45)}/approve`, {
      headers: withKey(approver),
    });
    const { journal_entry_id: entryId } = (await approved.json()) as ApprovalWire;
    const entry = await request.get(`${JOURNALS}/${entryId}`, { headers: approver });
    expect(entry.status()).toBe(200);
    expect(await entry.json()).toMatchObject({
      entry_number: '1031',
      entry_type: 'MANUAL',
      posting_date: '07-09-2026',
      line_count: 2,
    });
  });

  test('the approver reverses 1003 (branchless) at All branches: 201, REVERSAL 1031, sides flipped, narrative the reason, 1003 now reversed_by it', async ({
    request,
  }) => {
    const approver = await contextFor(request, 'accounting-as-approver', null);
    const original = (await (
      await request.get(`${JOURNALS}/${journalEntrySeedId(3)}`, { headers: approver })
    ).json()) as EntryWire;
    const reversed = await request.post(`${JOURNALS}/${journalEntrySeedId(3)}/reversal`, {
      headers: withKey(approver),
      data: { reason: 'Posted in error' },
    });
    expect(reversed.status()).toBe(201);
    const body = (await reversed.json()) as ReversalWire;
    expect(body).toMatchObject({
      replayed: false,
      reversed_journal_entry_id: journalEntrySeedId(3),
    });
    expect(body.reversal).toMatchObject({
      entry_number: '1031',
      entry_type: 'REVERSAL',
      narrative: 'Posted in error',
      reverses_journal_entry_id: journalEntrySeedId(3),
      branch_id: null,
    });
    expect(body.reversal.lines).toHaveLength(original.lines.length);
    original.lines.forEach((line, index) => {
      expect(body.reversal.lines[index]).toMatchObject({
        side: flipSide(line.side),
        amount: line.amount,
        functional_amount: line.functional_amount,
      });
    });

    const after = (await (
      await request.get(`${JOURNALS}/${journalEntrySeedId(3)}`, { headers: approver })
    ).json()) as EntryWire;
    expect(after.reversed_by_journal_entry_id).toBe(body.reversal.id);
  });

  test('reversing deposit 986 (Head Office) files each reversal line under the module that owns it: the member credit stays savings, the unreferenced debit is accounting', async ({
    request,
  }) => {
    const headOffice = await contextFor(
      request,
      'accounting-at-head-office-as-approver',
      IDS.headOffice,
    );
    const posted = await request.post(`${JOURNALS}/${journalEntrySeedId(31)}/reversal`, {
      headers: withKey(headOffice),
      data: { reason: 'Posted in error' },
    });
    expect(posted.status()).toBe(201);
    const body = (await posted.json()) as ReversalWire;
    expect(body.reversal.lines.map((line) => line.source_module)).toEqual([
      'accounting',
      'savings',
    ]);
  });

  test('replaying the same reversal with another key is 200 replayed true; with a different posting_date it is 409 journal_already_reversed', async ({
    request,
  }) => {
    const approver = await contextFor(request, 'accounting-as-approver', null);
    const reverse = `${JOURNALS}/${journalEntrySeedId(3)}/reversal`;
    const first = await request.post(reverse, {
      headers: withKey(approver),
      data: { reason: 'Posted in error' },
    });
    expect(first.status()).toBe(201);
    const again = await request.post(reverse, {
      headers: withKey(approver),
      data: { reason: 'Posted in error' },
    });
    expect(again.status()).toBe(200);
    expect(await again.json()).toMatchObject({
      replayed: true,
      reversed_journal_entry_id: journalEntrySeedId(3),
    });
    expect(
      await refusedWith(
        await request.post(reverse, {
          headers: withKey(approver),
          data: { reason: 'Posted in error', posting_date: '01-09-2026' },
        }),
      ),
    ).toEqual({ status: 409, code: 'accounting.journal_already_reversed' });
  });

  test('a blank reason is 422 reversal_reason_required; reversing 997 is 422 reversal_not_reversible', async ({
    request,
  }) => {
    const approver = await contextFor(request, 'accounting-as-approver', null);
    expect(
      await refusedWith(
        await request.post(`${JOURNALS}/${journalEntrySeedId(2)}/reversal`, {
          headers: withKey(approver),
          data: { reason: '   ' },
        }),
      ),
    ).toEqual({ status: 422, code: 'accounting.reversal_reason_required' });
    expect(
      await refusedWith(
        await request.post(`${JOURNALS}/${journalEntrySeedId(42)}/reversal`, {
          headers: withKey(approver),
          data: { reason: 'Reverse the reversal' },
        }),
      ),
    ).toEqual({ status: 422, code: 'accounting.reversal_not_reversible' });
  });

  test('the approver reversing 1030 is 403 journal_self_reversal', async ({ request }) => {
    const approver = await contextFor(request, 'accounting-as-approver', null);
    expect(
      await refusedWith(
        await request.post(`${JOURNALS}/${journalEntrySeedId(30)}/reversal`, {
          headers: withKey(approver),
          data: { reason: 'Posted in error' },
        }),
      ),
    ).toEqual({ status: 403, code: 'accounting.journal_self_reversal' });
  });

  test('reversing 1001 (Head Office) at All branches is 403 reversal_branch_mismatch; at Head Office it posts', async ({
    request,
  }) => {
    const allBranches = await contextFor(request, 'accounting-as-approver', null);
    expect(
      await refusedWith(
        await request.post(`${JOURNALS}/${journalEntrySeedId(1)}/reversal`, {
          headers: withKey(allBranches),
          data: { reason: 'Posted in error' },
        }),
      ),
    ).toEqual({ status: 403, code: 'accounting.reversal_branch_mismatch' });

    const headOffice = await contextFor(
      request,
      'accounting-at-head-office-as-approver',
      IDS.headOffice,
    );
    const posted = await request.post(`${JOURNALS}/${journalEntrySeedId(1)}/reversal`, {
      headers: withKey(headOffice),
      data: { reason: 'Posted in error' },
    });
    expect(posted.status()).toBe(201);
    expect(((await posted.json()) as ReversalWire).reversal.branch_id).toBe(IDS.headOffice);
  });

  test('posting_date 15-08-2026 without prior-period is 403 forbidden; with it 201; 15-07-2026 with it is 409 fiscal_period_closed', async ({
    request,
  }) => {
    const plain = await contextFor(request, 'accounting-as-approver', null);
    const priorPeriod = await contextFor(request, 'accounting-as-approver-with-prior-period', null);
    expect(
      await refusedWith(
        await request.post(`${JOURNALS}/${journalEntrySeedId(3)}/reversal`, {
          headers: withKey(plain),
          data: { reason: 'Backdated', posting_date: '15-08-2026' },
        }),
      ),
    ).toEqual({ status: 403, code: 'forbidden' });

    const backdated = await request.post(`${JOURNALS}/${journalEntrySeedId(3)}/reversal`, {
      headers: withKey(priorPeriod),
      data: { reason: 'Backdated', posting_date: '15-08-2026' },
    });
    expect(backdated.status()).toBe(201);
    expect(((await backdated.json()) as ReversalWire).reversal.posting_date).toBe('15-08-2026');

    expect(
      await refusedWith(
        await request.post(`${JOURNALS}/${journalEntrySeedId(6)}/reversal`, {
          headers: withKey(priorPeriod),
          data: { reason: 'Into July', posting_date: '15-07-2026' },
        }),
      ),
    ).toEqual({ status: 409, code: 'accounting.fiscal_period_closed' });
  });

  test('a posting_date before the original is 422 reversal_date_before_original', async ({
    request,
  }) => {
    const approver = await contextFor(request, 'accounting-as-approver', null);
    expect(
      await refusedWith(
        await request.post(`${JOURNALS}/${journalEntrySeedId(2)}/reversal`, {
          headers: withKey(approver),
          data: { reason: 'Too early', posting_date: '14-02-2026' },
        }),
      ),
    ).toEqual({ status: 422, code: 'accounting.reversal_date_before_original' });
  });

  test('the accountant is 403 forbidden', async ({ request }) => {
    const accountant = await contextFor(request, 'accounting-as-accountant', null);
    expect(
      await refusedWith(
        await request.post(`${JOURNALS}/${journalEntrySeedId(2)}/reversal`, {
          headers: withKey(accountant),
          data: { reason: 'Posted in error' },
        }),
      ),
    ).toEqual({ status: 403, code: 'forbidden' });
  });

  test('replaying one Idempotency-Key returns the stored 201 and posts once', async ({
    request,
  }) => {
    const approver = await contextFor(request, 'accounting-as-approver', null);
    const key = randomUUID();
    const reverse = `${JOURNALS}/${journalEntrySeedId(6)}/reversal`;
    const data = { reason: 'Posted in error' };
    const first = await request.post(reverse, {
      headers: { ...approver, 'Idempotency-Key': key },
      data,
    });
    const replay = await request.post(reverse, {
      headers: { ...approver, 'Idempotency-Key': key },
      data,
    });
    expect(first.status()).toBe(201);
    expect(replay.status()).toBe(201);
    expect(replay.headers()['idempotency-replayed']).toBe('true');
    expect(await replay.json()).toEqual(await first.json());

    // Only one reversal took 1031, so the next one issues 1032.
    const next = await request.post(`${JOURNALS}/${journalEntrySeedId(9)}/reversal`, {
      headers: withKey(approver),
      data,
    });
    expect(((await next.json()) as ReversalWire).reversal.entry_number).toBe('1032');
  });
});

test.describe('fake API reports (slice 6, contract F)', () => {
  const REPORTS = api('/accounting/reports');
  const TRIAL = `${REPORTS}/trial-balance`;
  const ROLLUP = `${REPORTS}/account-rollup`;
  const INCOME = `${REPORTS}/income-statement`;
  const BALANCE_SHEET = `${REPORTS}/balance-sheet`;
  const ledgerOf = (accountId: string) => `${REPORTS}/gl-accounts/${accountId}/ledger`;
  const balanceOf = (accountId: string) => api(`/accounting/gl-accounts/${accountId}/balance`);
  const YTD = 'from=01-01-2026&to=07-09-2026';
  const CURSOR_SHAPE = /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
  const CASH = glAccountIdForCode('1000-1.2');
  const USD_CASH = glAccountIdForCode('1000-3.2');

  interface TrialLineWire {
    account_code: string;
    opening_signed: string;
    debit_movement: string;
    credit_movement: string;
    closing_signed: string;
    closing_debit: string;
    closing_credit: string;
    account_currency_code: string;
    account_currency_opening_signed: string;
    account_currency_debit_movement: string;
    account_currency_credit_movement: string;
    account_currency_closing_signed: string;
  }

  interface TrialWire {
    functional_currency_code: string;
    branch_id: string | null;
    fiscal_period_id: string | null;
    from_date: string;
    to_date: string;
    lines: TrialLineWire[];
    total_debit: string;
    total_credit: string;
    balanced: boolean;
  }

  interface StatementLineWire {
    account_code: string;
    parent_account_id: string | null;
    depth: number;
    signed_amount: string;
    amount: string;
    account_currency_signed_amount: string;
    account_currency_amount: string;
  }

  interface SectionWire {
    section: string;
    lines: StatementLineWire[];
    total: string;
  }

  interface IncomeWire {
    fiscal_period_id: string | null;
    from_date: string;
    to_date: string;
    income: SectionWire;
    expenses: SectionWire;
    net_income: string;
    comparative: Omit<IncomeWire, 'comparative'> | null;
  }

  interface BalanceSheetWire {
    as_of_date: string;
    assets: SectionWire;
    liabilities: SectionWire;
    equity: SectionWire;
    current_earnings: string;
    total_assets: string;
    total_liabilities_and_equity: string;
    balanced: boolean;
    comparative: Omit<BalanceSheetWire, 'comparative'> | null;
  }

  interface RollupNodeWire {
    account_code: string;
    parent_account_id: string | null;
    depth: number;
    own_signed: string;
    subtree_signed: string;
  }

  interface MovementWire {
    entry_number: string;
    entry_type: string;
    posting_date: string;
    debit: string;
    credit: string;
    running_balance_signed: string;
  }

  interface LedgerWire {
    branch_id: string | null;
    opening_signed: string;
    account_currency_opening_signed: string;
    movements: MovementWire[];
    closing_signed: string;
    account_currency_closing_signed: string;
    next_cursor: string | null;
  }

  interface BalanceWire {
    as_of_date: string;
    balance_signed: string;
    account_currency_code: string;
    account_currency_balance_signed: string;
  }

  /** A response's status and the problem code it carried. */
  async function refusal(response: APIResponse) {
    const body = (await response.json()) as { code?: string };
    return { status: response.status(), code: body.code };
  }

  async function read<T>(
    request: APIRequestContext,
    url: string,
    headers: Record<string, string>,
  ): Promise<T> {
    const response = await request.get(url, { headers });
    expect(response.status()).toBe(200);
    return (await response.json()) as T;
  }

  const trialLine = (body: TrialWire, code: string): TrialLineWire => {
    const line = body.lines.find((candidate) => candidate.account_code === code);
    if (line === undefined) throw new Error(`no trial balance line ${code}`);
    return line;
  };

  const sectionLine = (section: SectionWire, code: string): StatementLineWire => {
    const line = section.lines.find((candidate) => candidate.account_code === code);
    if (line === undefined) throw new Error(`no statement line ${code}`);
    return line;
  };

  test('the trial balance 01-01-2026..07-09-2026 lists 1000-1.2, 1000-3.2, 2000-3.1, 4000-1.2 in code order with total_debit = total_credit = 98765432110379258.210000 and balanced true', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-controller', null);
    const body = await read<TrialWire>(request, `${TRIAL}?${YTD}`, headers);
    expect(body.lines.map((line) => line.account_code)).toEqual([
      '1000-1.2',
      '1000-3.2',
      '2000-3.1',
      '4000-1.2',
    ]);
    expect(body.total_debit).toBe('98765432110379258.210000');
    expect(body.total_credit).toBe('98765432110379258.210000');
    expect(body.balanced).toBe(true);
    expect(body.functional_currency_code).toBe('KES');
    expect(body.fiscal_period_id).toBeNull();
    expect(body.from_date).toBe('01-01-2026');
    expect(body.to_date).toBe('07-09-2026');
  });

  test("1000-3.2 carries account_currency_code USD, own debit 1000.000000, functional 129500.000000; 1000-1.2's own figures equal its functional ones", async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-controller', null);
    const body = await read<TrialWire>(request, `${TRIAL}?${YTD}`, headers);
    const usd = trialLine(body, '1000-3.2');
    expect(usd.account_currency_code).toBe('USD');
    expect(usd.account_currency_debit_movement).toBe('1000.000000');
    expect(usd.debit_movement).toBe('129500.000000');
    const kes = trialLine(body, '1000-1.2');
    expect(kes.account_currency_opening_signed).toBe(kes.opening_signed);
    expect(kes.account_currency_closing_signed).toBe(kes.closing_signed);
  });

  test('an account with no opening has opening_signed 0 and its credit-side closing_debit is 0', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-controller', null);
    const body = await read<TrialWire>(request, `${TRIAL}?${YTD}`, headers);
    const liability = trialLine(body, '2000-3.1');
    expect(liability.opening_signed).toBe('0');
    expect(liability.closing_debit).toBe('0');
    expect(liability.closing_credit).not.toBe('0');
  });

  test('by fiscal_period_id August 2026 the response echoes it with from_date 01-08-2026, to_date 31-08-2026, and 1000-1.2 opens at 3465.000000', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-controller', null);
    const body = await read<TrialWire>(
      request,
      `${TRIAL}?fiscal_period_id=${fiscalPeriodSeedId(2026, 8)}`,
      headers,
    );
    expect(body.fiscal_period_id).toBe(fiscalPeriodSeedId(2026, 8));
    expect(body.from_date).toBe('01-08-2026');
    expect(body.to_date).toBe('31-08-2026');
    expect(trialLine(body, '1000-1.2').opening_signed).toBe('3465.000000');
  });

  test('Head Office: totals 316645.000000; the branch report viewer: without branch_id 403, Head Office 200 with the same totals, Westlands 403, an unknown branch 403; the controller with an unknown branch 422 branch_not_in_organisation', async ({
    request,
  }) => {
    const controller = await contextFor(request, 'accounting-as-controller', null);
    const office = await read<TrialWire>(
      request,
      `${TRIAL}?${YTD}&branch_id=${IDS.headOffice}`,
      controller,
    );
    expect(office.total_debit).toBe('316645.000000');
    expect(office.total_credit).toBe('316645.000000');
    expect(office.branch_id).toBe(IDS.headOffice);

    const viewer = await contextFor(request, 'accounting-branch-report-viewer', IDS.headOffice);
    expect(await refusal(await request.get(`${TRIAL}?${YTD}`, { headers: viewer }))).toEqual({
      status: 403,
      code: 'forbidden',
    });
    const own = await read<TrialWire>(
      request,
      `${TRIAL}?${YTD}&branch_id=${IDS.headOffice}`,
      viewer,
    );
    expect(own.total_debit).toBe('316645.000000');
    expect(own.total_credit).toBe('316645.000000');
    expect(
      await refusal(
        await request.get(`${TRIAL}?${YTD}&branch_id=${IDS.westlands}`, { headers: viewer }),
      ),
    ).toEqual({ status: 403, code: 'forbidden' });
    expect(
      await refusal(
        await request.get(`${TRIAL}?${YTD}&branch_id=${randomUUID()}`, { headers: viewer }),
      ),
    ).toEqual({ status: 403, code: 'forbidden' });

    expect(
      await refusal(
        await request.get(`${TRIAL}?${YTD}&branch_id=${randomUUID()}`, { headers: controller }),
      ),
    ).toEqual({ status: 422, code: 'accounting.branch_not_in_organisation' });
  });

  test('both forms, neither form, or only from → 422 report_scope_invalid; an unknown period 404 fiscal_period_not_found; to before from 422 report_range_invalid; 367 days 422 report_range_too_wide; an ISO from 400 invalid_parameter', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-controller', null);
    const period = fiscalPeriodSeedId(2026, 8);
    expect(
      await refusal(await request.get(`${TRIAL}?fiscal_period_id=${period}&${YTD}`, { headers })),
    ).toEqual({ status: 422, code: 'accounting.report_scope_invalid' });
    expect(await refusal(await request.get(TRIAL, { headers }))).toEqual({
      status: 422,
      code: 'accounting.report_scope_invalid',
    });
    expect(await refusal(await request.get(`${TRIAL}?from=01-01-2026`, { headers }))).toEqual({
      status: 422,
      code: 'accounting.report_scope_invalid',
    });
    expect(
      await refusal(await request.get(`${TRIAL}?fiscal_period_id=${randomUUID()}`, { headers })),
    ).toEqual({ status: 404, code: 'accounting.fiscal_period_not_found' });
    expect(
      await refusal(await request.get(`${TRIAL}?from=07-09-2026&to=01-01-2026`, { headers })),
    ).toEqual({ status: 422, code: 'accounting.report_range_invalid' });
    expect(
      await refusal(await request.get(`${TRIAL}?from=01-01-2026&to=02-01-2027`, { headers })),
    ).toEqual({ status: 422, code: 'accounting.report_range_too_wide' });
    expect(
      await refusal(await request.get(`${TRIAL}?from=2026-01-01&to=07-09-2026`, { headers })),
    ).toEqual({ status: 400, code: 'invalid_parameter' });
  });

  test('the income statement YTD has income 4000-1.2 amount 134215.000000, empty expenses, net_income 134215.000000 and its functional currency', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-controller', null);
    const body = await read<IncomeWire>(request, `${INCOME}?${YTD}`, headers);
    expect(body).toHaveProperty('functional_currency_code', 'KES');
    expect(sectionLine(body.income, '4000-1.2').amount).toBe('134215.000000');
    expect(body.expenses.lines).toHaveLength(0);
    expect(body.net_income).toBe('134215.000000');
  });

  test('the balance sheet as of 07-09-2026: total_assets = total_liabilities_and_equity = 98765432110379258.210000, current_earnings 134215.000000, empty equity lines, 2000-3.1 amount positive and signed_amount negative; as_of missing 400 missing_parameter', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-controller', null);
    const body = await read<BalanceSheetWire>(
      request,
      `${BALANCE_SHEET}?as_of=07-09-2026`,
      headers,
    );
    expect(body.as_of_date).toBe('07-09-2026');
    expect(body.total_assets).toBe('98765432110379258.210000');
    expect(body.total_liabilities_and_equity).toBe('98765432110379258.210000');
    expect(body.current_earnings).toBe('134215.000000');
    expect(body.balanced).toBe(true);
    expect(body.equity.lines).toHaveLength(0);
    const liability = sectionLine(body.liabilities, '2000-3.1');
    expect(liability.amount.startsWith('-')).toBe(false);
    expect(liability.signed_amount.startsWith('-')).toBe(true);
    expect(await refusal(await request.get(BALANCE_SHEET, { headers }))).toEqual({
      status: 400,
      code: 'missing_parameter',
    });
  });

  test('comparative=true adds the same figures a year earlier: a month end stays one, a window starts the day after its eve a year before, and without it comparative is null', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-controller', null);
    const sheet = await read<BalanceSheetWire>(
      request,
      `${BALANCE_SHEET}?as_of=07-09-2027&comparative=true`,
      headers,
    );
    expect(sheet.comparative?.as_of_date).toBe('07-09-2026');
    expect(sheet.comparative?.total_assets).toBe('98765432110379258.210000');
    const monthEnd = await read<BalanceSheetWire>(
      request,
      `${BALANCE_SHEET}?as_of=28-02-2025&comparative=true`,
      headers,
    );
    expect(monthEnd.comparative?.as_of_date).toBe('29-02-2024');

    const statement = await read<IncomeWire>(
      request,
      `${INCOME}?from=01-01-2027&to=07-09-2027&comparative=true`,
      headers,
    );
    expect(statement.net_income).toBe('0');
    expect(statement.comparative).toMatchObject({
      fiscal_period_id: null,
      from_date: '01-01-2026',
      to_date: '07-09-2026',
      net_income: '134215.000000',
    });
    const leapDay = await read<IncomeWire>(
      request,
      `${INCOME}?from=29-02-2028&to=29-02-2028&comparative=true`,
      headers,
    );
    expect(leapDay.comparative).toMatchObject({
      from_date: '01-03-2027',
      to_date: '28-02-2027',
      net_income: '0',
    });

    const plain = await read<BalanceSheetWire>(
      request,
      `${BALANCE_SHEET}?as_of=07-09-2026`,
      headers,
    );
    expect(plain.comparative).toBeNull();
    expect(
      await refusal(
        await request.get(`${BALANCE_SHEET}?as_of=07-09-2026&comparative=yes`, { headers }),
      ),
    ).toEqual({ status: 400, code: 'invalid_parameter' });
  });

  test('the classified statements tie out, follow the language and explain a year before the books opened', async ({
    request,
  }) => {
    interface CashFlowWire {
      covers_from: string | null;
      books_opened_on: string | null;
      opening_cash: string;
      net_surplus: string;
      operating: { lines: { line_code: string; label: string }[]; total: string };
      net_change_in_cash: string;
      closing_cash: string;
      comparative: Omit<CashFlowWire, 'comparative'> | null;
    }
    interface EquityWire {
      components: { line_code: string }[];
      unclosed_earnings: { surplus: string };
      total: { opening: string; closing: string };
      comparative: unknown;
    }
    const headers = await contextFor(request, 'accounting-classified-statements', null);
    const cash = await read<CashFlowWire>(
      request,
      `${REPORTS}/cash-flow-statement?${YTD}&comparative=true&language_code=sw`,
      headers,
    );
    expect(cash).toMatchObject({
      covers_from: '01-01-2026',
      books_opened_on: '31-12-2025',
      opening_cash: '0',
      net_surplus: '134215.000000',
      net_change_in_cash: '98765432110249758.210000',
      closing_cash: '98765432110249758.210000',
      comparative: { covers_from: null, closing_cash: '0' },
    });
    expect(cash.operating.lines.map((line) => line.label)).toEqual([
      'Change in member loans (sw)',
      'Change in member savings (sw)',
    ]);

    const equity = await read<EquityWire>(request, `${REPORTS}/changes-in-equity?${YTD}`, headers);
    expect(equity.components.map((component) => component.line_code)).toEqual([
      'EQ_SHARES',
      'EQ_RESERVES',
    ]);
    // The assets less the liabilities, all of it the year's surplus.
    expect(equity.unclosed_earnings.surplus).toBe('134215.000000');
    expect(equity.total).toMatchObject({ opening: '0', closing: '134215.000000' });
    expect(equity.comparative).toBeNull();

    expect(
      await refusal(
        await request.get(`${REPORTS}/cash-flow-statement?${YTD}&language_code=fr`, { headers }),
      ),
    ).toEqual({ status: 422, code: 'accounting.statement_language_unavailable' });
    const unclassified = await contextFor(request, 'accounting-as-controller', null);
    expect(
      await refusal(
        await request.get(`${REPORTS}/changes-in-equity?${YTD}`, { headers: unclassified }),
      ),
    ).toEqual({ status: 422, code: 'accounting.statement_accounts_unclassified' });
  });

  test('the roll-up YTD returns 60 nodes in code order, root 1000 subtree_signed 98765432110379258.210000 and own_signed 0; rooted at 1000-1 it starts with that node at depth 1; an unknown root 404 gl_account_not_found', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-controller', null);
    const body = await read<{ items: RollupNodeWire[] }>(request, `${ROLLUP}?${YTD}`, headers);
    expect(body.items).toHaveLength(60);
    const codes = body.items.map((node) => node.account_code);
    expect(codes).toEqual([...codes].sort());
    const root = body.items.find((node) => node.account_code === '1000');
    expect(root).toMatchObject({
      subtree_signed: '98765432110379258.210000',
      own_signed: '0',
    });

    const rooted = await read<{ items: RollupNodeWire[] }>(
      request,
      `${ROLLUP}?${YTD}&root_account_id=${glAccountIdForCode('1000-1')}`,
      headers,
    );
    expect(rooted.items[0]).toMatchObject({ account_code: '1000-1', depth: 1 });

    expect(
      await refusal(
        await request.get(`${ROLLUP}?${YTD}&root_account_id=${randomUUID()}`, { headers }),
      ),
    ).toEqual({ status: 404, code: 'accounting.gl_account_not_found' });
  });

  test("the ledger of 1000-1.2 YTD in pages of 20: 20, 20, 4; page 1 opens at 0 and its first movement is entry 1008 on 01-01-2026 running 108.000000; page 2 opens at page 1's closing; the last closes at 98765432110249758.210000 with next_cursor null", async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-controller', null);
    const first = await read<LedgerWire>(request, `${ledgerOf(CASH)}?${YTD}&size=20`, headers);
    expect(first.movements).toHaveLength(20);
    expect(first.opening_signed).toBe('0');
    expect(first.movements[0]).toMatchObject({
      entry_number: '1008',
      posting_date: '01-01-2026',
      running_balance_signed: '108.000000',
    });
    expect(first.next_cursor).toMatch(CURSOR_SHAPE);

    const second = await read<LedgerWire>(
      request,
      `${ledgerOf(CASH)}?${YTD}&size=20&cursor=${first.next_cursor ?? ''}`,
      headers,
    );
    expect(second.movements).toHaveLength(20);
    expect(second.opening_signed).toBe(first.closing_signed);

    const last = await read<LedgerWire>(
      request,
      `${ledgerOf(CASH)}?${YTD}&size=20&cursor=${second.next_cursor ?? ''}`,
      headers,
    );
    expect(last.movements).toHaveLength(4);
    expect(last.closing_signed).toBe('98765432110249758.210000');
    expect(last.next_cursor).toBeNull();
  });

  test('the cursor is v1.<payload>.<mac>; resuming it with another window, another branch or another account is 422 report_cursor_invalid, while another size is accepted; a token sealed 31 minutes in the past is 422 report_cursor_invalid; v1.abc.def is 422 report_cursor_invalid', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-controller', null);
    const first = await read<LedgerWire>(request, `${ledgerOf(CASH)}?${YTD}&size=20`, headers);
    const token = first.next_cursor ?? '';
    expect(token).toMatch(CURSOR_SHAPE);

    const invalid = { status: 422, code: 'accounting.report_cursor_invalid' };
    expect(
      await refusal(
        await request.get(
          `${ledgerOf(CASH)}?from=01-01-2026&to=06-09-2026&size=20&cursor=${token}`,
          { headers },
        ),
      ),
    ).toEqual(invalid);
    expect(
      await refusal(
        await request.get(
          `${ledgerOf(CASH)}?${YTD}&branch_id=${IDS.headOffice}&size=20&cursor=${token}`,
          { headers },
        ),
      ),
    ).toEqual(invalid);
    expect(
      await refusal(
        await request.get(`${ledgerOf(USD_CASH)}?${YTD}&size=20&cursor=${token}`, { headers }),
      ),
    ).toEqual(invalid);
    const resized = await read<LedgerWire>(
      request,
      `${ledgerOf(CASH)}?${YTD}&size=5&cursor=${token}`,
      headers,
    );
    expect(resized.movements).toHaveLength(5);

    const expired = sealLedgerCursor(
      {
        organisationId: IDS.greenfield,
        actorId: ACCOUNTING_SCENARIO_IDS.members.controller.user,
        accountId: CASH,
        branchId: null,
        from: '2026-01-01',
        to: '2026-09-07',
        afterDate: '2026-01-01',
        afterLineId: randomUUID(),
        balance: '0',
        ownBalance: '0',
        recordedThrough: 45,
      },
      Math.floor(Date.now() / 1000) - 31 * 60,
    );
    expect(
      await refusal(await request.get(`${ledgerOf(CASH)}?${YTD}&cursor=${expired}`, { headers })),
    ).toEqual(invalid);
    expect(
      await refusal(await request.get(`${ledgerOf(CASH)}?${YTD}&cursor=v1.abc.def`, { headers })),
    ).toEqual(invalid);
  });

  test('size 0 and 101 are 422 report_page_size_invalid; size x is 400; missing to is 400 missing_parameter; an unknown account is 404', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-controller', null);
    for (const size of ['0', '101']) {
      expect(
        await refusal(await request.get(`${ledgerOf(CASH)}?${YTD}&size=${size}`, { headers })),
      ).toEqual({ status: 422, code: 'accounting.report_page_size_invalid' });
    }
    expect(
      await refusal(await request.get(`${ledgerOf(CASH)}?${YTD}&size=x`, { headers })),
    ).toEqual({ status: 400, code: 'invalid_parameter' });
    expect(
      await refusal(await request.get(`${ledgerOf(CASH)}?from=01-01-2026`, { headers })),
    ).toEqual({ status: 400, code: 'missing_parameter' });
    expect(
      await refusal(await request.get(`${ledgerOf(randomUUID())}?${YTD}`, { headers })),
    ).toEqual({ status: 404, code: 'accounting.gl_account_not_found' });
  });

  test("page 1 of 1000-1.2 from 01-08-2026 to 07-09-2026 at size 5, then a reversal of 1003 dated 03-08-2026, then page 2 is 422 report_cursor_stale; a fresh page 1 includes the reversal's credit", async ({
    request,
  }) => {
    const headers = await contextFor(request, 'accounting-as-all-roles-with-prior-period', null);
    const window = 'from=01-08-2026&to=07-09-2026';
    const first = await read<LedgerWire>(request, `${ledgerOf(CASH)}?${window}&size=5`, headers);
    const token = first.next_cursor ?? '';
    expect(token).toMatch(CURSOR_SHAPE);

    const reversal = await request.post(
      api(`/accounting/journals/${journalEntrySeedId(3)}/reversal`),
      {
        headers: withKey(headers),
        data: { reason: 'Posted in error', posting_date: '03-08-2026' },
      },
    );
    expect(reversal.status()).toBe(201);

    expect(
      await refusal(
        await request.get(`${ledgerOf(CASH)}?${window}&size=5&cursor=${token}`, { headers }),
      ),
    ).toEqual({ status: 422, code: 'accounting.report_cursor_stale' });

    const fresh = await read<LedgerWire>(request, `${ledgerOf(CASH)}?${window}&size=100`, headers);
    const credit = fresh.movements.find((movement) => movement.entry_type === 'REVERSAL');
    expect(credit).toBeDefined();
    expect(credit?.debit).toBe('0');
    expect(credit?.credit).not.toBe('0');
  });

  test('the balance of 1000-1.2 is 98765432110249758.210000 as of 07-09-2026; with Head Office 187145.000000; 1000-3.2 is 129500.000000 functional and 1000.000000 USD; an unknown account 404; the accountant 403', async ({
    request,
  }) => {
    const controller = await contextFor(request, 'accounting-as-controller', null);
    const total = await read<BalanceWire>(request, balanceOf(CASH), controller);
    expect(total.as_of_date).toBe('07-09-2026');
    expect(total.balance_signed).toBe('98765432110249758.210000');

    const office = await read<BalanceWire>(
      request,
      `${balanceOf(CASH)}?branch_id=${IDS.headOffice}`,
      controller,
    );
    expect(office.balance_signed).toBe('187145.000000');

    const usd = await read<BalanceWire>(request, balanceOf(USD_CASH), controller);
    expect(usd.balance_signed).toBe('129500.000000');
    expect(usd.account_currency_code).toBe('USD');
    expect(usd.account_currency_balance_signed).toBe('1000.000000');

    expect(
      await refusal(await request.get(balanceOf(randomUUID()), { headers: controller })),
    ).toEqual({ status: 404, code: 'accounting.gl_account_not_found' });

    const accountant = await contextFor(request, 'accounting-as-accountant', null);
    expect(await refusal(await request.get(balanceOf(CASH), { headers: accountant }))).toEqual({
      status: 403,
      code: 'forbidden',
    });
  });

  test('approving manual journal 41 (Office supplies, branchless, 07-09-2026: debit 5000-3.1, credit 1000-1.2, KES 12000.00) adds 5000-3.1 at 12000.000000 to the trial balance, an expenses line to the income statement (net income 122215.000000), and a credit row on the ledger of 1000-1.2', async ({
    request,
  }) => {
    const allRoles = await contextFor(request, 'accounting-as-all-roles', null);
    const approved = await request.post(
      api(`/accounting/manual-journals/${manualJournalSeedId(41)}/approve`),
      { headers: withKey(allRoles) },
    );
    expect(approved.status()).toBe(200);

    const trial = await read<TrialWire>(request, `${TRIAL}?${YTD}`, allRoles);
    expect(trialLine(trial, '5000-3.1').closing_debit).toBe('12000.000000');

    const income = await read<IncomeWire>(request, `${INCOME}?${YTD}`, allRoles);
    expect(sectionLine(income.expenses, '5000-3.1').amount).toBe('12000.000000');
    expect(income.net_income).toBe('122215.000000');

    const ledger = await read<LedgerWire>(request, `${ledgerOf(CASH)}?${YTD}&size=100`, allRoles);
    expect(ledger.movements.some((movement) => movement.credit === '12000.000000')).toBe(true);
  });
});
