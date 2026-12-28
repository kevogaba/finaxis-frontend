import { expect, test, type Locator, type Page } from '@playwright/test';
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

// Manual journals and the Accounting approvals area (slice 4) in the browser, against the e2e fake
// API. Each test mints its own run (`authenticate`), so the state a test changes is its own. The
// seed (fake-api/routes/manual-journals.mts) holds 45 journals, newest first by id: 1-30 posted,
// 31-34 cancelled, 35-40 drafts, 41-45 waiting for approval. The run's business date is 07-09-2026.

const JOURNALS = '/accounting/manual-journals';
const JOURNALS_HEADING = 'Manual journals';
const NEW_JOURNAL = `${JOURNALS}/new`;
const NEW_JOURNAL_HEADING = 'New journal';
const APPROVALS = '/accounting/approvals';
const APPROVALS_HEADING = 'Approvals';
const LIST_TABLE = 'Manual journals';
const APPROVALS_TABLE = 'Waiting for approval';

const NOTE_INVALID_CURSOR = 'That page link is no longer valid, so the first page is shown.';
const NOTE_INVERTED = 'The end date is before the start date, so the dates are ignored.';
const NOTE_DATES = 'A date filter hides drafts that have no posting date.';
const NOTE_BRANCH_ONLY =
  'Manual journals need access across the organisation. Your access is limited to some branches.';
const NOTE_NO_ACCOUNTING = 'No accounting access';
const FORBIDDEN_TITLE = "You don't have permission";

const SELF_APPROVAL =
  'You created or submitted this journal, so a different person must approve it.';
const NOT_THE_MAKER = 'Only the person who created this draft can edit it.';
const RATE_REQUIRED =
  'Every foreign-currency line needs its exchange rate before the journal can be submitted.';
const HEAD_OFFICE_SELECT = /Select Head Office to approve it\./;

/** The seeded titles that are not "Posted journal NN", by journal number. */
const SEEDED_TITLES: Readonly<Record<number, string>> = {
  31: 'Cancelled draft 31',
  32: 'Cancelled draft 32',
  33: 'Stranded draft 33',
  34: 'Stranded draft 34',
  35: 'Accrue August rent',
  36: 'USD deposit received',
  37: 'USD fee awaiting rate',
  38: 'Undated reclassification',
  39: 'Year-end reclassification',
  40: 'All roles draft',
  41: 'Office supplies',
  42: 'Head Office petty cash',
  43: 'Westlands USD transfer',
  44: 'August accrual correction',
  45: 'All roles submission',
};

const titleOf = (n: number): string =>
  SEEDED_TITLES[n] ?? `Posted journal ${String(n).padStart(2, '0')}`;

/** Titles for journal numbers `from` down to `to`: the list's order (newest first). */
const newestFirst = (from: number, to: number): string[] =>
  Array.from({ length: from - to + 1 }, (_, index) => titleOf(from - index));

const PAGE_ONE = newestFirst(45, 26);
const PAGE_TWO = newestFirst(25, 6);
const PAGE_THREE = newestFirst(5, 1);
const PENDING = newestFirst(45, 41);
const SEPTEMBER_WINDOW = [43, 42, 41, 40, 39, 37, 36].map(titleOf);

const journalPath = (n: number) => `${JOURNALS}/${manualJournalSeedId(n)}`;
const revisionsPath = (n: number) => `${journalPath(n)}/revisions`;

/** Opens a page at All branches, or at the branch the scenario names (`/Head Office/`). */
const enter = (
  page: Page,
  pathname: string,
  heading: string | RegExp,
  branch: RegExp | null = null,
) => enterAdmin(page, pathname, { heading, branch });

// A further page of the same run: the context is already selected, so only the URL changes.
const visit = async (page: Page, pathname: string, heading: string | RegExp) => {
  await page.goto(pathname);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
};

/** A button in the page's `main` (never a dialog's copy of the same label). */
const mainButton = (page: Page, name: string): Locator =>
  page.getByRole('main').getByRole('button', { name, exact: true });

/** A link in the page's `main`. */
const mainLink = (page: Page, name: string): Locator =>
  page.getByRole('main').getByRole('link', { name, exact: true });

// A reason dialog is an alertdialog; a confirm dialog is a dialog.
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

/** The confirm button of the open dialog. */
const confirm = (page: Page, name: string) =>
  dialog(page).getByRole('button', { name, exact: true });

const reasonBox = (page: Page) =>
  dialog(page).getByRole('textbox', { name: 'Reason', exact: true });

/** The titles in the list's table, in the order shown. */
const titlesIn = (page: Page, table: string) =>
  page
    .getByRole('main')
    .getByRole('table', { name: table, exact: true })
    .locator('tbody tr td:first-child a')
    .allTextContents();

const expectTitles = (page: Page, titles: readonly string[], table = LIST_TABLE) =>
  expect.poll(() => titlesIn(page, table)).toEqual([...titles]);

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

/**
 * Opens a page for a member whose only assignment is Head Office: choosing the organisation pins
 * the branch, so there is no branch step. No one-off visibility check, which skipped the choice
 * when it ran early.
 */
const enterAtHeadOffice = (page: Page, pathname: string, heading: string) =>
  enterAdmin(page, pathname, { heading, branch: null });

/** Fills a line's account from the picker's option list (`code · name`). */
const chooseAccount = (page: Page, line: number, option: RegExp) =>
  selectMuiOption(page, `Account ${String(line)}`, option);

/** The header step's required fields, then Continue to the Lines step. */
async function fillHeaderAndContinue(page: Page, title: string, reason: string) {
  const main = page.getByRole('main');
  await main.getByRole('textbox', { name: 'Title', exact: true }).fill(title);
  await main.getByRole('textbox', { name: 'Reason', exact: true }).fill(reason);
  await mainButton(page, 'Continue').click();
}

test.describe('manual journals: the list', () => {
  test('shows 20 journals newest first; Next, Next shows the last 5 and Next is disabled; Previous twice returns to the first page; cursor and trail survive a reload', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, JOURNALS, JOURNALS_HEADING);

    await expectTitles(page, PAGE_ONE);
    await expect(mainText(page, '1–20 of more than 20', { exact: true })).toBeVisible();

    await turnPage(page, nextPage(page));
    await expectTitles(page, PAGE_TWO);
    await turnPage(page, nextPage(page));
    await expectTitles(page, PAGE_THREE);
    await expect(mainText(page, '41–45 of 45', { exact: true })).toBeVisible();
    // The last page is short, so the backend returns no cursor and Next is disabled.
    await expect(nextPage(page)).toBeDisabled();

    await page.reload();
    await expectTitles(page, PAGE_THREE);
    const trail = new URL(page.url()).searchParams.get('trail');
    expect(JSON.parse(trail ?? 'null')).toEqual(['', manualJournalSeedId(26)]);

    await turnPage(page, previousPage(page));
    await expectTitles(page, PAGE_TWO);
    await turnPage(page, previousPage(page));
    await expectTitles(page, PAGE_ONE);
    await expect(nextPage(page)).toBeEnabled();

    const url = new URL(page.url());
    expect(url.searchParams.has('cursor')).toBe(false);
    expect(url.searchParams.has('trail')).toBe(false);
  });

  test('finds a journal by its title, and lists one branch', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver-with-reads');
    await enter(page, JOURNALS, JOURNALS_HEADING);

    const title = titleOf(45);
    const search = page.getByRole('main').getByRole('searchbox', { name: 'Search' });
    await search.fill(title.toUpperCase());
    await search.press('Enter');
    await expect(page).toHaveURL(/q=/);
    await expectTitles(page, [title]);

    await selectMuiOption(page, 'Branch', /^Westlands Branch$/);
    await expect(page).toHaveURL(/branch_id=/);
  });

  test('names a branch it does not know in the filter, and can clear it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver-with-reads');
    const unknown = '0badbeef-0000-4000-8000-000000000000';
    await enter(page, JOURNALS, JOURNALS_HEADING);
    await page.goto(`${JOURNALS}?branch_id=${unknown}`);

    const main = page.getByRole('main');
    await expect(main.getByRole('combobox', { name: 'Branch' })).toHaveText('Branch 0badbeef');
    await expect(main.getByText('No journals match these filters.')).toBeVisible();

    await selectMuiOption(page, 'Branch', /^Every branch$/);
    await expect(page).not.toHaveURL(/branch_id=/);
    await expect(main.getByRole('table', { name: LIST_TABLE })).toBeVisible();
  });

  test('filters to Pending approval (five rows) and clears back', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, JOURNALS, JOURNALS_HEADING);

    await selectMuiOption(page, 'Status', /^Pending approval$/);
    await expect(page).toHaveURL(/status=PENDING_APPROVAL/);
    await expectTitles(page, PENDING);
    await expect(mainText(page, 'Pending approval').first()).toBeVisible();

    await selectMuiOption(page, 'Status', /^All statuses$/);
    await expect(page).not.toHaveURL(/status=/);
    await expectTitles(page, PAGE_ONE);
  });

  test('a posting-date window from 1 to 7 September hides the undated drafts and says so', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, JOURNALS, JOURNALS_HEADING);

    const main = page.getByRole('main');
    await main.getByLabel('Posting date from', { exact: true }).fill('2026-09-01');
    await main.getByLabel('Posting date from', { exact: true }).press('Enter');
    await main.getByLabel('Posting date to', { exact: true }).fill('2026-09-07');
    await main.getByLabel('Posting date to', { exact: true }).press('Enter');

    await expect(page).toHaveURL(/from=2026-09-01/);
    await expect(page).toHaveURL(/to=2026-09-07/);
    await expectTitles(page, SEPTEMBER_WINDOW);
    await expect(mainText(page, NOTE_DATES)).toBeVisible();
    await expect(page.getByText('Undated reclassification')).toHaveCount(0);
    await expect(page.getByText('All roles submission')).toHaveCount(0);
  });

  test('a hand-edited cursor of abc shows the first page with the note', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, JOURNALS, JOURNALS_HEADING);

    await page.goto(`${JOURNALS}?cursor=abc`);
    await expect(mainText(page, NOTE_INVALID_CURSOR)).toBeVisible();
    await expectTitles(page, PAGE_ONE);
  });

  test('an inverted window is ignored with its note', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, JOURNALS, JOURNALS_HEADING);

    await page.goto(`${JOURNALS}?from=2026-09-07&to=2026-09-01`);
    await expect(mainText(page, NOTE_INVERTED)).toBeVisible();
    await expectTitles(page, PAGE_ONE);
  });
});

test.describe('manual journals: the record', () => {
  test('Accrue August rent shows its lines, Balanced, and two revisions on the Revisions tab, the first titled Accrue rent', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, journalPath(35), 'Accrue August rent');

    const lines = page.getByRole('main').getByRole('table', { name: 'Journal lines', exact: true });
    await expect(lines.getByText('5000-1.1 · Expenses account 1.1')).toBeVisible();
    await expect(mainText(page, 'Balanced', { exact: true })).toBeVisible();

    await page.getByRole('main').getByRole('tab', { name: 'Revisions', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${revisionsPath(35)}$`));
    await expect(mainText(page, 'Revision 1 ·')).toBeVisible();
    await expect(mainText(page, 'Revision 2 ·')).toBeVisible();

    await page
      .getByRole('main')
      .getByRole('button', { name: /^Revision 1 ·/ })
      .click();
    await expect(mainText(page, 'Accrue rent', { exact: true }).first()).toBeVisible();
  });

  test('USD deposit received shows the rate 129.5 and the functional amount KES 129,500.00', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, journalPath(36), 'USD deposit received');

    const lines = page.getByRole('main').getByRole('table', { name: 'Journal lines', exact: true });
    await expect(lines.getByRole('cell', { name: '129.5', exact: true })).toBeVisible();
    await expect(lines.getByRole('cell', { name: /129,500\.00/ }).first()).toBeVisible();
  });

  test('Year-end reclassification totals 98,765,432,109,876,543.21 exactly', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, journalPath(39), 'Year-end reclassification');

    const lines = page.getByRole('main').getByRole('table', { name: 'Journal lines', exact: true });
    await expect(lines.getByText('98,765,432,109,876,543.21').first()).toBeVisible();
    await expect(
      lines.getByRole('row', { name: /Total/ }).getByText('98,765,432,109,876,543.21'),
    ).toHaveCount(2);
  });

  test("USD fee awaiting rate offers no Submit, and says why with R16's sentence", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, journalPath(37), 'USD fee awaiting rate');

    await expect(page.getByRole('button', { name: 'Submit for approval' })).toHaveCount(0);
    await expect(
      page.getByRole('main').getByRole('paragraph').filter({ hasText: RATE_REQUIRED }),
    ).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('list', { name: 'What stands in the way' }),
    ).toContainText('Every foreign-currency line needs its exchange rate');
  });
});

test.describe('manual journals: the wizard', () => {
  test('creates a balanced two-line KES journal and lands on its Draft record, branch All branches', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, NEW_JOURNAL, NEW_JOURNAL_HEADING);

    const main = page.getByRole('main');
    await fillHeaderAndContinue(page, 'Petty cash top-up', 'Top up the petty cash float');

    await chooseAccount(page, 1, /^1000-1\.2 · /);
    await main.getByRole('textbox', { name: 'Amount 1', exact: true }).fill('250.00');
    await chooseAccount(page, 2, /^4000-1\.2 · /);
    await main.getByRole('textbox', { name: 'Amount 2', exact: true }).fill('250.00');
    await mainButton(page, 'Continue').click();

    await mainButton(page, 'Save draft').click();

    await expect(page.getByRole('heading', { level: 1, name: 'Petty cash top-up' })).toBeVisible();
    await expect(page).toHaveURL(/\/accounting\/manual-journals\/e8000000-0000-4000-8001-/);
    await expect(statusChip(page, 'Draft')).toBeVisible();
    await expect(mainText(page, 'Posting date not set · All branches')).toBeVisible();
  });

  test('is refused Continue on an unbalanced pair with the difference', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, NEW_JOURNAL, NEW_JOURNAL_HEADING);

    const main = page.getByRole('main');
    await fillHeaderAndContinue(page, 'Unbalanced pair', 'Check the balance refusal');

    await chooseAccount(page, 1, /^1000-1\.2 · /);
    await main.getByRole('textbox', { name: 'Amount 1', exact: true }).fill('1000.00');
    await chooseAccount(page, 2, /^4000-1\.2 · /);
    await main.getByRole('textbox', { name: 'Amount 2', exact: true }).fill('250.00');
    await mainButton(page, 'Continue').click();

    await expect(mainText(page, 'Debits and credits differ by 750.00.')).toBeVisible();
    await expect(main.getByRole('textbox', { name: 'Amount 2', exact: true })).toHaveValue(
      '250.00',
    );
  });

  test("a USD line's rate fills its functional amount", async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, NEW_JOURNAL, NEW_JOURNAL_HEADING);

    const main = page.getByRole('main');
    await fillHeaderAndContinue(page, 'USD transfer', 'Convert the USD line');

    await chooseAccount(page, 1, /^1000-3\.2 · /);
    await expect(main.getByRole('textbox', { name: 'Currency 1', exact: true })).toHaveValue('USD');
    await main.getByRole('textbox', { name: 'Amount 1', exact: true }).fill('10.00');
    await main.getByRole('textbox', { name: 'Exchange rate 1', exact: true }).fill('129.5');

    await expect(
      main.getByRole('textbox', { name: 'Functional amount 1', exact: true }),
    ).toHaveValue('1295.00');
  });

  test('saves a line that settles at the carrying value, and an edit keeps it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, NEW_JOURNAL, NEW_JOURNAL_HEADING);

    const main = page.getByRole('main');
    await fillHeaderAndContinue(page, 'Collect USD', 'Collect the USD balance');
    await chooseAccount(page, 1, /^1000-1\.2 · /);
    await main.getByRole('textbox', { name: 'Amount 1', exact: true }).fill('1320.00');
    await chooseAccount(page, 2, /^1000-3\.2 · /);
    await main.getByRole('textbox', { name: 'Amount 2', exact: true }).fill('10.00');
    await main.getByRole('textbox', { name: 'Exchange rate 2', exact: true }).fill('132');
    await main.getByRole('checkbox', { name: 'Settles at the carrying value, line 2' }).check();
    await mainButton(page, 'Continue').click();
    await expect(mainText(page, 'Settles at the carrying value')).toBeVisible();
    await mainButton(page, 'Save draft').click();

    await expect(page.getByRole('heading', { level: 1, name: 'Collect USD' })).toBeVisible();
    const lines = main.getByRole('table', { name: 'Journal lines', exact: true });
    await expect(lines.getByText('Settles at the carrying value')).toBeVisible();
    // The balance is carried at 130, so 10 USD at 132 realises 20.
    const posts = main.getByRole('table', { name: 'Lines as they will post' });
    await expect(
      posts.getByRole('row', { name: /Added on posting: the realised gain/ }),
    ).toContainText('KES 20.00');
    await expect(posts).toContainText('Worth KES 1,320.00 at the rate given');
    await expectNoSeriousOrCriticalViolations(page);

    await mainLink(page, 'Edit').click();
    await main
      .getByRole('textbox', { name: 'Title', exact: true })
      .fill('Collect USD from the bank');
    await mainButton(page, 'Continue').click();
    await expect(
      main.getByRole('checkbox', { name: 'Settles at the carrying value, line 2' }),
    ).toBeChecked();
    await mainButton(page, 'Continue').click();
    await mainButton(page, 'Save draft').click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Collect USD from the bank' }),
    ).toBeVisible();
    await expect(lines.getByText('Settles at the carrying value')).toBeVisible();
  });

  test('edits its own draft All roles draft: changes the title, adds a third and fourth line, saves, and the Revisions tab shows revision 1', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, journalPath(40), 'All roles draft');

    await mainLink(page, 'Edit').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Edit journal' })).toBeVisible();

    const main = page.getByRole('main');
    await main
      .getByRole('textbox', { name: 'Title', exact: true })
      .fill('All roles draft, revised');
    await mainButton(page, 'Continue').click();

    await mainButton(page, 'Add line').click();
    await chooseAccount(page, 3, /^5000-1\.1 · /);
    await main.getByRole('textbox', { name: 'Amount 3', exact: true }).fill('100.00');
    await mainButton(page, 'Add line').click();
    await chooseAccount(page, 4, /^2000-3\.1 · /);
    await main.getByRole('textbox', { name: 'Amount 4', exact: true }).fill('100.00');
    await mainButton(page, 'Continue').click();
    await mainButton(page, 'Save draft').click();

    await expect(
      page.getByRole('heading', { level: 1, name: 'All roles draft, revised' }),
    ).toBeVisible();
    await page.getByRole('main').getByRole('tab', { name: 'Revisions', exact: true }).click();
    await expect(mainText(page, 'Revision 1 ·')).toBeVisible();
  });

  test("the accountant's draft Accrue August rent offers no Edit, and its edit page says who may", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, journalPath(35), 'Accrue August rent');

    await expect(mainText(page, 'Prepared by')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Edit', exact: true })).toHaveCount(0);

    await visit(page, `${journalPath(35)}/edit`, 'Edit journal');
    await expect(mainText(page, NOT_THE_MAKER)).toBeVisible();
  });

  test('submits its own draft, then is not offered its approval, and is told why', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, journalPath(40), 'All roles draft');

    await mainButton(page, 'Submit for approval').click();
    await confirm(page, 'Submit for approval').click();
    await expect(statusChip(page, 'Pending approval')).toBeVisible();

    await expect(mainText(page, SELF_APPROVAL)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
  });
});

test.describe('manual journals: approval', () => {
  // Reached through links, so the browser holds a prefetched copy of the record's header.
  test('a journal opened from the list and submitted shows its new status and actions, then and on return', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, JOURNALS, JOURNALS_HEADING);
    const heading = page.getByRole('heading', { level: 1, name: 'All roles draft' });
    const expectWaiting = async () => {
      await expect(statusChip(page, 'Pending approval')).toBeVisible();
      await expect(mainButton(page, 'Reject')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Submit for approval' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Edit', exact: true })).toHaveCount(0);
    };

    await mainLink(page, 'All roles draft').click();
    await expect(heading).toBeVisible();
    await mainButton(page, 'Submit for approval').click();
    await confirm(page, 'Submit for approval').click();
    await expectWaiting();

    await mainLink(page, 'Back to manual journals').click();
    await expect(page.getByRole('heading', { level: 1, name: JOURNALS_HEADING })).toBeVisible();
    await mainLink(page, 'All roles draft').click();
    await expect(heading).toBeVisible();
    await expectWaiting();
  });

  test('approves Office supplies and it is Posted with a posted journal id', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, journalPath(41), 'Office supplies');

    await mainButton(page, 'Approve').click();
    await confirm(page, 'Approve').click();

    await expect(statusChip(page, 'Posted')).toBeVisible();
    await expect(mainText(page, 'Posted journal', { exact: true })).toBeVisible();
  });

  test('Head Office petty cash offers no Approve and says to select Head Office', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver-with-reads');
    await enter(page, journalPath(42), 'Head Office petty cash');

    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
    await expect(mainButton(page, 'Reject')).toBeEnabled();
    await expect(mainText(page, HEAD_OFFICE_SELECT)).toBeVisible();
  });

  test('August accrual correction offers no Approve without the prior-period permission', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver-with-reads');
    await enter(page, journalPath(44), 'August accrual correction');

    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
    await expect(mainButton(page, 'Reject')).toBeEnabled();
  });

  test('rejects Office supplies after the reason is required; it returns to Draft with the reason shown', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, journalPath(41), 'Office supplies');

    await mainButton(page, 'Reject').click();
    // The reason is a native required field: the browser holds the submit back.
    await confirm(page, 'Reject').click();
    await expect(reasonBox(page)).toHaveJSProperty('validity.valueMissing', true);
    await expect(dialog(page)).toBeVisible();

    await reasonBox(page).fill('Attach the supplier invoice');
    await confirm(page, 'Reject').click();
    await expect(statusChip(page, 'Draft')).toBeVisible();
    await expect(
      mainText(page, 'Returned with this reason: Attach the supplier invoice'),
    ).toBeVisible();
  });

  test('cancels the stranded Undated reclassification with a reason', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, journalPath(38), 'Undated reclassification');

    await mainButton(page, 'Cancel stranded draft').click();
    await reasonBox(page).fill('Maker left the organisation');
    await confirm(page, 'Cancel stranded draft').click();
    await expect(statusChip(page, 'Cancelled')).toBeVisible();
  });

  test('approves Head Office petty cash from Head Office', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-at-head-office-as-approver');
    await enterAtHeadOffice(page, journalPath(42), 'Head Office petty cash');

    await mainButton(page, 'Approve').click();
    await confirm(page, 'Approve').click();
    await expect(statusChip(page, 'Posted')).toBeVisible();
  });

  test('All roles submission is not offered to its maker for approval', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, journalPath(45), 'All roles submission');

    await expect(mainText(page, SELF_APPROVAL)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
  });
});

test.describe('manual journals: access', () => {
  test('a branch-only journal viewer enters the workspace, has no Manual journals nav item, and sees the forbidden sentence at the list URL', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-branch-journal-viewer');
    await enterAtHeadOffice(page, '/accounting', 'Accounting');

    await expect(accountingNav(page).getByRole('link', { name: 'Overview' })).toBeVisible();
    await expect(accountingNav(page).getByRole('link', { name: 'Manual journals' })).toHaveCount(0);

    await page.goto(JOURNALS);
    await expect(mainText(page, FORBIDDEN_TITLE)).toBeVisible();
    await expect(mainText(page, NOTE_BRANCH_ONLY)).toBeVisible();
  });

  test('a controller has no Manual journals nav item and sees the forbidden state at the list URL', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller');
    await enter(page, '/accounting', 'Accounting');

    await expect(accountingNav(page).getByRole('link', { name: 'Manual journals' })).toHaveCount(0);

    await page.goto(JOURNALS);
    await expect(mainText(page, FORBIDDEN_TITLE)).toBeVisible();
  });

  test('a member with no accounting access sees the forbidden state on the list and the record', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-no-accounting');
    await page.goto(JOURNALS);
    await selectMuiOption(page, 'Organisation', /Greenfield/);
    await expect(mainText(page, NOTE_NO_ACCOUNTING)).toBeVisible();

    await page.goto(journalPath(35));
    await expect(mainText(page, NOTE_NO_ACCOUNTING)).toBeVisible();
  });

  test('an accountant sees New journal and no Approve, Reject or Cancel stranded on a pending journal', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, JOURNALS, JOURNALS_HEADING);
    await expect(mainLink(page, 'New journal')).toBeVisible();

    await visit(page, journalPath(41), 'Office supplies');
    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Reject', exact: true })).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Cancel stranded draft', exact: true }),
    ).toHaveCount(0);
  });
});

test.describe('accounting approvals', () => {
  test('an approver finds every kind in one list, filters it and opens the record', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver-with-reads');
    await enter(page, APPROVALS, APPROVALS_HEADING);

    await expect(accountingNav(page).getByRole('link', { name: 'Approvals' })).toBeVisible();
    const waiting = page.getByRole('main').getByRole('table', { name: APPROVALS_TABLE });
    await expect(waiting.getByRole('cell', { name: 'Account', exact: true }).first()).toBeVisible();

    await selectMuiOption(page, 'Kind', /^Manual journal$/);
    await expect(page).toHaveURL(/type=MANUAL_JOURNAL/);
    await expect(waiting.getByRole('link')).toHaveCount(PENDING.length);
    await expect(mainText(page, 'Select Head Office to approve.')).toBeVisible();
    await expect(mainText(page, 'Select Westlands Branch to approve.')).toBeVisible();
    await waiting.getByRole('link', { name: 'Office supplies' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Office supplies' })).toBeVisible();
  });

  test('someone else opens a close request at its period', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-close-approval-as-all-roles');
    await enter(page, APPROVALS, APPROVALS_HEADING);
    await selectMuiOption(page, 'Kind', /^Period close$/);
    await expect(page).toHaveURL(/type=FISCAL_PERIOD_CLOSE/);

    const waiting = page.getByRole('main').getByRole('table', { name: APPROVALS_TABLE });
    await expect(waiting.getByRole('link')).toHaveCount(1);
    await waiting.getByRole('link', { name: /August/ }).click();
    await expect(page).toHaveURL(/\/accounting\/fiscal\/periods\//);
    await expect(mainButton(page, 'Approve and close')).toBeVisible();
  });

  test('an accountant has no Approvals nav item', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, '/accounting', 'Accounting');

    await expect(accountingNav(page).getByRole('link', { name: 'Manual journals' })).toBeVisible();
    await expect(accountingNav(page).getByRole('link', { name: 'Approvals' })).toHaveCount(0);
  });
});

test.describe('manual journals: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    const label = `${a11yCase.colorScheme}, ${a11yCase.label}`;

    test(`the list has no serious accessibility violations (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-all-roles');
      await applyA11yCase(page, a11yCase);
      await enter(page, JOURNALS, JOURNALS_HEADING);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the Accrue August rent record has no serious accessibility violations (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-all-roles');
      await applyA11yCase(page, a11yCase);
      await enter(page, journalPath(35), 'Accrue August rent');
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the Revisions tab with one revision open has no serious accessibility violations (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-all-roles');
      await applyA11yCase(page, a11yCase);
      await enter(page, journalPath(35), 'Accrue August rent');
      await visit(page, revisionsPath(35), 'Accrue August rent');
      await page
        .getByRole('main')
        .getByRole('button', { name: /^Revision 1 ·/ })
        .click();
      await expect(mainText(page, 'Accrue rent', { exact: true }).first()).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the wizard's Lines step with a USD line has no serious accessibility violations (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-all-roles');
      await applyA11yCase(page, a11yCase);
      await enter(page, NEW_JOURNAL, NEW_JOURNAL_HEADING);
      await fillHeaderAndContinue(page, 'USD transfer', 'Convert the USD line');
      await chooseAccount(page, 1, /^1000-3\.2 · /);
      await expect(
        page.getByRole('main').getByRole('textbox', { name: 'Exchange rate 1', exact: true }),
      ).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the approvals page has no serious accessibility violations (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-approver');
      await applyA11yCase(page, a11yCase);
      await enter(page, APPROVALS, APPROVALS_HEADING);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});

test.describe('manual journals: approval above the authority limit', () => {
  test("refuses an approval above the approver's limit, naming it with no amount, and posts nothing", async ({
    context,
    page,
  }, testInfo) => {
    // The approver's own limit is KES 10,000; Office supplies is KES 12,000 (ADR 0060 W5, #508).
    await authenticate(context, testInfo, 'accounting-as-approver-over-approval-limit');
    await enter(page, journalPath(41), 'Office supplies');

    await mainButton(page, 'Approve').click();
    await confirm(page, 'Approve').click();

    await expect(
      page
        .getByRole('dialog')
        .or(page.getByRole('alertdialog'))
        .getByText('This amount is above your authority limit.'),
    ).toBeVisible();
    await expect(mainText(page, 'Posted journal', { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole('dialog').or(page.getByRole('alertdialog')).getByText('12,000.00'),
    ).toHaveCount(0);
  });
});
