import { expect, test, type Page } from '@playwright/test';
import { enterAdmin, expectNoSeriousOrCriticalViolations, mainText } from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const PATH = '/platform-admin/market-holidays';
const NEW_PATH = `${PATH}/new`;
const enter = (page: Page, path = PATH) =>
  enterAdmin(page, path, {
    heading: path === NEW_PATH ? 'Add a market holiday' : 'Market holidays',
    organisation: /Platform/,
    branch: null,
  });

/** The table, scoped to the page's `main` landmark (AGENTS.md: a shown-text check names its container). */
const holidayTable = (page: Page) =>
  page
    .getByRole('main')
    .getByRole('region', { name: 'Market holidays table' })
    .getByRole('table', { name: 'Market holidays' });

/** The confirm dialog of a row action: a destructive one is an alertdialog. */
const dialogOf = (page: Page) => page.getByRole('alertdialog').or(page.getByRole('dialog'));

test.describe('platform market holidays (#507, ADR 0060 Q7)', () => {
  test('lists every market holiday by date, with its market, source and status', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'market-holidays');
    await enter(page);

    await expect(
      page.getByRole('navigation', { name: 'Platform Administration' }).getByRole('link', {
        name: 'Market holidays',
      }),
    ).toBeVisible();
    await expect(mainText(page, '13 holidays')).toBeVisible();
    const table = holidayTable(page);
    // Ten rows a page, and the header.
    await expect(table.getByRole('row')).toHaveCount(11);
    const rows = table.getByRole('row');
    await expect(rows.nth(1)).toContainText('Thu, 1 Jan 2026');
    await expect(rows.nth(1)).toContainText("New Year's Day 2026");
    await expect(rows.nth(1)).toContainText('KE · Kenya');
    await expect(rows.nth(1)).toContainText('Gazette Notice 1234 of 2025');
    await expect(rows.nth(1)).toContainText('Active');
    // The 2027-07-07 cancelled fixture is the eighth holiday of the date order.
    await expect(rows.nth(8)).toContainText('Withdrawn fixture holiday');
    await expect(rows.nth(8)).toContainText('Cancelled');
    await expectNoSeriousOrCriticalViolations(page);
  });

  test('pages through the list and keeps the page in the URL', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'market-holidays');
    await enter(page);

    await page.getByRole('main').getByRole('button', { name: 'Next page' }).click();
    await expect(page).toHaveURL(/page=1/);
    const table = holidayTable(page);
    await expect(table.getByRole('row')).toHaveCount(4);
    await expect(table).toContainText('Boxing Day');
  });

  test('filters by market and status, and keeps the filters in the URL', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'market-holidays');
    await enter(page);

    await selectMuiOption(page, 'Market', /Kenya/);
    await expect(page).toHaveURL(/market_code=KE/);
    await selectMuiOption(page, 'Status', /^Active$/);
    await expect(page).toHaveURL(/status=ACTIVE/);

    await expect(mainText(page, '11 holidays')).toBeVisible();
    const table = holidayTable(page);
    await expect(table).not.toContainText('Withdrawn fixture holiday');
    await expect(table).not.toContainText('Independence Day');
  });

  test('keeps a region focusable so a keyboard user can scroll it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'market-holidays');
    await enter(page);

    const region = page.getByRole('main').getByRole('region', { name: 'Market holidays table' });
    await region.focus();
    await expect(region).toBeFocused();
  });

  test('adds a holiday, which applies at once and lists on its date', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'market-holidays');
    await enter(page);

    await page.getByRole('main').getByRole('link', { name: 'Add holiday' }).click();
    await expect(page).toHaveURL(new RegExp(`${NEW_PATH}$`));
    await expect(
      page.getByRole('heading', { level: 1, name: 'Add a market holiday' }),
    ).toBeVisible();
    await expect(mainText(page, 'No second person decides a holiday.')).toBeVisible();

    await selectMuiOption(page, 'Market', /Kenya/);
    await page.getByRole('main').getByLabel('Holiday date').fill('2027-03-10');
    await page.getByRole('main').getByLabel('Holiday name').fill('Fixture holiday added');
    await page.getByRole('main').getByLabel('Source citation').fill('Gazette Notice 9001 of 2026');
    await page.getByRole('button', { name: 'Add holiday' }).click();

    // The add lands on the list filtered to the new holiday's market and date: the row is in view.
    await expect(page).toHaveURL(
      new RegExp(`${PATH}\\?market_code=KE&from=2027-03-10&to=2027-03-10$`),
    );
    await expect(mainText(page, '1 holiday')).toBeVisible();
    await expect(holidayTable(page)).toContainText('Fixture holiday added');
  });

  test('names a date the market has reached on its date field, and adds nothing', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'market-holidays');
    await enter(page, NEW_PATH);

    await selectMuiOption(page, 'Market', /Kenya/);
    await page.getByRole('main').getByLabel('Holiday date').fill('2026-09-08');
    await page.getByRole('main').getByLabel('Holiday name').fill('Too early');
    await page.getByRole('main').getByLabel('Source citation').fill('Gazette Notice 9002 of 2026');
    await page.getByRole('button', { name: 'Add holiday' }).click();

    await expect(page.getByRole('main').getByLabel('Holiday date')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(mainText(page, 'too soon')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${NEW_PATH}$`));
  });

  test('renames an ACTIVE holiday in a dialog, at any date', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'market-holidays');
    await enter(page);
    await page.goto(`${PATH}?market_code=KE&from=2026-01-01&to=2026-01-01`);
    await expect(page.getByRole('heading', { level: 1, name: 'Market holidays' })).toBeVisible();

    const row = holidayTable(page).getByRole('row').nth(1);
    await row.getByRole('button', { name: 'Rename' }).click();
    const dialog = dialogOf(page);
    await expect(dialog.getByText('Rename this holiday?')).toBeVisible();
    await dialog.getByLabel('Holiday name').fill("New Year's Day (renamed)");
    await dialog.getByRole('button', { name: 'Save name' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByRole('alert').filter({ hasText: 'Holiday renamed' })).toBeVisible();
    await expect(holidayTable(page)).toContainText("New Year's Day (renamed)");
  });

  test('cancels an upcoming holiday, which stays in the list as cancelled', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'market-holidays');
    await enter(page);
    await page.goto(`${PATH}?market_code=KE&from=2027-02-02&to=2027-02-02`);
    await expect(page.getByRole('heading', { level: 1, name: 'Market holidays' })).toBeVisible();

    const row = holidayTable(page).getByRole('row').nth(1);
    await expect(row).toContainText('Fixture holiday B');
    await row.getByRole('button', { name: 'Cancel holiday' }).click();
    const dialog = dialogOf(page);
    await expect(dialog.getByText('Cancel this holiday?')).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel holiday' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByRole('alert').filter({ hasText: 'Holiday cancelled' })).toBeVisible();
    const cancelled = holidayTable(page).getByRole('row').nth(1);
    await expect(cancelled).toContainText('Cancelled');
    await expect(cancelled.getByRole('button')).toHaveCount(0);
  });

  test('refuses to cancel a holiday the market has reached, in the dialog', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'market-holidays');
    await enter(page);
    await page.goto(`${PATH}?market_code=KE&from=2026-01-01&to=2026-01-01`);

    await holidayTable(page)
      .getByRole('row')
      .nth(1)
      .getByRole('button', { name: 'Cancel holiday' })
      .click();
    const dialog = dialogOf(page);
    await dialog.getByRole('button', { name: 'Cancel holiday' }).click();

    await expect(dialog.getByRole('alert')).toContainText('too soon');
    // Close the refused dialog: while it is open, the page behind it is hidden from role queries.
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(holidayTable(page).getByRole('row').nth(1)).toContainText('Active');
  });

  test('shows the list read-only to a holder who may view but not manage', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'market-holidays-read-only');
    await enter(page);

    await expect(mainText(page, '13 holidays')).toBeVisible();
    await expect(page.getByRole('main').getByRole('link', { name: 'Add holiday' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Rename' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Cancel holiday' })).toHaveCount(0);
  });

  test('says so, and reads nothing, for a caller who may not view the calendar', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-operator');
    await enter(page);

    await expect(mainText(page, "You don't have permission")).toBeVisible();
  });

  test('keeps the add form free of serious and critical accessibility violations', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'market-holidays');
    await enter(page, NEW_PATH);
    await expectNoSeriousOrCriticalViolations(page);
  });
});
