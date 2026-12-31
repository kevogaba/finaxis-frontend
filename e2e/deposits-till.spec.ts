import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const PATH = '/payments/till/savings';
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name });
const link = (page: Page, name: string | RegExp) => main(page).getByRole('link', { name });
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });
const amount = (page: Page) => main(page).getByRole('textbox', { name: 'Amount (KES)' });

async function open(page: Page, member: string = MEMBER_IDS.recorded) {
  await enterAdmin(page, '/payments/till', { heading: 'Front counter' });
  await page.goto(`${PATH}?member=${member}`);
  await expect(heading(page, 'Take out savings')).toBeVisible();
}

test.describe('savings taken out at a till', () => {
  test('leave the account and the till in one step', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'till-savings');
    await enterAdmin(page, '/payments/till', { heading: 'Front counter' });
    await button(page, /^More actions/).click();
    await page.getByRole('menuitem', { name: 'Take out savings' }).click();
    await main(page).getByRole('textbox', { name: 'Member number' }).fill('GF-000001');
    await button(page, 'Show their savings').click();
    await selectMuiOption(page, 'From', /S-GF-000001-ORDINARY/);
    await amount(page).fill('4000');
    await expect(mainText(page, /stays in the account/)).toBeVisible();
    await selectMuiOption(page, 'Identity seen', /^National ID$/);
    await button(page, /^Pay KES\s4,000\.00$/).click();
    await expect(heading(page, /^Give the member KES\s4,000\.00$/)).toBeVisible();
    await link(page, 'Back to my till').click();
    await expect(mainText(page, /59,250\.50/).first()).toBeVisible();
  });

  test('are bounded by the account and the till', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'till-savings');
    await open(page);
    await button(page, 'Take out and pay').click();
    await expect(mainText(page, 'Choose the account.')).toBeVisible();
    await selectMuiOption(page, 'From', /S-GF-000001-ORDINARY/);
    await selectMuiOption(page, 'Identity seen', /^Passport$/);
    await amount(page).fill('900000');
    await button(page, /^Take out and pay|^Pay KES/).click();
    await expect(mainText(page, /by-laws ask for notice of an amount this large/)).toBeVisible();
    await expect(heading(page, 'Take out savings')).toBeVisible();
  });

  test('wait for a colleague above the teller’s limit', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'till-savings-large');
    await open(page);
    await selectMuiOption(page, 'From', /S-GF-000001-ORDINARY/);
    await amount(page).fill('600000');
    await selectMuiOption(page, 'Identity seen', /^Passport$/);
    await button(page, /^Pay KES\s600,000\.00$/).click();
    await expect(mainText(page, /^The money left the savings account/)).toBeVisible();
    await button(page, 'Ask for approval').click();
    await expect(page.getByRole('dialog')).toContainText('Give no cash until then');
  });

  test('are taken in as named accounts', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'till-savings');
    await enterAdmin(page, '/payments/till', { heading: 'Front counter' });
    await page.goto(`/payments/till/take?member=${MEMBER_IDS.recorded}`);
    await main(page).getByRole('textbox', { name: 'Amount received (KES)' }).fill('9000');
    await button(page, 'Continue').click();
    // Nothing is due to them, so the teller says how much goes in.
    await button(page, 'Change the split').click();
    await expect(mainText(page, /Ordinary savings, S-GF-000001-ORDINARY/).first()).toBeVisible();
    await expect(mainText(page, /Monthly deposits, D-GF-000001-DEPOSITS/).first()).toBeVisible();
  });

  test('are not offered without the right to take savings out', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'cash-out');
    await enterAdmin(page, '/payments/till', { heading: 'Front counter' });
    await expect(link(page, 'Pay cash out')).toBeVisible();
    await expect(link(page, 'Take out savings')).toHaveCount(0);
    await page.goto(PATH);
    await expect(mainText(page, /^Your role doesn't let you take savings out/)).toBeVisible();
  });

  for (const a11y of A11Y_CASES) {
    test(`pass the accessibility checks: ${a11y.colorScheme}, ${a11y.label}`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'till-savings');
      await applyA11yCase(page, a11y);
      await open(page);
      await selectMuiOption(page, 'From', /S-GF-000001-ORDINARY/);
      await amount(page).fill('4000');
      await expect(mainText(page, /stays in the account/)).toBeVisible();
      await expectA11yCaseApplied(page, a11y);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
