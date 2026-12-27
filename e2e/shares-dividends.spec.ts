import { expect, test, type Page } from '@playwright/test';
import { DIVIDEND_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const LIST = '/shares/dividends';
const CURRENT = `${LIST}/${DIVIDEND_IDS.current}`;
const TITLE = 'Year to 31 Dec 2025';
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const confirm = (page: Page, name: string) =>
  dialog(page).getByRole('button', { name, exact: true });
const table = (page: Page, name: string) => main(page).getByRole('table', { name, exact: true });
const status = (page: Page, value: string) => main(page).getByText(value, { exact: true }).first();

test.describe('dividends', () => {
  test('lists them, and narrows to a status', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'dividends-reader');
    await enterAdmin(page, LIST, { heading: 'Dividends' });
    const rows = table(page, 'Dividends').getByRole('row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toContainText(TITLE);
    await expect(rows.nth(1)).toContainText(/KES\s10,000\.00.*KES\s7,475\.00/);
    await expect(main(page).getByRole('link', { name: 'Declare dividend' })).toHaveCount(0);
    await main(page).getByRole('combobox', { name: 'Status' }).click();
    await page.getByRole('option', { name: 'Posted', exact: true }).click();
    await expect(rows).toHaveCount(2);
  });

  test('declares one from a surplus, and submits it once nothing is missing', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'dividends-to-declare');
    await enterAdmin(page, `${LIST}/new`, { heading: 'Declare dividend' });
    const ordinary = main(page).getByRole('textbox', { name: /^Rate for Ordinary/ });
    await button(page, 'Declare dividend').click();
    await expect(mainText(page, 'Enter a rate above 0 for at least one product.')).toBeVisible();
    await ordinary.fill('12.5');
    await button(page, 'Declare dividend').click();

    // The figures come from a job, so the page follows it.
    await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
    const before = main(page).getByRole('list', { name: 'Before submitting' });
    await expect(before.getByRole('listitem').first()).toContainText('Done.', { timeout: 15_000 });
    await expect(button(page, 'Submit for approval')).toHaveCount(0);

    await before.getByRole('link', { name: 'Attach file' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Proof of capital' })).toBeVisible();
    await main(page)
      .locator('input[type=file]')
      .setInputFiles({
        name: 'capital.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4'),
      });
    await button(page, 'Attach file').click();

    await button(page, 'Submit for approval').click();
    await confirm(page, 'Submit').click();
    await expect(dialog(page)).toContainText('regulator');
    await dialog(page)
      .getByRole('textbox', { name: 'Regulator’s approval reference' })
      .fill('SASRA/DIV/2026/020');
    await confirm(page, 'Submit').click();
    await expect(status(page, 'Pending approval')).toBeVisible();
    await expect(mainText(page, 'SASRA/DIV/2026/020')).toBeVisible();
    await expect(button(page, 'Withdraw')).toBeVisible();
  });

  test('asks for many rates in steps, and sends them together', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'dividends-many-products');
    await enterAdmin(page, `${LIST}/new`, { heading: 'Declare dividend' });
    const step = (name: string) => page.getByRole('heading', { level: 2, name, exact: true });
    const rates = main(page).getByRole('textbox', { name: /^Rate for/ });
    await expect(step('Surplus')).toBeVisible();
    await button(page, 'Continue').click();
    await expect(step('Rates, part 1')).toBeVisible();
    await expect(rates).toHaveCount(8);
    await button(page, 'Continue').click();
    await expect(step('Rates, part 2')).toBeVisible();
    await expect(rates).toHaveCount(4);
    await button(page, 'Declare dividend').click();
    await expect(mainText(page, 'Enter a rate above 0 for at least one product.')).toBeVisible();
    await button(page, 'Back').click();
    await main(page)
      .getByRole('textbox', { name: /^Rate for Ordinary/ })
      .fill('12.5');
    await button(page, 'Continue').click();
    await rates.last().fill('3');
    await button(page, 'Declare dividend').click();

    await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
    await expect(mainText(page, /12\.5%/).first()).toBeVisible();
    await expect(mainText(page, /^3%$|: 3%| 3%/).first()).toBeVisible();
  });

  test('says when the rates come to more than was set aside', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'dividends-draft');
    await enterAdmin(page, CURRENT, { heading: TITLE });
    await main(page).getByRole('link', { name: 'Change rates' }).click();
    const ordinary = main(page).getByRole('textbox', { name: /^Rate for Ordinary/ });
    await expect(ordinary).toHaveValue('12.5');
    await ordinary.fill('50');
    await button(page, 'Save rates').click();
    await expect(mainText(page, /too much\. Lower the rates\./)).toBeVisible({ timeout: 15_000 });
  });

  test('shows the approver what it costs, and posts it', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'dividends-pending');
    await enterAdmin(page, CURRENT, { heading: TITLE });
    await expect(mainText(page, /^KES\s373\.75 \(5%\)$/)).toBeVisible();
    await expect(table(page, 'Dividend by account').getByRole('row')).toHaveCount(5);
    await button(page, 'Approve').click();
    await expect(dialog(page)).toContainText(/KES\s373\.75 of it is tax/);
    await confirm(page, 'Approve and post').click();
    await expect(status(page, 'Posted')).toBeVisible({ timeout: 15_000 });
    await expect(button(page, 'Pay out')).toBeVisible();
    // Whoever approved it never reverses it.
    await expect(button(page, 'Reverse dividend')).toHaveCount(0);
  });

  test('returns one with what needs to change', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'dividends-pending');
    await enterAdmin(page, CURRENT, { heading: TITLE });
    await button(page, 'Return').click();
    await dialog(page)
      .getByRole('textbox', { name: /What needs to change/ })
      .fill('Lower the savers rate');
    await confirm(page, 'Return').click();
    await expect(mainText(page, 'Returned: Lower the savers rate')).toBeVisible();
  });

  test('keeps its maker from approving it unless the setting is off', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'dividends-own');
    await enterAdmin(page, CURRENT, { heading: TITLE });
    await expect(button(page, 'Withdraw')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
  });

  test('lets its maker approve when the setting is off', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'dividends-own-approval');
    await enterAdmin(page, CURRENT, { heading: TITLE });
    await expect(mainText(page, /high-severity/)).toBeVisible();
    await expect(button(page, 'Approve')).toBeVisible();
  });

  test('offers no approval while the pack states no tax', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'dividends-no-tax');
    await enterAdmin(page, CURRENT, { heading: TITLE });
    await expect(mainText(page, 'Not in the regulatory pack yet')).toBeVisible();
    await expect(button(page, 'Return')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
  });

  test('pays out, and says who is still owed', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'dividends-posted');
    await enterAdmin(page, CURRENT, { heading: TITLE });
    await button(page, 'Pay out').click();
    await confirm(page, 'Pay out').click();
    await expect(button(page, 'Pay what is still owed')).toBeVisible({ timeout: 15_000 });
    await expect(mainText(page, 'Still owed to members')).toBeVisible();
    await main(page).getByRole('combobox', { name: 'Paid as' }).click();
    await page.getByRole('option', { name: 'Unpaid shares, the rest owed' }).click();
    await expect(table(page, 'Dividend by account').getByRole('row')).toHaveCount(2);
  });

  test('reverses one nobody was paid from', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'dividends-posted');
    await enterAdmin(page, CURRENT, { heading: TITLE });
    await main(page)
      .getByRole('button', { name: /^More actions/ })
      .click();
    await page.getByRole('menuitem', { name: 'Reverse dividend' }).click();
    const reversal = page.getByRole('alertdialog');
    await reversal
      .getByRole('textbox', { name: /Reason for reversing/ })
      .fill('The rates were wrong');
    await reversal.getByRole('button', { name: 'Reverse dividend' }).click();
    await expect(status(page, 'Reversed')).toBeVisible();
    await expect(mainText(page, 'The rates were wrong')).toBeVisible();
  });
});

test.describe('dividends: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'dividends-draft');
      await applyA11yCase(page, a11yCase);
      await enterAdmin(page, LIST, { heading: 'Dividends' });
      await expect(table(page, 'Dividends')).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(CURRENT);
      await expect(table(page, 'Dividend by account')).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(`${CURRENT}/rates`);
      await expect(button(page, 'Save rates')).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
