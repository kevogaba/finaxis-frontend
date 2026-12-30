import { expect, test, type Page } from '@playwright/test';
import { DEPOSIT_ACCOUNT_IDS, INSTRUCTION_IDS, WITHDRAWAL_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const SCENARIO = 'deposit-instructions';
const tab = (id: string) => `/deposits/accounts/savings/${id}/instructions`;
const SAVINGS = tab(DEPOSIT_ACCOUNT_IDS.savings);
const COMPANY = tab(WITHDRAWAL_IDS.companyAccount);
const ACCOUNT = { heading: 'S-GF-000001-ORDINARY' };
const main = (page: Page) => page.getByRole('main');
const question = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });
const field = (page: Page, name: string) => main(page).getByRole('textbox', { name });
const choose = async (page: Page, name: string, option: string | RegExp) => {
  await main(page).getByRole('combobox', { name }).click();
  await page.getByRole('option', { name: option }).click();
};
const press = (page: Page, name: string) =>
  main(page).getByRole('button', { name, exact: true }).click();
const confirm = (page: Page, name: string) =>
  question(page).getByRole('button', { name, exact: true }).click();
const list = (page: Page) => main(page).getByRole('table', { name: 'Standing instructions' });

test.describe('standing instructions', () => {
  test('are recorded in two steps', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, SAVINGS, ACCOUNT);
    await expect(list(page).getByRole('row')).toHaveCount(4);
    await main(page).getByRole('link', { name: 'New instruction' }).click();
    await expect(heading(page, 'New standing instruction')).toBeVisible();

    await press(page, 'Continue');
    await expect(field(page, 'Amount (KES)')).toHaveAttribute('aria-invalid', 'true');
    await field(page, 'Amount (KES)').fill('2500');
    await choose(page, 'To', 'Another account of theirs');
    await choose(page, 'Account', /S-GF-000001-TARGET/);
    await press(page, 'Continue');
    await main(page).getByLabel('First day').fill('2026-10-01');
    await press(page, 'Save instruction');

    await expect(heading(page, ACCOUNT.heading)).toBeVisible();
    await expect(list(page).getByRole('row')).toHaveCount(5);
    await expect(list(page).getByRole('row', { name: /2,500\.00/ })).toContainText('Never');
  });

  test('move all above an amount to what is owed', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, `${SAVINGS}/new`, { heading: 'New standing instruction' });
    await choose(page, 'How much', /above/i);
    await field(page, 'Amount that stays (KES)').fill('10000');
    await choose(page, 'To', 'What they owe');
    await press(page, 'Continue');
    await main(page).getByLabel('First day').fill('2026-09-01');
    await press(page, 'Save instruction');
    await expect(main(page).getByLabel('First day')).toHaveAttribute('aria-invalid', 'true');
    await main(page).getByLabel('First day').fill('2026-10-01');
    await press(page, 'Save instruction');
    await expect(
      list(page).getByRole('row', { name: /^Everything above KES\s10,000\.00 to what they owe/ }),
    ).toBeVisible();
  });

  test('say what became of each day', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, SAVINGS, ACCOUNT);
    await expect(list(page).getByRole('row', { name: /what they owe/ })).toContainText(
      'There wasn’t enough money in the account.',
    );
    await list(page)
      .getByRole('link', { name: /what they owe/ })
      .click();
    const history = main(page).getByRole('table', { name: 'History' });
    await expect(history).toContainText('Tried 4 times.');
  });

  test('are paused, started again and ended', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, `${SAVINGS}/${INSTRUCTION_IDS.monthly}`, {
      heading: 'Standing instruction',
    });
    await expect(mainText(page, 'Next time')).toBeVisible();
    await press(page, 'Pause');
    await confirm(page, 'Pause');
    await expect(main(page).getByRole('button', { name: 'Start again' })).toBeVisible();
    await expect(mainText(page, 'Next time')).toHaveCount(0);
    await press(page, 'Start again');
    await confirm(page, 'Start again');
    await expect(mainText(page, 'Next time')).toBeVisible();
    await main(page)
      .getByRole('button', { name: /More actions/ })
      .click();
    await page.getByRole('menuitem', { name: 'End it' }).click();
    await confirm(page, 'End it');
    await expect(mainText(page, 'Ended').first()).toBeVisible();
    await expect(main(page).getByRole('button', { name: /More actions/ })).toHaveCount(0);
  });

  test('need who signed to pay a company', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, `${COMPANY}/new`, { heading: 'New standing instruction' });
    await field(page, 'Amount (KES)').fill('2500');
    await choose(page, 'To', 'The member');
    await main(page).getByRole('checkbox', { name: 'Achieng Sample' }).check();
    await press(page, 'Continue');
    await expect(main(page).getByLabel('First day')).toHaveCount(0);
    await main(page).getByRole('checkbox', { name: 'Daudi Sample' }).check();
    await press(page, 'Continue');
    await main(page).getByLabel('First day').fill('2026-10-01');
    await press(page, 'Save instruction');
    await expect(list(page)).toContainText('to the member');
  });

  test('are not for fixed deposits, and say when one isn’t there', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, `${SAVINGS}/60900000-0000-4000-8000-0000000000ff`, {
      heading: 'Standing instruction',
    });
    await expect(mainText(page, 'Instruction not found')).toBeVisible();
    await page.goto(`/deposits/accounts/savings/${DEPOSIT_ACCOUNT_IDS.fixed}`);
    await expect(heading(page, 'S-GF-000001-FIXED')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Standing instructions' })).toHaveCount(0);
  });
});

test.describe('standing instructions: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, SCENARIO);
      await applyA11yCase(page, a11yCase);
      await enterAdmin(page, SAVINGS, ACCOUNT);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      for (const [path, name] of [
        [`${SAVINGS}/new`, 'New standing instruction'],
        [`${SAVINGS}/${INSTRUCTION_IDS.owed}`, 'Standing instruction'],
      ] as const) {
        await page.goto(path);
        await expect(heading(page, name)).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
