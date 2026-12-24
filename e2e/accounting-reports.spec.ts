import { expect, test, type Locator, type Page } from '@playwright/test';
import { journalEntrySeedId } from './fake-api/ledger.mts';
import { glAccountSeedId } from './fake-api/routes/gl-accounts.mts';
import { fiscalPeriodSeedId } from './fake-api/routes/fiscal-calendar.mts';
import { sealLedgerCursor } from './fake-api/report-cursor.mts';
import { ACCOUNTING_SCENARIO_IDS, IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  headerMenuItem,
  mainText,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

// Reports, the read side (slice 6), in the browser against the e2e fake API. Each test mints its own
// run (`authenticate`), so a test that posts or pages is invisible to the others. The fake derives
// every report from the run's ledger (fake-api/ledger.mts), so the reports reconcile with the posted
// journals: for 01-01-2026 to 07-09-2026 the trial balance, the balance sheet and the ledger of
// `1000-1.2` agree with each other. Accounts are named by their position in code order
// (`glAccountSeedId`): 1000 is 1, 1000-1 is 2, 1000-1.2 is 4, 1000-3.2 (USD) is 10, 4000-1.2 is 34.

const REPORTS = '/accounting/reports';
const HUB = REPORTS;
const HUB_HEADING = 'Reports';
const TRIAL = `${REPORTS}/trial-balance`;
const TRIAL_HEADING = 'Trial balance';
const ROLLUP = `${REPORTS}/rollup`;
const ROLLUP_HEADING = 'Account roll-up';
const BALANCE_SHEET = `${REPORTS}/balance-sheet`;
const BALANCE_SHEET_HEADING = 'Balance sheet';
const INCOME = `${REPORTS}/income-statement`;
const INCOME_HEADING = 'Income statement';
const CASH_FLOW = `${REPORTS}/cash-flow`;
const CASH_FLOW_HEADING = 'Cash flow statement';
const EQUITY = `${REPORTS}/changes-in-equity`;
const EQUITY_HEADING = 'Changes in equity';
const CHART = '/accounting/accounts';
const FISCAL = '/accounting/fiscal';

/** The window every test uses unless it is about the default (the year to date). */
const WINDOW = 'from=2026-01-01&to=2026-09-07';
const TRIAL_URL = `${TRIAL}?${WINDOW}`;
const ROLLUP_URL = `${ROLLUP}?${WINDOW}`;

const ACCOUNT = {
  assets: glAccountSeedId(1),
  leaf: glAccountSeedId(4),
  assetsGroupOne: glAccountSeedId(2),
  usd: glAccountSeedId(10),
  income: glAccountSeedId(34),
} as const;

const ledgerPath = (accountId: string) => `${REPORTS}/ledger/${accountId}`;
const recordPath = (accountId: string) => `${CHART}/${accountId}`;
const entryPath = (n: number) => `/accounting/journals/${journalEntrySeedId(n)}`;

const FUNCTIONAL_TOTAL = 'KES 98,765,432,110,379,258.21';
const LEAF_CLOSING = '98,765,432,110,249,758.21';
const BRANCH_TOTAL = 'KES 316,645.00';

const NOTE_INVERTED = 'The end date is before the start date. Change the dates to see the report.';
const NOTE_TOO_WIDE = 'A report covers at most 366 days. Narrow the dates.';
const NOTE_SCOPED = "Figures for Head Office only. Institution-level postings aren't included.";
const NOTE_INVALID_CURSOR =
  'That ledger page has expired or belongs to another session (page links last 30 minutes), so the first page is shown.';
const NOTE_STALE_CURSOR =
  'New postings landed in this window while you were paging, so the ledger starts again from the first page.';
const FORBIDDEN_TITLE = "You don't have permission";
const FORBIDDEN_REPORTS = 'Reports need the report view permission.';

/** Escapes a string for use inside a RegExp. */
const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The page's `main` landmark (a hidden copy of the page never matches). */
const main = (page: Page): Locator => page.getByRole('main');

/** A link in the page's `main`. */
const mainLink = (page: Page, name: string): Locator =>
  main(page).getByRole('link', { name, exact: true });

/** The trial balance's table (a region named by its own table). */
const trialTable = (page: Page): Locator =>
  main(page).getByRole('region', { name: 'Trial balance table' }).getByRole('table');

const rollupTable = (page: Page): Locator =>
  main(page).getByRole('region', { name: 'Account roll-up table' }).getByRole('table');

const ledgerTable = (page: Page): Locator =>
  main(page).getByRole('region', { name: 'Ledger table' }).getByRole('table');

/**
 * The row of an account by its code, in a report table. The code must end where the row's first
 * cell's text ends: `1000-1` is not `1000-1.2`, and `1000` is not `1000-1`.
 */
const rowOf = (table: Locator, code: string): Locator =>
  table.getByRole('row').filter({ hasText: new RegExp(`^\\s*${escapeRegExp(code)}(?![0-9.-])`) });

/** The cells of a row after its row header (the account), in column order. */
const cellsOf = (row: Locator): Locator => row.getByRole('cell');

/** The totals row of the trial balance: its first cell is "Totals". */
const totalsRow = (page: Page): Locator =>
  trialTable(page)
    .getByRole('row')
    .filter({ hasText: /^\s*Totals/ });

/** The ledger's body rows: the opening row, one per movement, then the closing row. */
const ledgerBodyRows = (page: Page): Locator => ledgerTable(page).locator('tbody tr');

/** The pagination bar of the ledger. */
const pager = (page: Page): Locator => main(page).getByRole('navigation', { name: 'Pagination' });
const firstPage = (page: Page) => pager(page).getByRole('button', { name: 'First page' });
/** A press while a page still loads is ignored, so each turn waits for its page. */
const turnPage = async (page: Page, button: Locator) => {
  await button.click();
  await expect(pager(page)).toHaveAttribute('aria-busy', 'false');
};
const nextPage = (page: Page) => pager(page).getByRole('button', { name: 'Next page' });

/** The Accounting navigation, in the shell. */
const accountingNav = (page: Page): Locator =>
  page.getByRole('navigation', { name: 'Accounting', exact: true });

/** Opens a page at All branches. */
const enter = (page: Page, pathname: string, heading: string) =>
  enterAdmin(page, pathname, { heading, branch: null });

/** A further page of the same run: the context is already selected, so only the URL changes. */
async function visit(page: Page, url: string, heading: string) {
  await page.goto(url);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
}

/**
 * The first page of a run: selects All branches in the organisation, then opens the URL (its query
 * included). Every test that opens a report with a query string as its first page uses this.
 */
async function open(page: Page, url: string, heading: string) {
  const pathname = url.split('?')[0] ?? url;
  await enter(page, pathname, heading);
  if (url !== pathname) await visit(page, url, heading);
}

/**
 * Opens a page for a member whose only assignment is Head Office. The app either resolves that
 * context on the first request or first offers the context page, so both are accepted.
 */
async function enterAtHeadOffice(page: Page, pathname: string, heading: string) {
  await page.goto(pathname);
  const title = page.getByRole('heading', { level: 1, name: heading });
  const organisation = page.getByRole('combobox', { name: 'Organisation', exact: true });
  const branch = page.getByRole('combobox', { name: 'Branch', exact: true });
  // Each step waits for what comes next (the page heading, or the next context picker) instead of
  // sampling isVisible(), which does not wait and so can read the page before it has settled.
  const selecting = () => new URL(page.url()).pathname === '/select-context';
  // The page's own Branch filter is also a combobox named Branch, so the context picker is told
  // apart by the URL, not by the control.
  await expect(title.or(organisation).first()).toBeVisible();
  if (selecting()) {
    await selectMuiOption(page, 'Organisation', /Greenfield/);
    await expect(title.or(branch).first()).toBeVisible();
    if (selecting()) await selectMuiOption(page, 'Branch', /Head Office/);
  }
  await expect(page).toHaveURL((url) => url.pathname === pathname);
  await expect(title).toBeVisible();
}

test.describe('reports: hub and access', () => {
  test('controller: Reports is in the nav; the hub shows four report links and no chart link', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller');
    await enter(page, '/accounting', 'Accounting');

    await expect(
      accountingNav(page).getByRole('link', { name: 'Reports', exact: true }),
    ).toBeVisible();

    await visit(page, HUB, HUB_HEADING);
    for (const name of [
      'Open trial balance',
      'Open balance sheet',
      'Open income statement',
      'Open cash flow statement',
      'Open changes in equity',
      'Open account roll-up',
    ]) {
      await expect(mainLink(page, name)).toBeVisible();
    }
    await expect(page.getByRole('link', { name: 'Chart of accounts', exact: true })).toHaveCount(0);
  });

  test('accountant: no Reports nav item and the forbidden state at the trial balance URL', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, '/accounting', 'Accounting');

    await expect(
      accountingNav(page).getByRole('link', { name: 'Reports', exact: true }),
    ).toHaveCount(0);

    await visit(page, TRIAL, TRIAL_HEADING);
    await expect(mainText(page, FORBIDDEN_TITLE)).toBeVisible();
    await expect(mainText(page, FORBIDDEN_REPORTS)).toBeVisible();
  });

  test('a branch-scoped report viewer lands on the trial balance at Head Office with the scoped note and no All branches option', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-branch-report-viewer');
    await enterAtHeadOffice(page, TRIAL, TRIAL_HEADING);

    await expect(page).toHaveURL(/branch_id=/);
    await expect(mainText(page, NOTE_SCOPED)).toBeVisible();

    await main(page).getByRole('combobox', { name: 'Branch', exact: true }).click();
    await expect(page.getByRole('option', { name: 'All branches' })).toHaveCount(0);
    await expect(page.getByRole('option', { name: /Head Office/ })).toBeVisible();
    await page.keyboard.press('Escape');

    await expect(
      totalsRow(page).getByRole('cell', { name: BRANCH_TOTAL, exact: true }),
    ).toHaveCount(2);
  });
});

test.describe('reports: trial balance', () => {
  test('a bare URL lands on the year-to-date window; four accounts; totals twice and Balanced', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller-with-reads');
    await enter(page, TRIAL, TRIAL_HEADING);

    // The window runs from 1 January to the business date (7 September 2026 in the fake). A reader
    // without business_date.view would get today instead, which moves with the calendar, so this
    // test uses the reads scenario to stay independent of the date it runs on.
    await expect(page).toHaveURL(/from=2026-01-01&to=2026-09-07/);
    await expect(mainText(page, '4 accounts on this report', { exact: true })).toBeVisible();
    await expect(trialTable(page).locator('tbody tr')).toHaveCount(4);

    const totals = totalsRow(page);
    await expect(totals.getByRole('cell', { name: FUNCTIONAL_TOTAL, exact: true })).toHaveCount(2);
    await expect(totals.getByText('Balanced', { exact: true })).toBeVisible();
  });

  test('4000-1.2 closes KES 134,215.00 in the credit column; 1000-3.2 shows its account-currency line in USD', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller');
    await enter(page, TRIAL, TRIAL_HEADING);
    await visit(page, TRIAL_URL, TRIAL_HEADING);

    const income = rowOf(trialTable(page), '4000-1.2');
    // Columns after the account: class, opening, debit, credit, closing debit, closing credit.
    await expect(cellsOf(income).nth(5)).toHaveText('KES 134,215.00');
    await expect(cellsOf(income).nth(4)).toHaveText('');

    const usd = rowOf(trialTable(page), '1000-3.2');
    await expect(
      usd.getByText(/^In USD: opening USD\s0\.00, closing USD\s1,000\.00 Dr$/),
    ).toBeVisible();
  });

  test('an inverted window and a 367-day window say why and show no table', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller');
    await enter(page, TRIAL, TRIAL_HEADING);

    await visit(page, `${TRIAL}?from=2026-09-07&to=2026-01-01`, TRIAL_HEADING);
    await expect(mainText(page, NOTE_INVERTED)).toBeVisible();
    await expect(main(page).getByRole('region', { name: 'Trial balance table' })).toHaveCount(0);

    await visit(page, `${TRIAL}?from=2025-01-01&to=2026-01-02`, TRIAL_HEADING);
    await expect(mainText(page, NOTE_TOO_WIDE)).toBeVisible();
    await expect(main(page).getByRole('region', { name: 'Trial balance table' })).toHaveCount(0);
  });

  test('filtering Head Office shows the institution-level note and KES 316,645.00, then All branches restores the total', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller-with-reads');
    await enter(page, TRIAL, TRIAL_HEADING);
    await visit(page, TRIAL_URL, TRIAL_HEADING);
    await expect(
      totalsRow(page).getByRole('cell', { name: FUNCTIONAL_TOTAL, exact: true }),
    ).toHaveCount(2);

    await selectMuiOption(page, 'Branch', /Head Office/);
    await expect(page).toHaveURL(/branch_id=/);
    await expect(mainText(page, NOTE_SCOPED)).toBeVisible();
    await expect(
      totalsRow(page).getByRole('cell', { name: BRANCH_TOTAL, exact: true }),
    ).toHaveCount(2);

    await selectMuiOption(page, 'Branch', /All branches/);
    await expect(page).not.toHaveURL(/branch_id=/);
    await expect(page.getByText(NOTE_SCOPED)).toHaveCount(0);
    await expect(
      totalsRow(page).getByRole('cell', { name: FUNCTIONAL_TOTAL, exact: true }),
    ).toHaveCount(2);
  });

  test('from the August 2026 period record, Trial balance opens period mode with the chip; Use dates instead switches to 2026-08-01..2026-08-31', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, `${FISCAL}/periods/${fiscalPeriodSeedId(2026, 8)}`, 'August 2026');

    await headerMenuItem(page, 'August 2026', 'Trial balance');
    await expect(page).toHaveURL(/fiscal_period_id=/);
    await expect(page.getByRole('heading', { level: 1, name: TRIAL_HEADING })).toBeVisible();
    await expect(mainText(page, 'Fiscal period: August 2026')).toBeVisible();

    await mainLink(page, 'Use dates instead').click();
    await expect(page).toHaveURL(/from=2026-08-01/);
    await expect(page).toHaveURL(/to=2026-08-31/);
    await expect(page).not.toHaveURL(/fiscal_period_id=/);
  });
});

test.describe('reports: ledger', () => {
  test('from the trial balance, 1000-1.2 opens its ledger: 20 movements, Next twice shows 4 and the closing balance; First page returns', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller');
    await enter(page, TRIAL, TRIAL_HEADING);
    await visit(page, TRIAL_URL, TRIAL_HEADING);

    await mainLink(page, '1000-1.2').click();
    await expect(page).toHaveURL(new RegExp(`/accounting/reports/ledger/${ACCOUNT.leaf}`));
    await expect(page.getByRole('heading', { level: 1, name: 'Ledger of 1000-1.2' })).toBeVisible();

    // The opening row, 20 movements, then the closing row.
    await expect(ledgerBodyRows(page)).toHaveCount(22);
    const opening = ledgerBodyRows(page).first();
    await expect(opening.getByRole('rowheader', { name: 'Opening balance' })).toBeVisible();
    await expect(cellsOf(opening).last()).toHaveText('KES 0.00');

    const first = ledgerBodyRows(page).nth(1);
    await expect(cellsOf(first).nth(0)).toHaveText('1008');
    await expect(cellsOf(first).last()).toHaveText('KES 108.00 Dr');
    await expect(mainText(page, '1–20 of more than 20', { exact: true })).toBeVisible();

    await turnPage(page, nextPage(page));
    await expect(mainText(page, 'Showing 20', { exact: true })).toBeVisible();
    await expect(
      ledgerBodyRows(page).first().getByRole('rowheader', { name: 'Brought forward' }),
    ).toBeVisible();
    await turnPage(page, nextPage(page));

    await expect(mainText(page, 'Showing 4', { exact: true })).toBeVisible();
    await expect(nextPage(page)).toBeDisabled();
    const closing = ledgerBodyRows(page).last();
    await expect(closing.getByRole('rowheader', { name: 'Closing balance' })).toBeVisible();
    await expect(cellsOf(closing).last()).toHaveText(`KES ${LEAF_CLOSING} Dr`);

    await turnPage(page, firstPage(page));
    await expect(page).not.toHaveURL(/cursor=/);
    await expect(cellsOf(ledgerBodyRows(page).nth(1)).nth(0)).toHaveText('1008');
  });

  test("page 2's URL survives a reload", async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller');
    await open(page, `${ledgerPath(ACCOUNT.leaf)}?${WINDOW}`, 'Ledger of 1000-1.2');

    await turnPage(page, nextPage(page));
    await expect(page).toHaveURL(/cursor=/);
    const pageTwo = page.url();

    await page.reload();
    await expect(page).toHaveURL(pageTwo);
    await expect(
      ledgerBodyRows(page).first().getByRole('rowheader', { name: 'Brought forward' }),
    ).toBeVisible();
    await expect(mainText(page, 'Showing 20', { exact: true })).toBeVisible();
  });

  test('entry numbers are text, not links, without journal.view', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller');
    await open(page, `${ledgerPath(ACCOUNT.leaf)}?${WINDOW}`, 'Ledger of 1000-1.2');

    const first = ledgerBodyRows(page).nth(1);
    await expect(cellsOf(first).nth(0)).toHaveText('1008');
    await expect(first.getByRole('link')).toHaveCount(0);
  });

  test('a hand-edited cursor v1.abc.def shows page one with the expired note and Next works', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller');
    await open(
      page,
      `${ledgerPath(ACCOUNT.leaf)}?${WINDOW}&cursor=v1.abc.def`,
      'Ledger of 1000-1.2',
    );

    await expect(mainText(page, NOTE_INVALID_CURSOR)).toBeVisible();
    await expect(cellsOf(ledgerBodyRows(page).nth(1)).nth(0)).toHaveText('1008');

    await turnPage(page, nextPage(page));
    await expect(
      ledgerBodyRows(page).first().getByRole('rowheader', { name: 'Brought forward' }),
    ).toBeVisible();
    await expect(mainText(page, 'Showing 20', { exact: true })).toBeVisible();
  });

  test('a cursor sealed before the run posted its entries shows page one with the stale note', async ({
    context,
    page,
  }, testInfo) => {
    // The fake seals and checks a cursor with its own secret (report-cursor.mts), as the API
    // suite does. This one is sealed for the controller's own scope with a snapshot of zero entries
    // and a position past every row, so the ledger treats the run's entries as postings made since.
    await authenticate(context, testInfo, 'accounting-as-controller');
    const cursor = sealLedgerCursor({
      organisationId: IDS.greenfield,
      actorId: ACCOUNTING_SCENARIO_IDS.members.controller.user,
      accountId: ACCOUNT.leaf,
      branchId: null,
      from: '2026-01-01',
      to: '2026-09-07',
      afterDate: '2026-09-07',
      afterLineId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
      balance: '0',
      ownBalance: '0',
      recordedThrough: 0,
    });

    await open(
      page,
      `${ledgerPath(ACCOUNT.leaf)}?${WINDOW}&cursor=${cursor}`,
      'Ledger of 1000-1.2',
    );
    await expect(mainText(page, NOTE_STALE_CURSOR)).toBeVisible();
    await expect(cellsOf(ledgerBodyRows(page).nth(1)).nth(0)).toHaveText('1008');
  });

  test('a USD account shows its functional and account-currency columns', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await open(page, `${ledgerPath(ACCOUNT.usd)}?${WINDOW}`, 'Ledger of 1000-3.2');

    for (const header of ['KES balance', 'USD balance']) {
      await expect(
        ledgerTable(page).getByRole('columnheader', { name: header, exact: true }),
      ).toBeVisible();
    }
  });

  test('entry 1008 links to its posted journal; the ledger closing equals the trial balance closing for 1000-1.2', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await open(page, TRIAL_URL, TRIAL_HEADING);
    const trialClosing = await cellsOf(rowOf(trialTable(page), '1000-1.2'))
      .nth(4)
      .textContent();
    expect(trialClosing).toContain(LEAF_CLOSING);

    await visit(page, `${ledgerPath(ACCOUNT.leaf)}?${WINDOW}`, 'Ledger of 1000-1.2');
    await turnPage(page, nextPage(page));
    await turnPage(page, nextPage(page));
    await expect(mainText(page, 'Showing 4', { exact: true })).toBeVisible();
    await expect(cellsOf(ledgerBodyRows(page).last()).last()).toContainText(LEAF_CLOSING);

    await turnPage(page, firstPage(page));
    await mainLink(page, '1008').click();
    await expect(page).toHaveURL(new RegExp(`${entryPath(8)}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Journal 1008' })).toBeVisible();
  });
});

test.describe('reports: statements and roll-up', () => {
  test('the balance sheet as of 7 Sept 2026 totals KES 98,765,432,110,379,258.21 on both sides, with current earnings and no equity balances', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller-with-reads');
    await open(page, `${BALANCE_SHEET}?as_of=2026-09-07`, BALANCE_SHEET_HEADING);

    const sheet = main(page);
    await expect(sheet.getByText('No equity balances.', { exact: true })).toBeVisible();
    await expect(sheet.getByText(/Current earnings/)).toBeVisible();
    await expect(sheet.getByText('KES 134,215.00', { exact: true }).first()).toBeVisible();
    // The summary's two totals agree; the assets section's own total carries the same figure too.
    const summary = main(page).getByRole('region', { name: 'Summary', exact: true });
    await expect(summary.getByText(FUNCTIONAL_TOTAL, { exact: true })).toHaveCount(2);
    await expect(summary.getByText('Balanced', { exact: true })).toBeVisible();
  });

  test('the income statement YTD shows income 4000-1.2 KES 134,215.00, no expenses, and net income equal to current earnings', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller-with-reads');
    await open(page, INCOME, INCOME_HEADING);

    await expect(mainText(page, 'No expenses in this window.')).toBeVisible();
    await expect(mainLink(page, '4000-1.2')).toBeVisible();
    await expect(main(page).getByText('KES 134,215.00', { exact: true }).first()).toBeVisible();
    await expect(main(page).getByText('Net income', { exact: true })).toBeVisible();
  });

  test('Compare with sets the balance sheet a year earlier beside it, or says there is none', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller-with-reads');
    await open(page, `${BALANCE_SHEET}?as_of=2026-09-07`, BALANCE_SHEET_HEADING);
    await selectMuiOption(page, 'Compare with', /A year earlier/);
    await expect(page).toHaveURL(/comparative=true/);
    await expect(
      mainText(
        page,
        'There are no figures as of 7 Sep 2025. Your books may not have been open then.',
      ),
    ).toBeVisible();

    await visit(page, `${BALANCE_SHEET}?as_of=2027-09-07&comparative=true`, BALANCE_SHEET_HEADING);
    const assets = main(page).getByRole('table', { name: 'Assets' });
    await expect(assets.getByRole('columnheader')).toHaveText([
      'Account',
      '7 Sep 2027',
      '7 Sep 2026',
    ]);
    await expect(
      assets
        .getByRole('row', { name: /^Total assets/ })
        .getByRole('cell')
        .last(),
    ).toHaveText(FUNCTIONAL_TOTAL);
    await expect(mainText(page, 'Total assets, 7 Sep 2026')).toBeVisible();
  });

  test('an account with income only a year earlier shows zero this year', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller-with-reads');
    await open(page, `${INCOME}?from=2027-01-01&to=2027-09-07&comparative=true`, INCOME_HEADING);
    const row = rowOf(main(page).getByRole('table', { name: 'Income' }), '4000-1.2');
    await expect(cellsOf(row)).toHaveText(['KES 0.00', 'KES 134,215.00']);
    await expect(mainText(page, 'Net income, 1 Jan 2026 to 7 Sep 2026')).toBeVisible();
  });

  test('the cash flow ends at the cash account, in either language, beside a year earlier', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-classified-statements');
    await open(page, `${CASH_FLOW}?${WINDOW}`, CASH_FLOW_HEADING);
    const change = main(page).getByRole('table', { name: 'Change in cash' });
    await expect(cellsOf(rowOf(change, 'Cash at the end'))).toHaveText([`KES ${LEAF_CLOSING}`]);

    await selectMuiOption(page, 'Language', /Swahili/);
    await expect(page).toHaveURL(/language=sw/);
    await expect(mainText(page, 'Change in member loans (sw)')).toBeVisible();

    await selectMuiOption(page, 'Compare with', /A year earlier/);
    await expect(
      mainText(
        page,
        'Your books opened on 31 Dec 2025, so there are no movements for 1 Jan 2025 to 7 Sep 2025.',
      ),
    ).toBeVisible();
    await expect(cellsOf(rowOf(change, 'Cash at the end'))).toHaveText([
      `KES ${LEAF_CLOSING}`,
      'KES 0.00',
    ]);
  });

  test('changes in equity closes at the surplus not yet closed', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-classified-statements');
    await open(page, `${EQUITY}?${WINDOW}`, EQUITY_HEADING);
    const table = main(page).getByRole('table', { name: 'Changes in equity' });
    await expect(table.getByRole('columnheader')).toHaveText([
      'Movement',
      'Member share capital',
      'Reserves',
      'Earnings not yet closed',
      'Total',
    ]);
    await expect(cellsOf(rowOf(table, 'Closing balance'))).toHaveText([
      'KES 0.00',
      'KES 0.00',
      'KES 134,215.00',
      'KES 134,215.00',
    ]);
  });

  test('a statement with unclassified accounts is not shown and links to them', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-unclassified-statements');
    await open(page, `${CASH_FLOW}?${WINDOW}`, CASH_FLOW_HEADING);
    await expect(
      mainText(
        page,
        'Some accounts have no line on this statement yet. It can be shown once every account has one.',
      ),
    ).toBeVisible();
    await mainLink(page, 'See the accounts').click();
    await expect(page).toHaveURL(/\/accounting\/accounts\/unclassified\?scheme=CASH_FLOW$/);
  });

  test('the income statement says amounts are in the functional currency', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller');
    await open(page, `${INCOME}?${WINDOW}`, INCOME_HEADING);
    await expect(
      mainText(page, "Amounts are in the organisation's functional currency."),
    ).toBeVisible();
  });

  test('the roll-up shows 1000 with its subtotal, rolls up from 1000-1 and returns to the whole chart, and a postable row opens its ledger', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller');
    await open(page, ROLLUP_URL, ROLLUP_HEADING);

    const header = rowOf(rollupTable(page), '1000');
    await expect(cellsOf(header).last()).toHaveText('98,765,432,110,379,258.21 Dr');

    await rowOf(rollupTable(page), '1000-1')
      .getByRole('link', { name: /Roll up from here/ })
      .click();
    await expect(page).toHaveURL(new RegExp(`root_account_id=${ACCOUNT.assetsGroupOne}`));
    await expect(mainLink(page, 'Whole chart')).toBeVisible();
    await mainLink(page, 'Whole chart').click();
    await expect(page).not.toHaveURL(/root_account_id=/);
    await expect(rowOf(rollupTable(page), '1000')).toBeVisible();

    await rowOf(rollupTable(page), '1000-1.2')
      .getByRole('link', { name: '1000-1.2', exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`/accounting/reports/ledger/${ACCOUNT.leaf}`));
    await expect(page.getByRole('heading', { level: 1, name: 'Ledger of 1000-1.2' })).toBeVisible();
  });
});

test.describe('reports: scrolling tables as keyboard stops', () => {
  test('a statement is no keyboard stop on a wide screen, where its sections do not overflow', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller-with-reads');
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, `${BALANCE_SHEET}?as_of=2026-09-07`, BALANCE_SHEET_HEADING);

    const assets = main(page).getByRole('region', { name: 'Assets table' });
    await expect(assets).toBeVisible();
    // The region settles once the browser has measured it: no tab stop for a table that fits.
    await expect(assets).not.toHaveAttribute('tabindex');
    await expect(main(page).getByRole('region', { name: 'Liabilities table' })).not.toHaveAttribute(
      'tabindex',
    );
  });

  test('the trial balance is a keyboard stop at 375 px, where its table overflows', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller');
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page, TRIAL_URL, TRIAL_HEADING);

    const region = main(page).getByRole('region', { name: 'Trial balance table' });
    await expect(region).toHaveAttribute('tabindex', '0');
    expect(await region.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  });
});

test.describe('reports: account balance', () => {
  test('the 1000-1.2 record shows its balance as of 7 September 2026 and Open ledger; a header account shows no balance card', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await open(page, recordPath(ACCOUNT.leaf), 'Assets account 1.2');

    const card = main(page).getByRole('region', { name: 'Balance', exact: true });
    await expect(card.getByText(`KES ${LEAF_CLOSING} Dr`, { exact: true })).toBeVisible();
    await expect(card.getByText(/As of Monday, 7 September 2026/)).toBeVisible();
    await expect(card.getByRole('link', { name: 'Open ledger', exact: true })).toBeVisible();

    await visit(page, recordPath(ACCOUNT.assets), 'Assets');
    await expect(main(page).getByRole('region', { name: 'Balance', exact: true })).toHaveCount(0);
  });
});

test.describe('reports: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    const label = `${a11yCase.colorScheme}, ${a11yCase.label}`;

    test(`the hub has no serious accessibility violations and no horizontal overflow at 375 px (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-controller');
      await applyA11yCase(page, a11yCase);
      await enter(page, HUB, HUB_HEADING);
      await expect(mainLink(page, 'Open trial balance')).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the trial balance has no serious accessibility violations and no horizontal overflow at 375 px (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-controller');
      await applyA11yCase(page, a11yCase);
      await open(page, TRIAL_URL, TRIAL_HEADING);
      await expect(trialTable(page)).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the ledger of a USD account, page one, has no serious accessibility violations and no horizontal overflow at 375 px (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-controller');
      await applyA11yCase(page, a11yCase);
      await open(page, `${ledgerPath(ACCOUNT.usd)}?${WINDOW}`, 'Ledger of 1000-3.2');
      await expect(ledgerTable(page)).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the balance sheet has no serious accessibility violations and no horizontal overflow at 375 px (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-controller-with-reads');
      await applyA11yCase(page, a11yCase);
      await open(page, `${BALANCE_SHEET}?as_of=2026-09-07`, BALANCE_SHEET_HEADING);
      await expect(main(page).getByText('No equity balances.', { exact: true })).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the income statement has no serious accessibility violations and no horizontal overflow at 375 px (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-controller-with-reads');
      await applyA11yCase(page, a11yCase);
      await open(page, INCOME, INCOME_HEADING);
      await expect(mainText(page, 'No expenses in this window.')).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the income statement beside a year earlier has no serious accessibility violations and no horizontal overflow at 375 px (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-controller-with-reads');
      await applyA11yCase(page, a11yCase);
      await open(page, `${INCOME}?from=2027-01-01&to=2027-09-07&comparative=true`, INCOME_HEADING);
      await expect(mainText(page, 'Net income, 1 Jan 2026 to 7 Sep 2026')).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    for (const [name, path, heading] of [
      ['the cash flow statement', CASH_FLOW, CASH_FLOW_HEADING],
      ['changes in equity', EQUITY, EQUITY_HEADING],
    ] as const) {
      test(`${name} beside a year earlier has no serious accessibility violations and no horizontal overflow at 375 px (${label})`, async ({
        context,
        page,
      }, testInfo) => {
        await authenticate(context, testInfo, 'accounting-classified-statements');
        await applyA11yCase(page, a11yCase);
        await open(page, `${path}?${WINDOW}&comparative=true`, heading);
        await expect(
          mainText(page, 'Both years use the lines your accounts have today.'),
        ).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      });
    }

    test(`the account roll-up has no serious accessibility violations and no horizontal overflow at 375 px (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-controller');
      await applyA11yCase(page, a11yCase);
      await open(page, ROLLUP_URL, ROLLUP_HEADING);
      await expect(rollupTable(page)).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
