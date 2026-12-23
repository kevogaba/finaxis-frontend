import { expect, test, type Page } from '@playwright/test';
import { glAccountSeedId } from './fake-api/routes/gl-accounts.mts';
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
import { authenticate } from './support/auth';

// Reporting lines in the browser, against the e2e fake API. Account 1000-1.2 holds a cash flow line
// and a return line that is no longer in force; the pack requires a cash flow line.

const RECORD = `/accounting/accounts/${glAccountSeedId(4)}`;
const EDIT = `${RECORD}/reporting-lines`;
const UNCLASSIFIED = '/accounting/accounts/unclassified';
const main = (page: Page) => page.getByRole('main');
const enter = (page: Page, pathname: string, heading: string) =>
  enterAdmin(page, pathname, { heading, branch: null });

test.describe('reporting lines', () => {
  test('changes an account’s lines, and keeps the required one', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'classification-as-accountant');
    await enter(page, RECORD, 'Assets account 1.2');
    const card = main(page).getByRole('region', { name: 'Reporting lines' });
    await expect(card).toContainText('CF_CASH · Cash and bank balances');
    await expect(card).toContainText('No longer in force');
    await headerMenuItem(page, 'Assets account 1.2', 'Reporting lines');

    await expect(page.getByRole('heading', { level: 1, name: 'Reporting lines' })).toBeVisible();
    const cashFlow = main(page).getByRole('combobox', { name: 'Cash flow statement' });
    await expect(cashFlow).toHaveValue('CF_CASH · Cash and bank balances');
    // An asset takes no equity line.
    await expect(main(page).getByRole('combobox')).toHaveCount(2);

    await cashFlow.click();
    await cashFlow.press('Escape');
    await cashFlow.fill('');
    await main(page).getByRole('button', { name: 'Save reporting lines' }).click();
    await expect(main(page).getByRole('alert')).toContainText('marked as required');

    await cashFlow.fill('loans');
    await page.getByRole('option', { name: 'CF_LOANS · Change in member loans' }).click();
    const form = main(page).getByRole('combobox', { name: 'Regulatory return MSP2_05' });
    await form.fill('A_20');
    await page.getByRole('option', { name: 'A_20 · Balances with banks' }).click();
    await main(page).getByRole('button', { name: 'Save reporting lines' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Assets account 1.2' })).toBeVisible();
    await expect(card).toContainText('CF_LOANS · Change in member loans');
    await expect(card).toContainText('A_20 · Balances with banks');
    await expect(card).not.toContainText('No longer in force');
  });

  test('lists the accounts without a line', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'classification-as-accountant');
    await enter(page, '/accounting/accounts', 'Chart of accounts');
    await main(page).getByRole('tab', { name: 'Unclassified accounts' }).click();
    const table = main(page).getByRole('table', { name: 'Unclassified accounts' });
    await expect(rowsOf(page, 'Unclassified accounts').nth(1)).toContainText('Cash flow statement');
    await expect(table).not.toContainText('1000-1.2');

    await page.goto(`${UNCLASSIFIED}?scheme=RETURN_LINE`);
    await expect(table).toContainText('1000-1.2');
    await expect(rowsOf(page, 'Unclassified accounts').nth(1)).toContainText('Regulatory return');
    await table.getByRole('link', { name: /^1000-1\.2/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Assets account 1.2' })).toBeVisible();
  });

  test('says when an account can’t be approved without a line', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'classification-as-approver');
    // A pending income account: this scenario's pack requires a return line as well.
    await enter(page, `/accounting/accounts/${glAccountSeedId(33)}`, 'Income account 1.1');
    const card = main(page).getByRole('region', { name: 'Reporting lines' });
    await expect(card).toContainText(
      'Your regulatory pack requires a line here: Regulatory return.',
    );
    await expect(card.getByRole('link')).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Approve' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(dialog.getByRole('alert')).toContainText('requires reporting lines');
  });

  test('says when the regulatory pack has no lines', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, UNCLASSIFIED, 'Chart of accounts');
    await expect(mainText(page, 'Your regulatory pack requires no reporting lines')).toBeVisible();
    await page.goto(EDIT);
    await expect(mainText(page, 'No reporting lines to choose from')).toBeVisible();
  });

  for (const testCase of A11Y_CASES) {
    test(`has no serious accessibility violation (${testCase.colorScheme}, ${testCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, testCase);
      await authenticate(context, testInfo, 'classification-as-accountant');
      await enter(page, UNCLASSIFIED, 'Chart of accounts');
      await expectA11yCaseApplied(page, testCase);
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(EDIT);
      await expect(main(page).getByRole('combobox', { name: 'Cash flow statement' })).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
