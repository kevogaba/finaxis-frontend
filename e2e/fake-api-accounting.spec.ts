import { expect, test } from '@playwright/test';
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
