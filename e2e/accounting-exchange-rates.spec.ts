import { expect, test, type Page } from '@playwright/test';
import { EXCHANGE_RATE_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  notFoundHeading,
  rowsOf,
  statusChip,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

// Reference exchange rates in the browser, against the e2e fake API. Each test mints its own run.
// The seed (scenarios.mts, `exchangeRateSeeds`) holds 25 rates; the business date is 07-09-2026 and
// the functional currency KES.

const RATES = '/accounting/exchange-rates';
const HEADING = 'Exchange rates';
const TABLE = 'Exchange rates';
const NEW_HEADING = 'Propose exchange rates';
const PENDING_TABLE = 'Waiting for approval';

const USD_APPROVED = `${RATES}/${EXCHANGE_RATE_IDS.usdApproved}`;
const USD_CORRECTION = `${RATES}/${EXCHANGE_RATE_IDS.usdCorrection}`;
const USD_PENDING = `${RATES}/${EXCHANGE_RATE_IDS.usdPending}`;
const EUR_PENDING = `${RATES}/${EXCHANGE_RATE_IDS.eurPending}`;
const SEPT_4 = 'USD daily rate for 4 Sep 2026';
const SEPT_7 = 'USD daily rate for 7 Sep 2026';

const enter = (page: Page, pathname: string, heading: string) =>
  enterAdmin(page, pathname, { heading, branch: null });
const visit = async (page: Page, pathname: string, heading: string) => {
  await page.goto(pathname);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
};
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const table = (page: Page, name = TABLE) => main(page).getByRole('table', { name, exact: true });
// A reason dialog is an alertdialog; a confirm dialog is a dialog.
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

const field = (page: Page, name: string) => main(page).getByRole('textbox', { name, exact: true });
const dateField = (page: Page, number: number) =>
  main(page).getByLabel(new RegExp(`^Date ${number}`));

test.describe('exchange rates: list', () => {
  test('pages and filters through the URL, always with the direction', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'exchange-rates-as-reader');
    await enter(page, RATES, HEADING);
    await expect(rowsOf(page, TABLE)).toHaveCount(11);
    await expect(table(page).getByText('151.2 KES per 1 EUR')).toBeVisible();
    await expect(mainText(page, '25 rates')).toBeVisible();
    // A reader with no read of people sees who proposed each one too, and may not propose.
    await expect(table(page).getByText('Ama Accountant').first()).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Propose rates' })).toHaveCount(0);

    await main(page).getByRole('button', { name: 'Next page' }).click();
    await expect(page).toHaveURL(/page=1/);
    await expect(rowsOf(page, TABLE)).toHaveCount(11);

    await selectMuiOption(page, 'Status', /Pending approval/);
    await expect(page).toHaveURL(/status=PENDING/);
    await expect(page).not.toHaveURL(/page=/);
    await expect(rowsOf(page, TABLE)).toHaveCount(4);
    const currency = main(page).getByRole('searchbox', { name: 'Currency' });
    await currency.fill('usd');
    await currency.press('Enter');
    await expect(page).toHaveURL(/currency=usd/i);
    await expect(rowsOf(page, TABLE)).toHaveCount(3);
  });

  test('explains a currency it cannot use and dates the wrong way round', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'exchange-rates-as-reader');
    await enter(page, RATES, HEADING);
    await visit(page, `${RATES}?currency=US&from=2026-09-05&to=2026-09-01`, HEADING);
    await expect(mainText(page, 'Use a three-letter code.')).toBeVisible();
    await expect(
      mainText(page, 'The end date is before the start date, so the dates are ignored.'),
    ).toBeVisible();
    await expect(mainText(page, '25 rates')).toBeVisible();
  });

  test('is in the navigation only for someone who can view rates', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, '/accounting/accounts', 'Chart of accounts');
    await expect(page.getByRole('link', { name: 'Exchange rates' })).toHaveCount(0);
    await visit(page, RATES, HEADING);
    await expect(mainText(page, "You don't have permission")).toBeVisible();
  });
});

test.describe('exchange rates: proposing', () => {
  test('proposes two rates with the keyboard, then shows them waiting', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'exchange-rates-as-proposer');
    await enter(page, RATES, HEADING);
    const propose = main(page).getByRole('link', { name: 'Propose rates' });
    await propose.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: NEW_HEADING })).toBeVisible();

    await field(page, 'Currency 1').fill('gbp');
    await dateField(page, 1).fill('2026-09-07');
    await field(page, 'Rate 1').fill('174.25');
    await expect(mainText(page, 'KES per 1 GBP.')).toBeVisible();
    await button(page, 'Add another rate').focus();
    await page.keyboard.press('Enter');
    // The new row takes the focus and repeats the date.
    await expect(field(page, 'Currency 2')).toBeFocused();
    await expect(dateField(page, 2)).toHaveValue('2026-09-07');
    await page.keyboard.type('ugx');
    await field(page, 'Rate 2').fill('0.0353');
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/exchange-rates\?status=PENDING$/);
    await expect(table(page).getByText('174.25 KES per 1 GBP')).toBeVisible();
    await expect(table(page).getByText('0.0353 KES per 1 UGX')).toBeVisible();
    await expect(table(page).getByText('You', { exact: true }).first()).toBeVisible();
  });

  test('catches a repeated rate and warns about a later date before sending', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'exchange-rates-as-proposer');
    await enter(page, `${RATES}/new`, NEW_HEADING);
    await field(page, 'Currency 1').fill('GBP');
    await dateField(page, 1).fill('2026-09-08');
    await field(page, 'Rate 1').fill('174.25');
    await expect(mainText(page, /This is after today's business date/)).toBeVisible();
    await button(page, 'Add another rate').click();
    await field(page, 'Currency 2').fill('GBP');
    await field(page, 'Rate 2').fill('175');
    await button(page, 'Propose 2 rates').click();
    await expect(
      mainText(page, 'Rate 1 has the same currency, type and date. Keep one of them.'),
    ).toBeVisible();
    await expect(field(page, 'Currency 2')).toBeFocused();
    await button(page, 'Remove rate 2').click();
    // The warning does not block.
    await button(page, 'Propose rate').click();
    await expect(page).toHaveURL(/status=PENDING/);
  });

  test('says a refusal on the row the platform names, and keeps what was typed', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'exchange-rates-as-proposer');
    await enter(page, `${RATES}/new`, NEW_HEADING);
    await field(page, 'Currency 1').fill('GBP');
    await dateField(page, 1).fill('2026-09-07');
    await field(page, 'Rate 1').fill('174.25');
    await button(page, 'Add another rate').click();
    await field(page, 'Currency 2').fill('USD');
    await field(page, 'Rate 2').fill('130');
    await button(page, 'Propose 2 rates').click();
    await expect(
      main(page).getByRole('alert').filter({ hasText: 'None were proposed. Check rate 2.' }),
    ).toBeVisible();
    await expect(field(page, 'Currency 2')).toHaveAccessibleDescription(
      /already has a proposal waiting for approval/,
    );
    await expect(field(page, 'Currency 1')).toHaveAccessibleDescription(/Three letters/);
    await expect(field(page, 'Rate 2')).toHaveValue('130');
  });

  test('before the first rate, the form says functional currency instead of guessing', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'exchange-rates-empty');
    await enter(page, RATES, HEADING);
    await expect(mainText(page, 'No exchange rates yet')).toBeVisible();
    await visit(page, `${RATES}/new`, NEW_HEADING);
    await expect(mainText(page, 'Functional currency per 1 unit of the currency.')).toBeVisible();
    await field(page, 'Currency 1').fill('KES');
    await dateField(page, 1).fill('2026-09-07');
    await field(page, 'Rate 1').fill('1');
    await button(page, 'Propose rate').click();
    await expect(mainText(page, /None were proposed\. Check rate 1/)).toBeVisible();
    await expect(field(page, 'Currency 1')).toHaveAccessibleDescription(
      /This is your functional currency, so it needs no rate/,
    );
  });
});

test.describe('exchange rates: deciding', () => {
  test('approving a correction says what it replaces, and supersedes it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'exchange-rates-as-approver');
    await enter(page, USD_CORRECTION, SEPT_4);
    await button(page, 'Approve').click();
    await expect(
      dialog(page).getByText(/It replaces the approved rate of 129\.5 KES per 1 USD/),
    ).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(statusChip(page, 'Approved')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);

    await main(page).getByRole('link', { name: 'All rates for this day' }).click();
    await expect(rowsOf(page, TABLE)).toHaveCount(3);
    await expect(table(page).getByText('Superseded')).toBeVisible();
    await visit(page, USD_APPROVED, SEPT_4);
    await main(page).getByRole('link', { name: 'The correction' }).click();
    await expect(page).toHaveURL(new RegExp(EXCHANGE_RATE_IDS.usdCorrection));
  });

  test('approves the chosen rates together, leaving out their own', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'exchange-rates-as-both');
    await enter(page, RATES, HEADING);
    // Three wait; the EUR one is their own.
    const choices = table(page).getByRole('checkbox', { name: /^Select (USD|EUR|GBP)/ });
    await expect(choices).toHaveCount(2);
    await table(page).getByRole('checkbox', { name: 'Select all rates you can decide' }).check();
    await expect(mainText(page, '2 rates selected')).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
    await button(page, 'Approve').click();
    await expect(dialog(page).getByText(`${SEPT_7}: 129.75 KES per 1 USD`)).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: '2 exchange rates approved' }),
    ).toBeVisible();
    await expect(table(page).getByRole('checkbox')).toHaveCount(0);
  });

  test('rejects the chosen rates for one reason', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'exchange-rates-as-approver');
    await enter(page, RATES, HEADING);
    await table(page)
      .getByRole('checkbox', { name: `Select ${SEPT_7}` })
      .check();
    await button(page, 'Reject').click();
    await dialog(page).getByRole('textbox', { name: 'Reason for rejecting' }).fill('Wrong day');
    await dialog(page).getByRole('button', { name: 'Reject', exact: true }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: '1 exchange rate rejected' }),
    ).toBeVisible();
    await visit(page, USD_PENDING, SEPT_7);
    await expect(mainText(page, 'Wrong day')).toBeVisible();
  });

  test('someone other than its approver revokes a rate, with a reason', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'exchange-rates-as-both');
    await enter(page, USD_APPROVED, SEPT_4);
    await button(page, 'Revoke').click();
    await dialog(page).getByRole('textbox', { name: 'Reason for revoking' }).fill('Wrong table');
    await dialog(page).getByRole('button', { name: 'Revoke', exact: true }).click();
    await expect(statusChip(page, 'Revoked')).toBeVisible();
    await expect(mainText(page, 'Wrong table')).toBeVisible();
    await expect(button(page, 'Revoke')).toHaveCount(0);
  });

  test('rejects with a reason that stays on the record', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'exchange-rates-as-approver');
    await enter(page, USD_PENDING, SEPT_7);
    await button(page, 'Reject').click();
    await dialog(page).getByRole('textbox', { name: 'Reason for rejecting' }).fill('Wrong day');
    await dialog(page).getByRole('button', { name: 'Reject', exact: true }).click();
    await expect(statusChip(page, 'Rejected')).toBeVisible();
    await expect(mainText(page, 'Wrong day')).toBeVisible();
  });

  test('a proposer cannot decide their own rate, but can withdraw it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'exchange-rates-as-both');
    await enter(page, EUR_PENDING, 'EUR daily rate for 7 Sep 2026');
    await expect(
      mainText(page, 'You proposed this rate, so someone else must approve or reject it.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Reject', exact: true })).toHaveCount(0);
    await button(page, 'Withdraw').click();
    await dialog(page).getByRole('button', { name: 'Withdraw', exact: true }).click();
    await expect(statusChip(page, 'Withdrawn')).toBeVisible();
  });

  test('an approved rate offers a correction with its day filled in', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'exchange-rates-as-proposer');
    await enter(page, USD_APPROVED, SEPT_4);
    await expect(mainText(page, /^This is the rate in force/)).toBeVisible();
    await main(page).getByRole('link', { name: 'Propose a correction' }).click();
    await expect(page.getByRole('heading', { level: 1, name: NEW_HEADING })).toBeVisible();
    await expect(field(page, 'Currency 1')).toHaveValue('USD');
    await expect(dateField(page, 1)).toHaveValue('2026-09-04');
  });

  test('an unknown rate is not found', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'exchange-rates-as-reader');
    await enter(page, RATES, HEADING);
    await page.goto(`${RATES}/00000000-0000-4000-8000-000000000000`);
    await expect(notFoundHeading(page)).toBeVisible();
  });
});

test('pending rates join the accounting approvals', async ({ context, page }, testInfo) => {
  await authenticate(context, testInfo, 'exchange-rates-as-approver');
  await enter(page, '/accounting/approvals', 'Approvals');
  await selectMuiOption(page, 'Kind', /^Exchange rate$/);
  await expect(rowsOf(page, PENDING_TABLE)).toHaveCount(4);
  await table(page, PENDING_TABLE).getByRole('link', { name: 'USD DAILY 07-09-2026' }).click();
  await expect(page.getByRole('heading', { level: 1, name: SEPT_7 })).toBeVisible();
  await expect(button(page, 'Approve')).toBeEnabled();
});

test.describe('exchange rates: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`list, form, record and approvals (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'exchange-rates-as-both');
      await applyA11yCase(page, a11yCase);
      const check = async () => {
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      };
      await enter(page, RATES, HEADING);
      await check();
      await visit(page, `${RATES}/new`, NEW_HEADING);
      await dateField(page, 1).fill('2026-09-08');
      await button(page, 'Add another rate').click();
      await button(page, 'Propose 2 rates').click();
      await expect(field(page, 'Currency 1')).toHaveAttribute('aria-invalid', 'true');
      await check();
      await visit(page, EUR_PENDING, 'EUR daily rate for 7 Sep 2026');
      await check();
      await visit(page, '/accounting/approvals', 'Approvals');
      await expect(table(page, PENDING_TABLE)).toBeVisible();
      await check();
    });
  }
});
