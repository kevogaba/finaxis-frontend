import { expect, test, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { withViews } from '../auth/permission-views';
import { ProblemError, type Problem } from './fake-api/http.mts';
import { keysetPage } from './fake-api/keyset.mts';
import {
  closeRequestSeedId,
  fiscalPeriodSeedId,
  fiscalYearSeedId,
} from './fake-api/routes/fiscal-calendar.mts';
import { ACCOUNTING_BASELINE, ACCOUNTING_SETS, type ScenarioName } from './fake-api/scenarios.mts';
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
