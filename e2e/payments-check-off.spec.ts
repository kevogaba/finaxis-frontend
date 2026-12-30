import { expect, test, type Page } from '@playwright/test';
import { CYCLE_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  headerMenuItem,
  mainText,
  rowsOf,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const LIST = '/payments/check-off';
const NEW = `${LIST}/new`;
const record = (id: string) => `${LIST}/${id}`;
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name });
const link = (page: Page, name: string | RegExp) => main(page).getByRole('link', { name });
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });
const choose = async (page: Page, name: string, option: RegExp) => {
  await main(page).getByRole('combobox', { name }).click();
  await page.getByRole('option', { name: option }).click();
};
/** The page follows the list until it is made. It reads itself again every 3 s (`KeepCurrent`): measured on the
 * production build, one read shows it in 3.4 s, and a list that just misses it takes a second, past the 5 s
 * an assertion waits. */
const listIsMade = (page: Page) =>
  expect(mainText(page, 'Waiting for the payment')).toBeVisible({ timeout: 10_000 });

test.describe('check-off', () => {
  test('lists each month of each employer, and is filtered', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'check-off');
    await enterAdmin(page, LIST, { heading: 'Check-off' });
    await expect(rowsOf(page, 'Check-off')).toHaveCount(5);
    await expect(rowsOf(page, 'Check-off').filter({ hasText: 'August 2026' })).toContainText(
      'KES 1,482,300.00',
    );
    await selectMuiOption(page, 'Employer', /^Sample Tea Factory/);
    await expect(rowsOf(page, 'Check-off')).toHaveCount(3);
    await selectMuiOption(page, 'Status', /^Waiting for the payment$/);
    await expect(rowsOf(page, 'Check-off')).toHaveCount(2);
    await expect(page).toHaveURL(/employer_id=.*status=SCHEDULED/);
  });

  test('starts a month and has its list made', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'check-off');
    await enterAdmin(page, LIST, { heading: 'Check-off' });
    await link(page, 'Start a month').click();
    await expect(heading(page, 'Start a month')).toBeVisible();
    await button(page, 'Start and make the list').click();
    await expect(mainText(page, 'Choose the employer.')).toBeVisible();
    await choose(page, 'Employer', /Sample Tea Factory/);
    await button(page, 'Start and make the list').click();
    await expect(mainText(page, /This month was already started for this employer/)).toBeVisible();
    await selectMuiOption(page, 'Month', /^October 2026$/);
    await button(page, 'Start and make the list').click();
    await expect(heading(page, 'Sample Tea Factory, October 2026')).toBeVisible();
    await listIsMade(page);
    await expect(main(page).getByRole('group', { name: 'Asked for' })).toContainText(
      'KES 5,000.00',
    );
  });

  test('shows who is asked for what, who is left out, and gives the file', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'check-off');
    await enterAdmin(page, record(CYCLE_IDS.waiting), {
      heading: 'Sample Tea Factory, September 2026',
    });
    await expect(rowsOf(page, 'List')).toHaveCount(4);
    await expect(rowsOf(page, 'List').nth(1)).toContainText('Bounced cheque fee');
    await expect(rowsOf(page, 'List').nth(2)).toContainText('KES 3,000.00');
    const saved = page.waitForEvent('download');
    await button(page, 'Download the list').click();
    expect((await saved).suggestedFilename()).toMatch(/^deductions-.*/);
    await selectMuiOption(page, 'Show', /^Left out$/);
    await expect(rowsOf(page, 'List')).toHaveCount(3);
    await expect(mainText(page, 'We have no payroll number')).toBeVisible();
    await expect(mainText(page, 'Not an active member')).toBeVisible();
  });

  test('makes a list again, and says why one can’t be made', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'check-off');
    await enterAdmin(page, record(CYCLE_IDS.failed), {
      heading: 'Example Transport, September 2026',
    });
    await expect(mainText(page, /The list couldn’t be made\./)).toBeVisible();
    await expect(link(page, 'Make the list')).toBeVisible();
    await page.goto(record(CYCLE_IDS.waiting));
    await headerMenuItem(page, 'Sample Tea Factory, September 2026', 'Make the list again');
    await expect(heading(page, 'Make the list')).toBeVisible();
    await button(page, 'Make the list').click();
    await expect(heading(page, 'Sample Tea Factory, September 2026')).toBeVisible();
    await listIsMade(page);
  });

  test('closes a month that is over', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'check-off');
    await enterAdmin(page, record(CYCLE_IDS.waiting), {
      heading: 'Sample Tea Factory, September 2026',
    });
    await expect(button(page, 'Close the month')).toHaveCount(0);
    await page.goto(record(CYCLE_IDS.credited));
    await headerMenuItem(page, 'Sample Tea Factory, August 2026', 'Close the month');
    await page
      .getByRole('dialog', { name: 'Close the month?' })
      .getByRole('button', { name: 'Close the month' })
      .click();
    await expect(mainText(page, 'Closed', { exact: true }).first()).toBeVisible();
    await expect(button(page, 'Download the list')).toHaveCount(0);
  });

  test('offers nothing to a reader', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'check-off-view-only');
    await enterAdmin(page, LIST, { heading: 'Check-off' });
    await expect(link(page, 'Start a month')).toHaveCount(0);
    await page.goto(record(CYCLE_IDS.waiting));
    await expect(heading(page, 'Sample Tea Factory, September 2026')).toBeVisible();
    await expect(button(page, 'Download the list')).toHaveCount(0);
    await expect(link(page, 'Make the list again')).toHaveCount(0);
    await page.goto(NEW);
    await expect(
      mainText(page, "Your role doesn't let you start a month with an employer."),
    ).toBeVisible();
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`check-off is accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'check-off');
    await applyA11yCase(page, a11yCase);
    await enterAdmin(page, LIST, { heading: 'Check-off' });
    for (const [path, title] of [
      [LIST, 'Check-off'],
      [NEW, 'Start a month'],
      [record(CYCLE_IDS.waiting), 'Sample Tea Factory, September 2026'],
      [record(CYCLE_IDS.failed), 'Example Transport, September 2026'],
      [`${record(CYCLE_IDS.waiting)}/list`, 'Make the list'],
    ] as const) {
      await page.goto(path);
      await expect(heading(page, title)).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    }
  });
}
