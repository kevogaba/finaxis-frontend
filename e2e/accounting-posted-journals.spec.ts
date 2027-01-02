import { expect, test, type Locator, type Page } from '@playwright/test';
import { journalEntrySeedId } from './fake-api/ledger.mts';
import { manualJournalSeedId } from './fake-api/routes/manual-journals.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  statusChip,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

// Posted journals, lineage and reversal (slice 5) in the browser, against the e2e fake API. Each test
// mints its own run (`authenticate`), so a reversal one test posts is invisible to the others. The
// ledger (fake-api/ledger.mts) holds 45 entries: 1001-1030 are the posted manual journals (the entry
// number is 1000 plus the journal's number), 986-1000 are the savings, loan and revaluation postings.
// The run's business date is 07-09-2026. Branches: entries 1001, 1004, ... are Head Office; 1002,
// 1005, ... Westlands; 1003, 1006, ... and 995, 999, 1044-free branchless ones are All branches.

const LIST = '/accounting/journals';
const LIST_HEADING = 'Posted journals';
const FIND = `${LIST}/find`;
const FIND_HEADING = 'Find a journal';
const LIST_TABLE = 'Posted journals';
/** The window every search test uses unless it is about the default (the seed's whole ledger). */
const WINDOW = 'from=2026-01-01&to=2026-09-07';
const WINDOW_URL = `${LIST}?${WINDOW}`;

const NOTE_INVALID_CURSOR = 'That page link is no longer valid, so the first page is shown.';
const NOTE_INVERTED = 'The end date is before the start date. Change the dates to search.';
const NOTE_TOO_WIDE = 'A search covers at most 366 days. Narrow the dates.';
const NOTE_SCOPED =
  "You can see the journals of your branches only. Institution-level journals and other branches' journals aren't listed.";
const FORBIDDEN_TITLE = "You don't have permission";
const FORBIDDEN_LIST = 'Posted journals need the journal view permission.';
const FORBIDDEN_RECORD = "This journal isn't on a branch you can see.";

const SELF_REVERSAL = 'You posted or prepared this journal, so a different person must reverse it.';
const HEAD_OFFICE_SELECT =
  'This journal was posted to Head Office. Select Head Office to reverse it.';
const BRANCH_MISMATCH = 'This journal belongs to a branch. Select that branch, then reverse it.';
const LEDGER_BUSY = "The ledger was busy. Try again; it's safe to retry.";
const CLOSED_PERIOD =
  "This date's fiscal period is closed. Choose a date in an open period, or leave it blank.";

/** The entry numbers of a page of the search, newest first (`1000 - 986` then the manual ones). */
const numbers = (from: number, to: number): string[] =>
  Array.from({ length: from - to + 1 }, (_, index) => String(from - index));

// The full 45 by posting date, newest first, as the keyset cursor pages them (20, 20, 5).
const PAGE_ONE = [...numbers(1000, 986), '1007', '1014', '1021', '1028', '1027'];
const PAGE_TWO = [
  '1006',
  '1013',
  '1020',
  '1019',
  '1026',
  '1005',
  '1012',
  '1011',
  '1018',
  '1025',
  '1004',
  '1003',
  '1010',
  '1017',
  '1024',
  '1023',
  '1030',
  '1002',
  '1009',
  '1016',
];
const PAGE_THREE = ['1015', '1022', '1029', '1001', '1008'];
/** Head Office's entries (16), newest first: one page. */
const HEAD_OFFICE = [
  '1000',
  '994',
  '992',
  '990',
  '988',
  '986',
  '1007',
  '1028',
  '1013',
  '1019',
  '1025',
  '1004',
  '1010',
  '1016',
  '1022',
  '1001',
];

const entryPath = (n: number) => `${LIST}/${journalEntrySeedId(n)}`;
const manualPath = (n: number) => `/accounting/manual-journals/${manualJournalSeedId(n)}`;

/** A button in the page's `main` (never a dialog's copy of the same label). */
const mainButton = (page: Page, name: string): Locator =>
  page.getByRole('main').getByRole('button', { name, exact: true });

/** A link in the page's `main`. */
const mainLink = (page: Page, name: string): Locator =>
  page.getByRole('main').getByRole('link', { name, exact: true });

// A reason dialog is an alertdialog.
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

/** The confirm button of the open dialog. */
const confirm = (page: Page, name: string) =>
  dialog(page).getByRole('button', { name, exact: true });

/** A named refusal, shown inside the open dialog. */
const dialogAlert = (page: Page, message: string) =>
  dialog(page).getByRole('alert').filter({ hasText: message });

const reasonBox = (page: Page) =>
  dialog(page).getByRole('textbox', { name: 'Reason for the reversal', exact: true });

/** The entry numbers in the search table, in the order shown. */
const entriesIn = (page: Page) =>
  page
    .getByRole('main')
    .getByRole('table', { name: LIST_TABLE, exact: true })
    .locator('tbody tr td:first-child a')
    .allTextContents();

const expectEntries = (page: Page, expected: readonly string[]) =>
  expect.poll(() => entriesIn(page)).toEqual([...expected]);

const pager = (page: Page): Locator =>
  page.getByRole('main').getByRole('navigation', { name: 'Pagination' });
/** A press while a page still loads is ignored, so each turn waits for its page. */
const turnPage = async (page: Page, button: Locator) => {
  await button.click();
  await expect(pager(page)).toHaveAttribute('aria-busy', 'false');
};
const nextPage = (page: Page) => pager(page).getByRole('button', { name: 'Next page' });
const previousPage = (page: Page) => pager(page).getByRole('button', { name: 'Previous page' });

/** The Accounting navigation, in the shell. */
const accountingNav = (page: Page): Locator =>
  page.getByRole('navigation', { name: 'Accounting', exact: true });

/** Opens a page at All branches. */
const enter = (page: Page, pathname: string, heading: string) =>
  enterAdmin(page, pathname, { heading, branch: null });

/** A further page of the same run: the context is already selected, so only the URL changes. */
async function visit(page: Page, pathname: string, heading: string | RegExp) {
  await page.goto(pathname);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
}

/**
 * Opens a page for a member whose only assignment is Head Office: choosing the organisation pins
 * the branch, so there is no branch step. No one-off visibility check, which skipped the choice
 * when it ran early.
 */
const enterAtHeadOffice = (page: Page, pathname: string, heading: string) =>
  enterAdmin(page, pathname, { heading, branch: null });

/** Opens the Reverse dialog on the record the page shows. */
async function openReverse(page: Page) {
  await mainButton(page, 'Reverse').click();
  await expect(dialog(page)).toBeVisible();
}

test.describe('posted journals: search', () => {
  test('shows 20 entries newest first; Next, Next shows the last 5 and Next is disabled; Previous twice returns; cursor and trail survive a reload', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, WINDOW_URL, LIST_HEADING);

    await expectEntries(page, PAGE_ONE);
    await expect(mainText(page, '1–20 of more than 20', { exact: true })).toBeVisible();

    await turnPage(page, nextPage(page));
    await expectEntries(page, PAGE_TWO);
    await turnPage(page, nextPage(page));
    await expectEntries(page, PAGE_THREE);
    await expect(mainText(page, '41–45 of 45', { exact: true })).toBeVisible();
    // The last page is short, so the backend returns no cursor and Next is disabled.
    await expect(nextPage(page)).toBeDisabled();

    await page.reload();
    await expectEntries(page, PAGE_THREE);
    const trail = new URL(page.url()).searchParams.get('trail');
    // The first page's cursor is '' and the second page's is the last entry of the first page.
    expect(JSON.parse(trail ?? 'null')).toEqual(['', `2026-06-22.${journalEntrySeedId(27)}`]);

    await turnPage(page, previousPage(page));
    await expectEntries(page, PAGE_TWO);
    await turnPage(page, previousPage(page));
    await expectEntries(page, PAGE_ONE);
    await expect(nextPage(page)).toBeEnabled();

    const url = new URL(page.url());
    expect(url.searchParams.has('cursor')).toBe(false);
    expect(url.searchParams.has('trail')).toBe(false);
  });

  test('filters by type, and says so when there are none', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver-with-reads');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, WINDOW_URL, LIST_HEADING);

    await selectMuiOption(page, 'Type', /^Reversal$/);
    await expect(page).toHaveURL(/entry_type=REVERSAL/);
    const table = page.getByRole('main').getByRole('table');
    await expect(table.getByText('Reversal', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Manual', { exact: true })).toHaveCount(0);

    await selectMuiOption(page, 'Type', /^Year-end closing$/);
    await expect(mainText(page, 'No journals were posted in this window.')).toBeVisible();
  });

  test('filters to Head Office (16 entries, one page) and back to All branches', async ({
    context,
    page,
  }, testInfo) => {
    // The branch options come from the branch index, which needs `branch.view`: the accountant has
    // no branch names to choose from, so the approver with the reads does the filtering.
    await authenticate(context, testInfo, 'accounting-as-approver-with-reads');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, WINDOW_URL, LIST_HEADING);

    await selectMuiOption(page, 'Branch', /^Head Office$/);
    await expect(page).toHaveURL(/branch_id=/);
    await expectEntries(page, HEAD_OFFICE);
    await expect(mainText(page, '16 journals on this page')).toBeVisible();
    await expect(nextPage(page)).toBeDisabled();

    await selectMuiOption(page, 'Branch', /^All branches$/);
    await expect(page).not.toHaveURL(/branch_id=/);
    await expectEntries(page, PAGE_ONE);
  });

  test('a hand-edited cursor of abc shows the first page with the note', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, LIST, LIST_HEADING);

    await visit(page, `${WINDOW_URL}&cursor=abc`, LIST_HEADING);
    await expect(mainText(page, NOTE_INVALID_CURSOR)).toBeVisible();
    await expectEntries(page, PAGE_ONE);
  });

  test('an inverted window and a 367-day window send nothing and say why', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, LIST, LIST_HEADING);

    await visit(page, `${LIST}?from=2026-09-07&to=2026-01-01`, LIST_HEADING);
    await expect(mainText(page, NOTE_INVERTED)).toBeVisible();
    await expect(page.getByRole('main').getByRole('table', { name: LIST_TABLE })).toHaveCount(0);

    // 1 January 2026 to 2 January 2027 is 367 days inclusive.
    await visit(page, `${LIST}?from=2026-01-01&to=2027-01-02`, LIST_HEADING);
    await expect(mainText(page, NOTE_TOO_WIDE)).toBeVisible();
    await expect(page.getByRole('main').getByRole('table', { name: LIST_TABLE })).toHaveCount(0);
  });

  test('the number jump opens journal 1001; 999999 says no journal has that number', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, WINDOW_URL, LIST_HEADING);

    const main = page.getByRole('main');
    await main.getByRole('textbox', { name: 'Entry number', exact: true }).fill('1001');
    await mainButton(page, 'Go').click();
    await expect(page).toHaveURL(new RegExp(`${entryPath(1)}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Journal 1001' })).toBeVisible();

    await visit(page, FIND, FIND_HEADING);
    await main.getByRole('textbox', { name: 'Entry number', exact: true }).fill('999999');
    await mainButton(page, 'Go').click();
    await expect(mainText(page, 'No journal has the number 999999.')).toBeVisible();
    await expect(page).toHaveURL(/find\?number=999999/);
  });

  test('opening /accounting/journals as an approver with the reads lands on from=2026-01-01&to=2026-09-07', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver-with-reads');
    await enter(page, LIST, LIST_HEADING);

    await expect(page).toHaveURL(/from=2026-01-01/);
    await expect(page).toHaveURL(/to=2026-09-07/);
    await expectEntries(page, PAGE_ONE);
  });

  test('clearing the defaulted Posted from date redirects back to the same window and the field shows it again', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, WINDOW_URL, LIST_HEADING);

    // The page sends a window with no `from` to 1 January of the `to` year: the same URL again.
    const from = page.getByRole('main').getByLabel('Posted from', { exact: true });
    await from.fill('');
    await from.blur();

    await expect(page).toHaveURL(new RegExp(`${LIST}\\?from=2026-01-01&to=2026-09-07$`));
    await expect(from).toHaveValue('2026-01-01');
    await expectEntries(page, PAGE_ONE);
  });
});

test.describe('posted journals: the record', () => {
  test('journal 1005 shows its lines, Balanced, Manual type and a lineage link to Posted journal 05', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, entryPath(5), 'Journal 1005');

    const lines = page.getByRole('main').getByRole('table', { name: 'Journal lines', exact: true });
    await expect(lines).toBeVisible();
    await expect(mainText(page, 'Balanced', { exact: true })).toBeVisible();
    await expect(mainText(page, 'Manual', { exact: true }).first()).toBeVisible();
    await expect(mainLink(page, 'Manual journal: Posted journal 05')).toHaveAttribute(
      'href',
      manualPath(5),
    );
  });

  test('journal 994 (USD deposit) shows rate 129.5 and the functional amount KES 129,500.00', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, entryPath(39), 'Journal 994');

    const lines = page.getByRole('main').getByRole('table', { name: 'Journal lines', exact: true });
    await expect(lines.getByRole('cell', { name: '129.5', exact: true })).toBeVisible();
    await expect(lines.getByRole('cell', { name: /129,500\.00/ }).first()).toBeVisible();
  });

  test('journal 995 totals 98,765,432,109,876,543.21 exactly', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, entryPath(40), 'Journal 995');

    await expect(mainText(page, /98,765,432,109,876,543\.21/).first()).toBeVisible();
    await expect(mainText(page, 'All branches').first()).toBeVisible();
  });

  test('journal 996 shows Reversed, Reversed by journal 997 and a corrected-by request; 997 shows Reverses journal 996', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, entryPath(41), 'Journal 996');

    await expect(statusChip(page, 'Reversed')).toBeVisible();
    await expect(mainLink(page, 'Journal 997')).toHaveAttribute('href', entryPath(42));
    await expect(mainText(page, 'Reversed by', { exact: true })).toBeVisible();
    await expect(mainText(page, 'Corrected by posting request', { exact: true })).toBeVisible();

    await visit(page, entryPath(42), 'Journal 997');
    await expect(mainText(page, 'Reverses', { exact: true })).toBeVisible();
    await expect(mainLink(page, 'Journal 996')).toHaveAttribute('href', entryPath(41));
  });

  test('a posted manual journal links to its posted journal', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, manualPath(1), 'Posted journal 01');

    await expect(mainLink(page, 'Open the posted journal')).toHaveAttribute('href', entryPath(1));
  });

  test('an accountant sees no Reverse button on a posted journal', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, entryPath(3), 'Journal 1003');

    await expect(page.getByRole('button', { name: 'Reverse', exact: true })).toHaveCount(0);
  });
});

test.describe('posted journals: reversal', () => {
  test('reverses 1003 with a reason: the record shows Reversed by journal 1031; 1031 is a Reversal of 1003 with no Reverse', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, entryPath(3), 'Journal 1003');

    await openReverse(page);
    await expect(
      dialog(page).getByRole('heading', { name: 'Reverse journal 1003?' }),
    ).toBeVisible();
    await reasonBox(page).fill('Posted to the wrong account');
    await confirm(page, 'Reverse journal').click();

    await expect(statusChip(page, 'Reversed')).toBeVisible();
    // The reversal's id is minted by the fake, so the record is reached through its link.
    await mainLink(page, 'Journal 1031').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Journal 1031' })).toBeVisible();
    await expect(mainText(page, 'Reversal', { exact: true }).first()).toBeVisible();
    await expect(mainLink(page, 'Journal 1003')).toHaveAttribute('href', entryPath(3));
    await expect(page.getByRole('button', { name: 'Reverse', exact: true })).toHaveCount(0);
  });

  test('the reason is required: the browser holds the submit back and the dialog stays open', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, entryPath(3), 'Journal 1003');

    await openReverse(page);
    await confirm(page, 'Reverse journal').click();
    await expect(reasonBox(page)).toHaveJSProperty('validity.valueMissing', true);
    await expect(dialog(page)).toBeVisible();
  });

  test('1030 offers no Reverse to the person who posted it, and says why', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, entryPath(30), 'Journal 1030');

    await expect(mainText(page, SELF_REVERSAL)).toBeVisible();
    await expect(mainText(page, 'Posted by')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reverse', exact: true })).toHaveCount(0);
  });

  test('996 offers no Reverse and links the journal that reversed it, 997', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, entryPath(41), 'Journal 996');

    await expect(mainLink(page, 'Journal 997')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reverse', exact: true })).toHaveCount(0);
  });

  test('1001 offers no Reverse at All branches and says to select Head Office', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver-with-reads');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, entryPath(1), 'Journal 1001');

    await expect(mainText(page, HEAD_OFFICE_SELECT)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reverse', exact: true })).toHaveCount(0);
  });

  test('reverses 1001 from Head Office', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-at-head-office-as-approver');
    await enterAtHeadOffice(page, entryPath(1), 'Journal 1001');

    await openReverse(page);
    await reasonBox(page).fill('Reversed from Head Office');
    await confirm(page, 'Reverse journal').click();
    await expect(statusChip(page, 'Reversed')).toBeVisible();
    await expect(mainLink(page, 'Journal 1031')).toBeVisible();
  });

  test('reverses 1003 dated 15 August 2026 and the reversal is posted on 15 Aug 2026', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver-with-prior-period');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, entryPath(3), 'Journal 1003');

    await openReverse(page);
    await dialog(page).getByLabel('Posting date', { exact: true }).fill('2026-08-15');
    await reasonBox(page).fill('Dated back to August');
    await confirm(page, 'Reverse journal').click();

    await expect(statusChip(page, 'Reversed')).toBeVisible();
    await mainLink(page, 'Journal 1031').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Journal 1031' })).toBeVisible();
    await expect(mainText(page, /Posted .*15 Aug 2026/).first()).toBeVisible();
  });

  test('a July date is refused on the date field as a closed period', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver-with-prior-period');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, entryPath(3), 'Journal 1003');

    await openReverse(page);
    await dialog(page).getByLabel('Posting date', { exact: true }).fill('2026-07-15');
    await reasonBox(page).fill('Dated into a closed period');
    await confirm(page, 'Reverse journal').click();

    await expect(dialog(page).getByText(CLOSED_PERIOD)).toBeVisible();
    await expect(dialog(page)).toBeVisible();
    await expect(reasonBox(page)).toHaveValue('Dated into a closed period');
  });

  test('reversing 1001 from a session that has since moved to All branches is refused as a branch mismatch, keeping the reason', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-at-head-office-as-approver');
    await enterAtHeadOffice(page, entryPath(1), 'Journal 1001');
    await openReverse(page);
    await reasonBox(page).fill('Reversed after the branch changed');

    // The selected context moves to All branches behind the open dialog (as another tab of the same
    // browser would do), so the dialog's session is stale: the platform names the branch it must be
    // reversed from.
    const selected = await page.request.post('/api/context/branch', { data: { branch_id: null } });
    expect(selected.ok()).toBe(true);

    await confirm(page, 'Reverse journal').click();
    await expect(dialogAlert(page, BRANCH_MISMATCH)).toBeVisible();
    await expect(dialog(page)).toBeVisible();
    await expect(reasonBox(page)).toHaveValue('Reversed after the branch changed');
  });

  test('reversing 1012 when the ledger is busy on every attempt is refused as retryable, keeping the reason', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, entryPath(12), 'Journal 1012');

    await openReverse(page);
    await reasonBox(page).fill('Reversed while the ledger was busy');
    await confirm(page, 'Reverse journal').click();

    await expect(dialogAlert(page, LEDGER_BUSY)).toBeVisible();
    await expect(dialog(page)).toBeVisible();
    await expect(reasonBox(page)).toHaveValue('Reversed while the ledger was busy');
  });
});

test.describe('posted journals: access', () => {
  test('a Head Office journal viewer has Posted journals in the nav, lands with its branch, sees the scoped note and no All branches option, and lists 16 entries', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-branch-journal-viewer');
    await enterAtHeadOffice(page, LIST, LIST_HEADING);

    await expect(accountingNav(page).getByRole('link', { name: 'Posted journals' })).toBeVisible();
    await expect(page).toHaveURL(/branch_id=/);
    await expect(mainText(page, NOTE_SCOPED)).toBeVisible();

    await page.getByRole('main').getByRole('combobox', { name: 'Branch', exact: true }).click();
    await expect(page.getByRole('option', { name: 'All branches', exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');

    // This reader can't see the business date, so the list opens on the real year: name the seed's.
    await visit(page, `${LIST}?${WINDOW}`, LIST_HEADING);
    await expect(mainText(page, '16 journals on this page')).toBeVisible();
    await expectEntries(page, HEAD_OFFICE);
  });

  test('a Head Office journal viewer sees the forbidden sentence on a Westlands journal and on a branchless one', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-branch-journal-viewer');
    await enterAtHeadOffice(page, LIST, LIST_HEADING);

    await visit(page, entryPath(2), 'Posted journal');
    await expect(mainText(page, FORBIDDEN_TITLE)).toBeVisible();
    await expect(mainText(page, FORBIDDEN_RECORD)).toBeVisible();

    await page.goto(entryPath(3));
    await expect(mainText(page, FORBIDDEN_TITLE)).toBeVisible();
    await expect(mainText(page, FORBIDDEN_RECORD)).toBeVisible();
  });

  test('a Head Office journal viewer finding 1002 is told it is not on a branch it can see', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-branch-journal-viewer');
    await enterAtHeadOffice(page, LIST, LIST_HEADING);

    await visit(page, `${FIND}?number=1002`, FIND_HEADING);
    await expect(
      mainText(page, 'No journal numbered 1002 is on a branch you can see.'),
    ).toBeVisible();
  });

  test('a controller has no Posted journals nav item and sees the forbidden state at the URL', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller');
    await enter(page, '/accounting', 'Accounting');

    await expect(accountingNav(page).getByRole('link', { name: 'Posted journals' })).toHaveCount(0);

    await page.goto(LIST);
    await expect(mainText(page, FORBIDDEN_TITLE)).toBeVisible();
    await expect(mainText(page, FORBIDDEN_LIST)).toBeVisible();
  });
});

test.describe('posted journals: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    const label = `${a11yCase.colorScheme}, ${a11yCase.label}`;

    test(`the search has no serious accessibility violations and no horizontal overflow at 375 px (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-accountant');
      await applyA11yCase(page, a11yCase);
      await enter(page, LIST, LIST_HEADING);
      await visit(page, WINDOW_URL, LIST_HEADING);
      await expectEntries(page, PAGE_ONE);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the record with its lineage has no serious accessibility violations and no horizontal overflow at 375 px (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-accountant');
      await applyA11yCase(page, a11yCase);
      await enter(page, LIST, LIST_HEADING);
      await visit(page, entryPath(41), 'Journal 996');
      await expect(mainText(page, 'Reversed by', { exact: true })).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the Reverse dialog with its posting date open has no serious accessibility violations and no horizontal overflow at 375 px (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-approver-with-prior-period');
      await applyA11yCase(page, a11yCase);
      await enter(page, LIST, LIST_HEADING);
      await visit(page, entryPath(3), 'Journal 1003');
      await openReverse(page);
      await expect(dialog(page).getByLabel('Posting date', { exact: true })).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the find page with a not-found message has no serious accessibility violations and no horizontal overflow at 375 px (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-accountant');
      await applyA11yCase(page, a11yCase);
      await enter(page, LIST, LIST_HEADING);
      await visit(page, `${FIND}?number=999999`, FIND_HEADING);
      // A role query skips the production build's hidden copy of the form while it streams in; a text
      // query could match that copy, and axe would then scan a field whose label is not laid out yet.
      const field = page
        .getByRole('main')
        .getByRole('textbox', { name: 'Entry number', exact: true });
      await expect(field).toHaveValue('999999');
      await expect(field).toHaveAccessibleDescription('No journal has the number 999999.');
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});

test.describe('posted journals: reversal above the authority limit', () => {
  test("refuses a reversal above the approver's reversal limit, naming it with no amount, and reverses nothing", async ({
    context,
    page,
  }, testInfo) => {
    // The approver's own reversal limit is KES 1; journal 1003 is far larger (ADR 0060 W5, #508).
    await authenticate(context, testInfo, 'accounting-as-approver-over-reversal-limit');
    await enter(page, LIST, LIST_HEADING);
    await visit(page, entryPath(3), 'Journal 1003');

    await openReverse(page);
    await reasonBox(page).fill('Reverse it');
    await confirm(page, 'Reverse journal').click();

    await expect(
      dialog(page).getByText('This amount is above your authority limit.'),
    ).toBeVisible();
    await expect(statusChip(page, 'Reversed')).toHaveCount(0);
  });
});
