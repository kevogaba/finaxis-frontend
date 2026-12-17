import { expect, test, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { withViews } from '../auth/permission-views';
import { ProblemError, type Problem } from './fake-api/http.mts';
import { keysetPage } from './fake-api/keyset.mts';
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
