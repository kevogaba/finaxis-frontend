import { expect, test, type Page } from '@playwright/test';
import { CYCLE_IDS, EMPLOYER_FILE_IDS } from './fake-api/scenarios.mts';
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

const month = (id: string) => `/payments/check-off/${id}`;
const file = (id: string, cycleId: string = CYCLE_IDS.waiting) => `${month(cycleId)}/files/${id}`;
const CURRENT = file(EMPLOYER_FILE_IDS.current);
const JOIN = `${CURRENT}/payment`;
const MONTH = 'Sample Tea Factory, September 2026';
const FILE = 'What Sample Tea Factory deducted';
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name });
const link = (page: Page, name: string | RegExp) => main(page).getByRole('link', { name });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const figure = (page: Page, name: string) => main(page).getByRole('group', { name });
const choose = async (page: Page, name: string, option: RegExp) => {
  await main(page).getByRole('combobox', { name }).click();
  await page.getByRole('option', { name: option }).click();
};
const csv = (...lines: string[]) => ({
  name: 'september.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from(['Payroll no,Deducted,Remark', ...lines, ''].join('\r\n')),
});

test.describe('what an employer deducted', () => {
  test('imports a file and compares it with the list', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'check-off');
    await enterAdmin(page, month(CYCLE_IDS.waiting), { heading: MONTH });
    await link(page, 'Import what they deducted').click();
    await expect(heading(page, 'Import what they deducted')).toBeVisible();
    await button(page, 'Import').click();
    await expect(mainText(page, 'Choose the file the employer sent.')).toBeVisible();
    await main(page).getByLabel(/^File/).setInputFiles(csv('TF/00102,3500', 'TF/00991,800'));
    await button(page, 'Import').click();
    await expect(heading(page, FILE)).toBeVisible();
    // The page follows the file until it is read.
    await expect(mainText(page, 'Waiting for the payment')).toBeVisible({ timeout: 15_000 });
    await expect(figure(page, 'Their file says')).toContainText('KES 4,300.00');
    await expect(rowsOf(page, 'Our list against their file').nth(2)).toContainText('Not deducted');
    await expect(rowsOf(page, 'People')).toHaveCount(4);
    await expect(mainText(page, 'Payroll number TF/00991')).toBeVisible();
    // The month takes no other file, and isn't closed, until this one is finished.
    await link(page, 'Back to the month').click();
    await expect(rowsOf(page, 'Files from the employer')).toHaveCount(2);
    await expect(link(page, 'Import what they deducted')).toHaveCount(0);
    await expect(link(page, 'Make the list again')).toHaveCount(0);
  });

  test('says what is wrong with a file', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'employer-files');
    await enterAdmin(page, file(EMPLOYER_FILE_IDS.refused, CYCLE_IDS.credited), { heading: FILE });
    await expect(rowsOf(page, 'What is wrong')).toHaveCount(3);
    await expect(rowsOf(page, 'What is wrong').nth(1)).toContainText('The amount can’t be read');
  });

  test('filters the people from a result', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'employer-files');
    await enterAdmin(page, CURRENT, { heading: FILE });
    await link(page, 'Deducted less').click();
    await expect(rowsOf(page, 'People')).toHaveCount(2);
    await expect(page).toHaveURL(/result=SHORT/);
    await selectMuiOption(page, 'Paid', /^Not paid$/);
    await expect(mainText(page, 'Nobody matches what you chose.')).toBeVisible();
  });

  test('credits everybody when the payment covers the file', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'employer-files');
    await enterAdmin(page, CURRENT, { heading: FILE });
    await link(page, 'Join to their payment').click();
    await expect(heading(page, 'Join to their payment')).toBeVisible();
    await choose(page, 'Their payment', /5,300\.00/);
    await expect(mainText(page, /This payment covers the whole file/)).toBeVisible();
    await expect(main(page).getByLabel('People not paid')).toHaveCount(0);
    await button(page, 'Credit the members').click();
    await expect(heading(page, FILE)).toBeVisible();
    await expect(mainText(page, 'Members credited')).toBeVisible({ timeout: 15_000 });
    await expect(figure(page, 'They paid')).toContainText('3 of 3 people credited');
    await link(page, /^Receipt of /)
      .first()
      .click();
    await expect(page).toHaveURL(/\/payments\/receipts\//);
  });

  test('says who stays unpaid when the payment is less', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'employer-files');
    await enterAdmin(page, JOIN, { heading: 'Join to their payment' });
    await choose(page, 'Their payment', /4,800\.00/);
    await expect(mainText(page, /They paid KES\s500\.00 less than their file says/)).toBeVisible();
    await button(page, 'Submit for approval').click();
    await expect(
      mainText(page, 'Choose a result above, or list the people whose money didn’t come.'),
    ).toBeVisible();
    await main(page)
      .getByRole('checkbox', { name: /Nobody we know/ })
      .check();
    await button(page, 'Submit for approval').click();
    await expect(mainText(page, /is not what the employer paid/)).toBeVisible();
    await main(page)
      .getByRole('checkbox', { name: /Nobody we know/ })
      .uncheck();
    await main(page).getByLabel('People not paid').fill('TF/00404, 500');
    await button(page, 'Submit for approval').click();
    await expect(mainText(page, /Payroll number TF\/00404 can't be left unpaid/)).toBeVisible();
    await main(page)
      .getByLabel('Or take the list from a file')
      .setInputFiles({
        ...{ name: 'unpaid.csv', mimeType: 'text/csv' },
        buffer: Buffer.from('Payroll no,Amount\nTF/00388,500\n'),
      });
    await expect(main(page).getByLabel('People not paid')).toHaveValue(/TF\/00388,500/);
    await button(page, 'Submit for approval').click();
    await expect(heading(page, FILE)).toBeVisible();
    await expect(mainText(page, 'To decide')).toBeVisible();
    await expect(figure(page, 'Not paid')).toContainText('KES 500.00');
    await expect(button(page, 'Approve and credit')).toHaveCount(0);
  });

  test('approves who stays unpaid', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'employer-files-asked');
    await enterAdmin(page, CURRENT, { heading: FILE });
    await button(page, 'Approve and credit').click();
    const dialog = page.getByRole('dialog', { name: 'Approve and credit?' });
    await expect(dialog).toContainText('KES 500.00 stays unpaid for 1 person');
    await dialog.getByRole('button', { name: 'Approve and credit' }).click();
    await expect(mainText(page, 'Members credited')).toBeVisible({ timeout: 15_000 });
    await expect(figure(page, 'They paid')).toContainText('KES 4,800.00');
  });

  test('rejects with a reason', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'employer-files-asked');
    await enterAdmin(page, CURRENT, { heading: FILE });
    await button(page, 'Reject').click();
    const dialog = page.getByRole('alertdialog', { name: 'Reject who stays unpaid?' });
    await dialog.getByRole('textbox', { name: 'Reason' }).fill('Ask the factory first');
    await dialog.getByRole('button', { name: 'Reject' }).click();
    await expect(mainText(page, 'Ask the factory first')).toBeVisible();
  });

  test('leaves the decision to somebody else, unless one person is enough', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'employer-files-own');
    await enterAdmin(page, CURRENT, { heading: FILE });
    await expect(button(page, 'Approve and credit')).toHaveCount(0);
    await button(page, 'Withdraw').click();
    await page
      .getByRole('alertdialog', { name: 'Withdraw this file?' })
      .getByRole('button', { name: 'Withdraw' })
      .click();
    await expect(mainText(page, 'Withdrawn', { exact: true }).first()).toBeVisible();
  });

  test('lets the person who asked approve where the check is off', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'employer-files-alone');
    await enterAdmin(page, CURRENT, { heading: FILE });
    await expect(button(page, 'Approve and credit')).toBeVisible();
  });

  test('offers nothing to a reader', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'employer-files-view-only');
    await enterAdmin(page, CURRENT, { heading: FILE });
    await expect(link(page, 'Join to their payment')).toHaveCount(0);
    await expect(button(page, 'Withdraw')).toHaveCount(0);
    await page.goto(JOIN);
    await expect(
      mainText(page, "Your role doesn't let you join a file to a payment."),
    ).toBeVisible();
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`employer files are accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'employer-files-asked');
    await applyA11yCase(page, a11yCase);
    await enterAdmin(page, CURRENT, { heading: FILE });
    for (const [path, title] of [
      [month(CYCLE_IDS.credited), 'Sample Tea Factory, August 2026'],
      [CURRENT, FILE],
      [file(EMPLOYER_FILE_IDS.refused, CYCLE_IDS.credited), FILE],
      [`${month(CYCLE_IDS.credited)}/files/new`, 'Import what they deducted'],
    ] as const) {
      await page.goto(path);
      await expect(heading(page, title)).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    }
  });

  test(`joining a payment is accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'employer-files');
    await applyA11yCase(page, a11yCase);
    await enterAdmin(page, JOIN, { heading: 'Join to their payment' });
    await choose(page, 'Their payment', /4,800\.00/);
    await expect(main(page).getByLabel('People not paid')).toBeVisible();
    await expectA11yCaseApplied(page, a11yCase);
    await expectNoSeriousOrCriticalViolations(page);
  });
}
