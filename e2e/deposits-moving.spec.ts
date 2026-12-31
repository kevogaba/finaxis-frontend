import { expect, test, type Page } from '@playwright/test';
import { DEPOSIT_ACCOUNT_IDS, WITHDRAWAL_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const SCENARIO = 'deposit-transfers';
const account = (id: string) => `/deposits/accounts/savings/${id}`;
const SAVINGS = account(DEPOSIT_ACCOUNT_IDS.savings);
const COMPANY = account(WITHDRAWAL_IDS.companyAccount);
const main = (page: Page) => page.getByRole('main');
const question = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });
const amountField = (page: Page) => main(page).getByRole('textbox', { name: 'Amount (KES)' });
const choose = async (page: Page, field: string, option: string | RegExp) => {
  await main(page).getByRole('combobox', { name: field }).click();
  await page.getByRole('option', { name: option }).click();
};

test.describe('moving savings', () => {
  test('moves money to the member’s deposits after a last question', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, SAVINGS, { heading: 'S-GF-000001-ORDINARY' });
    await main(page).getByRole('link', { name: 'Move money' }).click();
    await expect(heading(page, 'Move money')).toBeVisible();
    await choose(page, 'Move it to', /D-GF-000001-DEPOSITS/);
    await expect(mainText(page, /can’t be taken out again/)).toBeVisible();
    await amountField(page).fill('30000');
    await main(page).getByRole('button', { name: 'Move money' }).click();
    await expect(mainText(page, /^No more than KES\s23,500\.00 can leave/)).toBeVisible();
    await expect(question(page)).toHaveCount(0);

    await amountField(page).fill('4000');
    await main(page).getByRole('button', { name: 'Move money' }).click();
    await expect(question(page)).toContainText('D-GF-000001-DEPOSITS');
    await question(page).getByRole('button', { name: 'Go back' }).click();
    await expect(question(page)).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Move money' }).click();
    await question(page).getByRole('button', { name: 'Move it' }).click();

    await expect(heading(page, 'S-GF-000001-ORDINARY')).toBeVisible();
    await expect(mainText(page, 'Moved out').first()).toBeVisible();
    await expect(mainText(page, /^KES\s20,000\.00$/).first()).toBeVisible();
  });

  test('names another member before their account is paid', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, `${COMPANY}/move`, { heading: 'Move money' });
    await choose(page, 'Move it to', 'Another member’s savings');
    const number = main(page).getByRole('textbox', { name: 'Their account number' });
    await number.fill('S-NOBODY');
    await amountField(page).fill('1000');
    await main(page).getByRole('checkbox', { name: 'Achieng Sample' }).check();
    await main(page).getByRole('checkbox', { name: 'Daudi Sample' }).check();
    await main(page).getByRole('button', { name: 'Move money' }).click();
    await expect(mainText(page, /No savings account you can view/)).toBeVisible();

    await number.fill('S-GF-000001-ORDINARY');
    await main(page).getByRole('button', { name: 'Move money' }).click();
    await expect(question(page)).toContainText('of Achieng Sample');
    await question(page).getByRole('button', { name: 'Move it' }).click();
    await expect(mainText(page, /^KES\s79,000\.00$/).first()).toBeVisible();
  });

  test('offers only the member’s own accounts where the law says so', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-transfers-limited');
    await enterAdmin(page, `${SAVINGS}/move`, { heading: 'Move money' });
    await main(page).getByRole('combobox', { name: 'Move it to' }).click();
    await expect(page.getByRole('option', { name: /D-GF-000001-DEPOSITS/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /Another member/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.goto(`${COMPANY}/move`);
    await expect(mainText(page, 'There is no other account to move money to')).toBeVisible();
  });
});

test.describe('paying what a member owes', () => {
  test('pays it from their savings', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, SAVINGS, { heading: 'S-GF-000001-ORDINARY' });
    await main(page)
      .getByRole('button', { name: /More actions/ })
      .click();
    await page.getByRole('menuitem', { name: 'Pay what the member owes' }).click();
    const owed = main(page).getByRole('table', { name: 'What they owe' });
    await expect(owed).toContainText('Ordinary shares');
    await choose(page, 'What to pay', 'Shares');
    await amountField(page).fill('2000');
    await main(page).getByRole('button', { name: 'Pay it' }).click();
    await question(page).getByRole('button', { name: 'Pay it' }).click();
    await expect(mainText(page, /more than the member owes/).first()).toBeVisible();

    await page.goto(`${SAVINGS}/pay-owed`);
    await choose(page, 'What to pay', 'Shares');
    await amountField(page).fill('1500');
    await main(page).getByRole('button', { name: 'Pay it' }).click();
    await question(page).getByRole('button', { name: 'Pay it' }).click();
    await expect(heading(page, 'S-GF-000001-ORDINARY')).toBeVisible();
    await expect(mainText(page, /^KES\s22,500\.00$/).first()).toBeVisible();
  });

  test('says so when the reader can’t see what is owed', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-transfers-limited');
    await enterAdmin(page, `${SAVINGS}/pay-owed`, { heading: 'Pay what the member owes' });
    await expect(mainText(page, 'You can’t see what the member owes')).toBeVisible();
    await expect(amountField(page)).toBeVisible();
  });

  test('is refused without the permission to move money', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-withdrawals');
    await enterAdmin(page, SAVINGS, { heading: 'S-GF-000001-ORDINARY' });
    await expect(main(page).getByRole('link', { name: 'Move money' })).toHaveCount(0);
    for (const [path, refusal] of [
      ['move', /doesn't let you move money/],
      ['pay-owed', /doesn't let you pay from savings/],
    ] as const) {
      await page.goto(`${SAVINGS}/${path}`);
      await expect(mainText(page, refusal)).toBeVisible();
    }
  });
});

test.describe('moving savings: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, SCENARIO);
      await applyA11yCase(page, a11yCase);
      await enterAdmin(page, `${SAVINGS}/pay-owed`, { heading: 'Pay what the member owes' });
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(`${COMPANY}/move`);
      await choose(page, 'Move it to', 'Another member’s savings');
      await expect(main(page).getByRole('group', { name: 'Who signed' })).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(`${SAVINGS}/move`);
      await choose(page, 'Move it to', /D-GF-000001-DEPOSITS/);
      await amountField(page).fill('1000');
      await main(page).getByRole('button', { name: 'Move money' }).click();
      await expect(question(page)).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
