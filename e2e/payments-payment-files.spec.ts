import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { PAYMENT_FILE_IDS, PAYOUT_IDS } from './fake-api/scenarios.mts';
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

const PATH = '/payments/payment-files';
const file = (key: keyof typeof PAYMENT_FILE_IDS) => `${PATH}/${PAYMENT_FILE_IDS[key]}`;
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const confirm = (page: Page, name: string) =>
  page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
const heading = (page: Page, name: RegExp) => page.getByRole('heading', { level: 1, name });

test.describe('payment files', () => {
  test('are listed with how they stand', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payment-files');
    await enterAdmin(page, '/payments/payouts', { heading: 'Paying members' });
    await page.getByRole('tab', { name: 'Payment files' }).click();
    await expect(rowsOf(page, 'Payment files')).toHaveCount(5);
    await expect(rowsOf(page, 'Payment files').nth(1)).toContainText('Main collection account');
    await selectMuiOption(page, 'Status', /^Rejected$/);
    await expect(rowsOf(page, 'Payment files')).toHaveCount(2);
    await page.goto(file('rejected'));
    await expect(mainText(page, 'Daudi asked us to wait a day.')).toBeVisible();
    await expect(mainText(page, /Its payouts wait again/)).toBeVisible();
  });

  test('are made of the payouts somebody ticks', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payment-files');
    await enterAdmin(page, PATH, { heading: 'Paying members' });
    await main(page).getByRole('link', { name: 'Make a payment file' }).click();
    await expect(mainText(page, 'Choose the account that pays')).toBeVisible();
    await selectMuiOption(page, 'Pay from', /^Main collection account$/);
    await expect(rowsOf(page, 'Waiting payouts')).toHaveCount(6);
    // Two are in a file that waits, so three can be ticked, and the box for all of them.
    await expect(main(page).getByRole('checkbox')).toHaveCount(4);
    await main(page).getByRole('checkbox', { name: 'Tick payout P00000101' }).check();
    await expect(mainText(page, /1 payout ticked, .*5,120\.00/)).toBeVisible();
    // Another account shows other payouts, so what is ticked would be lost: it asks first.
    await selectMuiOption(page, 'Pay from', /^Choose an account$/);
    await expect(page.getByRole('alertdialog')).toContainText('been saved');
    await page.getByRole('button', { name: 'Stay on this page' }).click();
    await expect(mainText(page, /1 payout ticked/)).toBeVisible();
    await main(page).getByRole('checkbox', { name: 'Tick every payout on this page' }).check();
    await expect(mainText(page, /3 payouts ticked/)).toBeVisible();
    await button(page, 'Pay the ticked ones').click();
    await confirm(page, 'Make the payment file');
    // Farida has no approved account.
    await expect(page.getByRole('dialog').getByText(/^No file was made/)).toBeVisible();
    await confirm(page, 'Cancel');
    await main(page)
      .getByRole('row', { name: /900\.00/ })
      .getByRole('checkbox')
      .uncheck();
    await button(page, 'Pay the ticked ones').click();
    await confirm(page, 'Make the payment file');
    await expect(heading(page, /7,120\.00/)).toBeVisible();
    await expect(mainText(page, /^2 payouts · Main collection account$/)).toBeVisible();
    await expect(rowsOf(page, 'Payouts')).toHaveCount(3);
    await expect(button(page, 'Withdraw')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
  });

  test('are made of everything that can be paid', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payment-files');
    await enterAdmin(page, `${PATH}/new`, { heading: 'Make a payment file' });
    await selectMuiOption(page, 'Pay from', /^Main collection account$/);
    await button(page, 'Pay everything that waits').click();
    await expect(page.getByRole('dialog')).toContainText(
      'Members without an approved account are left out.',
    );
    await confirm(page, 'Make the payment file');
    await expect(heading(page, /7,120\.00/)).toBeVisible();
  });

  test('are approved by a second person, made once and settled', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payment-files');
    await enterAdmin(page, file('pending'), { heading: /2,150\.00/ });
    await button(page, 'Approve').click();
    await confirm(page, 'Approve');
    await expect(mainText(page, '2 of 2 payouts')).toBeVisible();
    await button(page, 'Make the file').click();
    await confirm(page, 'Make the file');
    await expect(mainText(page, '0 paid · 0 failed · 2 not known yet')).toBeVisible();
    const downloading = page.waitForEvent('download');
    await button(page, 'Download the payment file').click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/^payment-file-.+\.csv$/);
    expect(await readFile(await download.path(), 'utf8')).toContain('1200.00');
    await button(page, 'All the rest were paid').click();
    await confirm(page, 'All the rest were paid');
    await expect(mainText(page, '2 paid · 0 failed · 0 not known yet')).toBeVisible();
    await expect(button(page, 'All the rest were paid')).toHaveCount(0);
    await expect(button(page, 'Download the payment file')).toBeVisible();
  });

  test('that are rejected let their payouts go', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payment-files');
    await enterAdmin(page, file('pending'), { heading: /2,150\.00/ });
    await button(page, 'Reject').click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('textbox').fill('Paid from the wrong account');
    await dialog.getByRole('button', { name: 'Reject' }).click();
    await expect(mainText(page, 'Paid from the wrong account')).toBeVisible();
    await expect(mainText(page, /Its payouts wait again/)).toBeVisible();
  });

  test('wait until every payout is booked', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payment-files');
    await enterAdmin(page, file('booking'), { heading: /710\.00/ });
    await expect(mainText(page, '1 of 2 payouts')).toBeVisible();
    await expect(mainText(page, /being booked in the accounts/)).toBeVisible();
    await expect(button(page, 'Make the file')).toHaveCount(0);
    await page.goto(`/payments/payouts/${PAYOUT_IDS.sent}`);
    await main(page).getByRole('link', { name: 'Open its file' }).click();
    await expect(heading(page, /3,760\.00/)).toBeVisible();
    await expect(mainText(page, '0 paid · 1 failed · 1 not known yet')).toBeVisible();
  });

  test('are approved by who made them only where the institution allows it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payment-files-self-approval');
    await enterAdmin(page, file('pending'), { heading: /2,150\.00/ });
    await button(page, 'Approve').click();
    await confirm(page, 'Approve');
    await expect(mainText(page, /lets one person do both/)).toBeVisible();
  });

  test('are only withdrawn by who made them otherwise', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payment-files-own');
    await enterAdmin(page, file('pending'), { heading: /2,150\.00/ });
    await expect(button(page, 'Approve')).toHaveCount(0);
    await button(page, 'Withdraw').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Withdraw' }).click();
    await expect(mainText(page, /Its payouts wait again/)).toBeVisible();
  });

  test('are only read without the permissions', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payment-files-view-only');
    await enterAdmin(page, PATH, { heading: 'Paying members' });
    await expect(main(page).getByRole('link', { name: 'Make a payment file' })).toHaveCount(0);
    await page.goto(file('made'));
    await expect(heading(page, /3,760\.00/)).toBeVisible();
    await expect(button(page, 'Download the payment file')).toHaveCount(0);
    await expect(button(page, 'All the rest were paid')).toHaveCount(0);
    await page.goto(`${PATH}/new`);
    await expect(mainText(page, "You can't make a payment file")).toBeVisible();
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`payment files are accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'payment-files');
    await enterAdmin(page, PATH, { heading: 'Paying members' });
    await expectA11yCaseApplied(page, a11yCase);
    await expect(rowsOf(page, 'Payment files')).toHaveCount(5);
    await expectNoSeriousOrCriticalViolations(page);
    await page.goto(file('made'));
    await expect(button(page, 'Download the payment file')).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
    await page.goto(`${PATH}/new`);
    await selectMuiOption(page, 'Pay from', /^Main collection account$/);
    await expect(rowsOf(page, 'Waiting payouts')).toHaveCount(6);
    await main(page).getByRole('checkbox', { name: 'Tick payout P00000101' }).check();
    await expectNoSeriousOrCriticalViolations(page);
  });
}
