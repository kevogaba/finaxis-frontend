import { expect, test, type Page } from '@playwright/test';
import { DAY_END_IDS, DIFFERENCE_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  rowsOf,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const DAY = '/admin/business-date';
const REQUESTS = `${DAY}/overrides`;
const TABLE = 'Requests to end a day anyway';
const LEFT = '/payments/carried-forward';
const request = `${REQUESTS}/${DAY_END_IDS.today}`;
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string | RegExp) =>
  main(page).getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const openDay = (page: Page) => enterAdmin(page, DAY, { heading: 'Business date' });

test.describe('ending a day with things unfinished', () => {
  test('is asked with a reason, then waits for a colleague', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-date-not-ready');
    await openDay(page);
    await button(page, 'End the day anyway').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(/1 till still open/)).toBeVisible();
    await dialog.getByRole('textbox', { name: /Why can’t these wait/ }).fill('No power.');
    await dialog.getByRole('button', { name: 'Ask', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(button(page, 'End the day anyway')).toHaveCount(0);
    await expect(button(page, 'Start close of business')).toHaveCount(0);

    await main(page).getByRole('link', { name: 'Open the request' }).click();
    await expect(heading(page, '7 September 2026')).toBeVisible();
    await expect(mainText(page, 'No power.')).toBeVisible();
    await expect(mainText(page, /someone else must approve it/)).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);

    await button(page, 'Withdraw').click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Withdraw', exact: true })
      .click();
    await expect(mainText(page, 'Withdrawn', { exact: true })).toBeVisible();
    await page.goto(DAY);
    await expect(button(page, 'End the day anyway')).toBeVisible();
  });

  test('is approved by a colleague, who then can’t end it', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'end-of-day-asked');
    await openDay(page);
    await expect(mainText(page, /Somebody asked to end this day/)).toBeVisible();
    await page.goto(request);
    await expect(mainText(page, 'Tills still open')).toBeVisible();
    await expect(mainText(page, 'The teller at Kisumu went home ill with the keys.')).toBeVisible();
    await button(page, 'Approve').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(/A colleague ends it, not you/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(mainText(page, 'Approved', { exact: true })).toBeVisible();
    await page.goto(DAY);
    await expect(mainText(page, /so a colleague has to end it/)).toBeVisible();
    await expect(button(page, 'Start close of business')).toHaveCount(0);
  });

  test('is rejected with a reason', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'end-of-day-asked');
    await enterAdmin(page, request, { heading: '7 September 2026' });
    await button(page, 'Reject').click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('textbox').fill('Fetch the spare keys first.');
    await dialog.getByRole('button', { name: 'Reject', exact: true }).click();
    await expect(mainText(page, 'Fetch the spare keys first.')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
  });

  test('ends the day once agreed, and says what stays', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'end-of-day-agreed');
    await openDay(page);
    await expect(mainText(page, /A colleague agreed that this day may end/)).toBeVisible();
    await button(page, 'Start close of business').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(/These stay unfinished: .*1 till still open/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Start close of business', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(mainText(page, 'Closing', { exact: true })).toBeVisible();
    await page.goto(request);
    await expect(mainText(page, 'Day ended', { exact: true }).first()).toBeVisible();
  });

  test('is approved by whoever asked once the setting is off', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'end-of-day-self-approval');
    await enterAdmin(page, request, { heading: '7 September 2026' });
    await expect(mainText(page, /high-severity event/)).toBeVisible();
    await button(page, 'Approve').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(mainText(page, /their own request/)).toBeVisible();
  });

  test('is listed, the newest day first, and filtered', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'end-of-day-asked');
    await openDay(page);
    await main(page).getByRole('tab', { name: 'Requests' }).click();
    await expect(rowsOf(page, TABLE)).toHaveCount(4);
    await expect(rowsOf(page, TABLE).nth(1)).toContainText('7 Sep 2026');
    await selectMuiOption(page, 'Status', /^Rejected$/);
    await expect(rowsOf(page, TABLE)).toHaveCount(2);
    await expect(page).toHaveURL(/status=REJECTED/);
  });
});

test.describe('leaving something for tomorrow', () => {
  test('lets the day end without each thing that is explained', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'end-of-day-payments');
    await openDay(page);
    const left = main(page).getByRole('region', { name: 'Still to do' });
    await expect(left.getByText('1 statement missing for today')).toBeVisible();
    await expect(left.getByText('1 difference with a statement past the last day')).toBeVisible();
    await left.getByRole('link', { name: 'Open statements' }).click();

    await button(page, /^Leave for tomorrow: .*Main collection account/).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox').fill('The bank sends it tomorrow.');
    await dialog.getByRole('button', { name: 'Leave for tomorrow', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(
      main(page)
        .getByRole('table', { name: 'Accounts today' })
        .getByRole('row', { name: /Main collection account/ }),
    ).toContainText('Left for tomorrow');
    // The filter brings one account up, however many the institution has.
    await selectMuiOption(page, 'Account', /Main collection account/);
    await expect(page).toHaveURL(/settlement_account_id=/);
    await expect(rowsOf(page, 'Accounts today')).toHaveCount(2);

    await page.goto(`/payments/differences/${DIFFERENCE_IDS.file}`);
    await expect(main(page).getByRole('region', { name: 'It holds the day open' })).toBeVisible();
    await button(page, /^Leave for tomorrow/).click();
    await dialog.getByRole('textbox').fill('The bank answers tomorrow.');
    await dialog.getByRole('button', { name: 'Leave for tomorrow', exact: true }).click();
    await expect(main(page).getByRole('region', { name: 'Left for tomorrow' })).toContainText(
      'The bank answers tomorrow.',
    );

    await page.goto(LEFT);
    await expect(rowsOf(page, 'Left for the next day')).toHaveCount(4);
    await page.goto(DAY);
    await expect(left.getByText(/statement/)).toHaveCount(0);
  });

  test('is not offered to a reader who may only look', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'end-of-day-payments-view-only');
    await enterAdmin(page, '/payments/statements', { heading: 'Statements' });
    await expect(button(page, /^Leave for tomorrow/)).toHaveCount(0);
    await page.goto(`/payments/differences/${DIFFERENCE_IDS.file}`);
    await expect(main(page).getByRole('region', { name: 'It holds the day open' })).toBeVisible();
    await expect(button(page, /^Leave for tomorrow/)).toHaveCount(0);
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`the end of a day is accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'end-of-day-asked');
    await applyA11yCase(page, a11yCase);
    await openDay(page);
    await expectA11yCaseApplied(page, a11yCase);
    await expectNoSeriousOrCriticalViolations(page);
    await page.goto(REQUESTS);
    await expect(rowsOf(page, TABLE)).toHaveCount(4);
    await expectNoSeriousOrCriticalViolations(page);
    await page.goto(request);
    await expect(heading(page, '7 September 2026')).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
  });

  test(`what is left for tomorrow is accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'end-of-day-payments');
    await applyA11yCase(page, a11yCase);
    await enterAdmin(page, LEFT, { heading: 'Statements' });
    await expectA11yCaseApplied(page, a11yCase);
    await expect(rowsOf(page, 'Left for the next day')).toHaveCount(2);
    await expectNoSeriousOrCriticalViolations(page);
    await page.goto(`/payments/differences/${DIFFERENCE_IDS.file}`);
    await expect(main(page).getByRole('region', { name: 'It holds the day open' })).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
  });
}
