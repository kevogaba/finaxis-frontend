import { expect, test, type Locator, type Page } from '@playwright/test';
import { fiscalPeriodSeedId, fiscalYearSeedId } from './fake-api/routes/fiscal-calendar.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  headerMenuItem,
  mainText,
  statusChip,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

// The fiscal calendar (slice 3) in the browser, against the e2e fake API. Each test mints its own
// run (`authenticate`), so the state a test changes is its own. The seed (fake-api/routes/
// fiscal-calendar.mts) holds FY2005 to FY2028 (24 years), FY2026 with its twelve periods, FY2027
// with twelve future periods and the undivided FY2028. The run's business date is 07-09-2026, so
// August has ended and September has not.

const FISCAL = '/accounting/fiscal';
const FISCAL_HEADING = 'Fiscal calendar';
const NEW_YEAR = `${FISCAL}/new`;
const NEW_YEAR_HEADING = 'New fiscal year';
const YEARS_TABLE = 'Fiscal years';
const PERIODS_TABLE = 'Periods';
const HISTORY_TABLE = 'Close requests';

const NOTE_ON = "Your organisation closes periods by request and a second person's approval.";
const REQUESTER_WAITS = 'You asked for this close, so someone else must approve or reject it.';
const NOT_ENDED = "This period hasn't ended yet.";
const PREVIOUS_OPEN = 'An earlier period is still open.';
const CODE_TAKEN = 'That fiscal year code is already in use.';
const NEVER_CLOSED = 'This period has never been closed.';
const JULY_TOTAL = '98,765,432,109,876,543.21';

const PERIOD_ACTION_NAMES = [
  'Open period',
  'Close period',
  'Request close',
  'Reopen period',
  'Lock period',
] as const;
const DECISION_NAMES = ['Approve and close', 'Reject', 'Withdraw request'] as const;

/** The 24 seeded years, newest first (the list sorts by start date, descending). */
const YEAR_CODES = Array.from({ length: 24 }, (_, index) => `FY${String(2028 - index)}`);
const YEARS_PAGE_ONE = YEAR_CODES.slice(0, 20);
const YEARS_PAGE_TWO = YEAR_CODES.slice(20);

const FY2026 = fiscalYearSeedId(2026);
const FY2028 = fiscalYearSeedId(2028);
const JUNE = fiscalPeriodSeedId(2026, 6);
const JULY = fiscalPeriodSeedId(2026, 7);
const AUGUST = fiscalPeriodSeedId(2026, 8);
const SEPTEMBER = fiscalPeriodSeedId(2026, 9);
const OCTOBER = fiscalPeriodSeedId(2026, 10);
const NOVEMBER = fiscalPeriodSeedId(2026, 11);
const DECEMBER = fiscalPeriodSeedId(2026, 12);

const yearPath = (id: string) => `${FISCAL}/${id}`;
const periodPath = (id: string) => `${FISCAL}/periods/${id}`;
const addPeriodPath = (yearId: string) => `${FISCAL}/${yearId}/periods/new`;

// A further page of the same run: the context is already selected, so only the URL changes.
const visit = async (page: Page, pathname: string, heading: string) => {
  await page.goto(pathname);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
};

const enter = (page: Page, pathname: string, heading: string) =>
  enterAdmin(page, pathname, { heading, branch: null });

/** A button in the page's `main` (never a dialog's copy of the same label). */
const mainButton = (page: Page, name: string) =>
  page.getByRole('main').getByRole('button', { name, exact: true });

// A reason dialog is an alertdialog; a confirm dialog is a dialog.
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

/** The confirm button of the open dialog. */
const confirm = (page: Page, name: string) =>
  dialog(page).getByRole('button', { name, exact: true });

/** A named refusal, shown inside the open dialog. */
const dialogAlert = (page: Page, message: string) =>
  dialog(page).getByRole('alert').filter({ hasText: message });

const reasonBox = (page: Page) =>
  dialog(page).getByRole('textbox', { name: 'Reason', exact: true });

/** The year codes in the list's table, in the order shown. */
const yearCodesOnPage = (page: Page) =>
  page
    .getByRole('main')
    .getByRole('table', { name: YEARS_TABLE, exact: true })
    .locator('tbody tr td:first-child a')
    .allTextContents();

const expectYearCodes = (page: Page, codes: readonly string[]) =>
  expect.poll(() => yearCodesOnPage(page)).toEqual([...codes]);

/** The rows of the record's periods table (the header row is not counted). */
const periodRows = (page: Page): Locator =>
  page
    .getByRole('main')
    .getByRole('table', { name: PERIODS_TABLE, exact: true })
    .locator('tbody tr');

const historyTable = (page: Page): Locator =>
  page.getByRole('main').getByRole('table', { name: HISTORY_TABLE, exact: true });

// The offset pager (MUI TablePagination), in `main`.
const nextPage = (page: Page) =>
  page.getByRole('main').getByRole('button', { name: 'Go to next page' });
const previousPage = (page: Page) =>
  page.getByRole('main').getByRole('button', { name: 'Go to previous page' });

/** Fills the year form's shared fields and submits a calendar-months year. */
async function createCalendarYear(page: Page, code: string, name: string, startYear: string) {
  const main = page.getByRole('main');
  await main.getByRole('textbox', { name: 'Code', exact: true }).fill(code);
  await main.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await main.getByRole('radio', { name: 'Calendar months' }).check();
  await main.getByRole('textbox', { name: 'Start year', exact: true }).fill(startYear);
  await main.getByRole('button', { name: 'Create fiscal year', exact: true }).click();
}

test.describe('fiscal calendar: the list', () => {
  test('shows 20 years newest first, and FY2008 to FY2005 on page 2, keeping page in the URL across a reload', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, FISCAL, FISCAL_HEADING);

    await expectYearCodes(page, YEARS_PAGE_ONE);
    await expect(mainText(page, '1–20 of 24', { exact: true })).toBeVisible();

    await nextPage(page).click();
    await expectYearCodes(page, YEARS_PAGE_TWO);
    await expect(page).toHaveURL(/[?&]page=1(&|$)/);

    await page.reload();
    await expectYearCodes(page, YEARS_PAGE_TWO);
    await expect(mainText(page, '21–24 of 24', { exact: true })).toBeVisible();
    await expect(previousPage(page)).toBeEnabled();
  });

  test('redirects page=9 to the last page', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, FISCAL, FISCAL_HEADING);

    await page.goto(`${FISCAL}?page=9`);
    await expect(page).toHaveURL(/[?&]page=1(&|$)/);
    await expectYearCodes(page, YEARS_PAGE_TWO);
    await expect(mainText(page, '21–24 of 24', { exact: true })).toBeVisible();
  });

  test('opens FY2026 and filters its periods to Open (August, September), then clears the filter', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, FISCAL, FISCAL_HEADING);

    await page
      .getByRole('main')
      .getByRole('table', { name: YEARS_TABLE, exact: true })
      .getByRole('link', { name: 'FY2026', exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`${yearPath(FY2026)}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Fiscal year 2026' })).toBeVisible();
    await expect(mainText(page, '1–12 of 12', { exact: true })).toBeVisible();

    await selectMuiOption(page, 'Status', /^Open$/);
    await expect(page).toHaveURL(/status=OPEN/);
    await expect(periodRows(page)).toHaveCount(2);
    await expect(
      page.getByRole('main').getByRole('link', { name: 'August 2026', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('link', { name: 'September 2026', exact: true }),
    ).toBeVisible();

    await selectMuiOption(page, 'Status', /^All statuses$/);
    await expect(page).not.toHaveURL(/status=/);
    await expect(periodRows(page)).toHaveCount(12);
  });
});

test.describe('fiscal calendar: the all-roles member', () => {
  test("approves the controller's pending August request and August is closed with its evidence", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, periodPath(AUGUST), 'August 2026');

    await expect(mainText(page, NEVER_CLOSED)).toBeVisible();
    await mainButton(page, 'Approve and close').click();
    await confirm(page, 'Approve and close').click();

    await expect(statusChip(page, 'Closed')).toBeVisible();
    await expect(page.getByText('Pending close request')).toHaveCount(0);
    await expect(page.getByText(NEVER_CLOSED)).toHaveCount(0);
    await expect(mainText(page, 'Debit total', { exact: true })).toBeVisible();
  });

  test("isn't offered Withdraw on the controller's request", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, periodPath(AUGUST), 'August 2026');

    await expect(mainButton(page, 'Approve and close')).toBeEnabled();
    await expect(mainButton(page, 'Reject')).toBeEnabled();
    await expect(page.getByText('Withdraw request')).toHaveCount(0);
  });

  test('rejects the pending request with a reason, after the reason is required', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, periodPath(AUGUST), 'August 2026');

    await mainButton(page, 'Reject').click();
    // The reason is a native required field: the browser holds the submit back.
    await confirm(page, 'Reject').click();
    await expect(reasonBox(page)).toHaveJSProperty('validity.valueMissing', true);
    await expect(dialog(page)).toBeVisible();

    await reasonBox(page).fill('Bank reconciliation still missing');
    await confirm(page, 'Reject').click();
    await expect(page.getByText('Pending close request')).toHaveCount(0);
    // The seeded rejection and this one.
    await expect(historyTable(page).getByText('Rejected', { exact: true })).toHaveCount(2);
  });

  test('closing September before its end is refused as not ended, keeping the reason; ticking close early is refused as previous not closed', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, periodPath(SEPTEMBER), 'September 2026');

    await mainButton(page, 'Close period').click();
    await reasonBox(page).fill('September books complete');
    await confirm(page, 'Close period').click();
    await expect(dialogAlert(page, NOT_ENDED)).toBeVisible();
    await expect(reasonBox(page)).toHaveValue('September books complete');

    // Closing early passes the end-date check, and August (still open) refuses it.
    await dialog(page).getByRole('checkbox', { name: 'Close before the period ends' }).check();
    await confirm(page, 'Close period').click();
    await expect(dialogAlert(page, PREVIOUS_OPEN)).toBeVisible();
    await expect(reasonBox(page)).toHaveValue('September books complete');
  });

  test("requests September's close, is told someone else must decide it, and withdraws it", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, periodPath(SEPTEMBER), 'September 2026');

    await mainButton(page, 'Request close').click();
    // Both stand in the way, and the request goes all the same.
    const problems = dialog(page).getByRole('list', { name: 'What stands in the way' });
    await expect(problems).toContainText(NOT_ENDED);
    await expect(problems).toContainText(PREVIOUS_OPEN);
    await expectNoSeriousOrCriticalViolations(page);
    await reasonBox(page).fill('September books complete');
    await confirm(page, 'Request close').click();

    await expect(mainText(page, 'Pending close request')).toBeVisible();
    await expect(mainText(page, 'You', { exact: true }).first()).toBeVisible();
    await expect(mainText(page, REQUESTER_WAITS)).toBeVisible();
    for (const name of ['Approve and close', 'Reject', 'Close period', 'Request close']) {
      await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    }

    await mainButton(page, 'Withdraw request').click();
    await confirm(page, 'Withdraw request').click();
    await expect(page.getByText('Pending close request')).toHaveCount(0);
    await expect(historyTable(page).getByText('Withdrawn', { exact: true })).toBeVisible();
  });

  test('reopens June with a reason, and is told someone else must reopen July, which it closed', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, periodPath(JUNE), 'June 2026');

    await mainButton(page, 'Reopen period').click();
    await reasonBox(page).fill('June figures restated');
    await confirm(page, 'Reopen period').click();
    await expect(statusChip(page, 'Open')).toBeVisible();

    await visit(page, periodPath(JULY), 'July 2026');
    await expect(
      mainText(page, 'You closed this period, so someone else must reopen or lock it.'),
    ).toBeVisible();
    for (const name of PERIOD_ACTION_NAMES) {
      await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    }
  });

  test('locks June with a reason, after which no action is left', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, periodPath(JUNE), 'June 2026');

    await headerMenuItem(page, 'June 2026', 'Lock period');
    await reasonBox(page).fill('June is final');
    await confirm(page, 'Lock period').click();
    await expect(statusChip(page, 'Locked')).toBeVisible();

    for (const name of PERIOD_ACTION_NAMES) {
      await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    }
  });

  test('opens October', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, periodPath(OCTOBER), 'October 2026');

    await mainButton(page, 'Open period').click();
    await confirm(page, 'Open period').click();
    await expect(statusChip(page, 'Open')).toBeVisible();
  });

  test('creates FY2029 by calendar months and lands on its record with 12 future periods', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, NEW_YEAR, NEW_YEAR_HEADING);

    await createCalendarYear(page, 'FY2029', 'Fiscal year 2029', '2029');

    await expect(page).toHaveURL(/\/accounting\/fiscal\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Fiscal year 2029' })).toBeVisible();
    await expect(mainText(page, '1–12 of 12', { exact: true })).toBeVisible();
    await expect(
      page
        .getByRole('main')
        .getByRole('table', { name: PERIODS_TABLE, exact: true })
        .getByText('Future', {
          exact: true,
        }),
    ).toHaveCount(12);
  });

  test('is refused a duplicate code FY2027 on the code field', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, NEW_YEAR, NEW_YEAR_HEADING);

    await createCalendarYear(page, 'FY2027', 'Duplicate of FY2027', '2027');

    await expect(mainText(page, CODE_TAKEN)).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('textbox', { name: 'Code', exact: true }),
    ).toHaveAttribute('aria-invalid', 'true');
    await expect(page).toHaveURL(new RegExp(`${NEW_YEAR}$`));
  });

  test('adds January 2028 to the undivided FY2028 with the start date pre-filled', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, addPeriodPath(FY2028), 'Add a period');

    const main = page.getByRole('main');
    await expect(main.getByLabel(/^Starts/)).toHaveValue('2028-01-01');
    await main.getByRole('textbox', { name: 'Name', exact: true }).fill('January 2028');
    await main.getByLabel(/^Ends/).fill('2028-01-31');
    await main.getByRole('button', { name: 'Add period', exact: true }).click();

    await expect(page).toHaveURL(new RegExp(`${yearPath(FY2028)}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Fiscal year 2028' })).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('link', { name: 'January 2028', exact: true }),
    ).toBeVisible();
  });

  test("shows FY2026 July's evidence totals exactly", async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, periodPath(JULY), 'July 2026');

    // The debit and the credit total, digit for digit.
    await expect(mainText(page, JULY_TOTAL, { exact: true })).toHaveCount(2);
  });
});

test.describe('fiscal calendar: year-end close', () => {
  test('warns on the year record when no retained earnings account is set', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, yearPath(FY2026), 'Fiscal year 2026');
    await expect(mainText(page, "The year can't be closed yet")).toBeVisible();
  });

  test('previews the year, closes it with its last period, and shows the books before and after', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-year-end-as-all-roles');
    await enter(page, yearPath(FY2026), 'Fiscal year 2026');
    const preview = page.getByRole('main').getByRole('table', { name: 'Year-end close' });
    await expect(preview.getByRole('row').filter({ hasText: 'No branch' })).toContainText('Profit');

    // A closed period of the year still reopens now, and can't once the year is closed.
    await visit(page, periodPath(DECEMBER), 'December 2026');
    await mainButton(page, 'Close period').click();
    await expect(dialog(page)).toContainText('closing it closes the year');
    await expect(dialog(page).getByRole('checkbox')).toHaveCount(0);
    await reasonBox(page).fill('Year end agreed with the board');
    await confirm(page, 'Close period').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(statusChip(page, 'Closed')).toBeVisible();

    await visit(page, yearPath(FY2026), 'Fiscal year 2026');
    await expect(mainText(page, 'This year is closed.')).toBeVisible();
    await page.getByRole('main').getByRole('link', { name: 'Closing journals' }).click();
    await expect(page).toHaveURL(/entry_type=CLOSING/);
    const journals = page.getByRole('main').getByRole('table');
    await expect(journals.getByText('Year-end closing', { exact: true }).first()).toBeVisible();
    await visit(page, yearPath(FY2026), 'Fiscal year 2026');
    await page
      .getByRole('main')
      .getByRole('link', { name: 'Trial balance before closing' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Trial balance' })).toBeVisible();
    await expect(
      mainText(page, 'Year-end closing journals dated in this window are left out'),
    ).toBeVisible();
    await selectMuiOption(page, 'Year-end closing journals', /^Included$/);
    await expect(page).not.toHaveURL(/exclude_closing_journals/);

    await visit(page, periodPath(NOVEMBER), 'November 2026');
    await mainButton(page, 'Reopen period').click();
    await reasonBox(page).fill('A late invoice');
    await confirm(page, 'Reopen period').click();
    await expect(dialogAlert(page, 'This fiscal year is closed.')).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`the preview and the close dialog have no serious accessibility violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-year-end-as-all-roles');
      await applyA11yCase(page, a11yCase);
      await enter(page, yearPath(FY2026), 'Fiscal year 2026');
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      await visit(page, periodPath(DECEMBER), 'December 2026');
      await mainButton(page, 'Close period').click();
      await expect(dialog(page)).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});

test.describe('fiscal calendar: maker-checker on', () => {
  test('offers only Request close on September, with the organisation note', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-close-approval-as-all-roles');
    await enter(page, periodPath(SEPTEMBER), 'September 2026');

    await expect(page.getByRole('button', { name: 'Close period', exact: true })).toHaveCount(0);
    await expect(mainButton(page, 'Request close')).toBeEnabled();
    await expect(mainText(page, NOTE_ON)).toBeVisible();
  });

  test('is told someone else must decide its own seeded August request', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-close-approval-as-controller');
    await enter(page, periodPath(AUGUST), 'August 2026');

    // The requester can't decide it (R3): the header says so, and offers only Withdraw.
    await expect(mainText(page, REQUESTER_WAITS)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve and close' })).toHaveCount(0);
    await expect(mainButton(page, 'Withdraw request')).toBeEnabled();
  });
});

test.describe('fiscal calendar: the approver', () => {
  test('reads the list, the year and the period with no action buttons and no New fiscal year', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, FISCAL, FISCAL_HEADING);
    await expectYearCodes(page, YEARS_PAGE_ONE);
    await expect(page.getByRole('button', { name: 'New fiscal year', exact: true })).toHaveCount(0);

    await visit(page, yearPath(FY2026), 'Fiscal year 2026');
    await expect(periodRows(page)).toHaveCount(12);
    await expect(page.getByRole('button', { name: 'Add period', exact: true })).toHaveCount(0);

    await visit(page, periodPath(AUGUST), 'August 2026');
    await expect(mainText(page, 'Pending close request')).toBeVisible();
    for (const name of [...PERIOD_ACTION_NAMES, ...DECISION_NAMES]) {
      await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    }
  });
});

test.describe('fiscal calendar: no accounting access', () => {
  test('shows the inline forbidden state on the list, the year and the period', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-no-accounting');
    await page.goto(FISCAL);
    await selectMuiOption(page, 'Organisation', /Greenfield/);
    await expect(mainText(page, 'No accounting access')).toBeVisible();

    await page.goto(yearPath(FY2026));
    await expect(mainText(page, 'No accounting access')).toBeVisible();

    await page.goto(periodPath(AUGUST));
    await expect(mainText(page, 'No accounting access')).toBeVisible();
  });
});

test.describe('fiscal calendar: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    const label = `${a11yCase.colorScheme}, ${a11yCase.label}`;

    test(`the list has no serious accessibility violations (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-all-roles');
      await applyA11yCase(page, a11yCase);
      await enter(page, FISCAL, FISCAL_HEADING);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the year record has no serious accessibility violations (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-all-roles');
      await applyA11yCase(page, a11yCase);
      await enter(page, yearPath(FY2026), 'Fiscal year 2026');
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the period record with its pending request has no serious accessibility violations (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-all-roles');
      await applyA11yCase(page, a11yCase);
      await enter(page, periodPath(AUGUST), 'August 2026');
      await expect(mainText(page, 'Pending close request')).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the create form has no serious accessibility violations (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-all-roles');
      await applyA11yCase(page, a11yCase);
      await enter(page, NEW_YEAR, NEW_YEAR_HEADING);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
