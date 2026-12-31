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

const SCENARIO = 'deposit-withdrawals';
const PATH = '/deposits/withdrawals';
const account = (id: string) => `/deposits/accounts/savings/${id}`;
const SAVINGS = account(DEPOSIT_ACCOUNT_IDS.savings);
const COMPANY = account(WITHDRAWAL_IDS.companyAccount);
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });
const takeOut = (page: Page) => main(page).getByRole('button', { name: 'Take money out' });
const amountField = (page: Page) => main(page).getByRole('textbox', { name: 'Amount (KES)' });

test.describe('taking savings out', () => {
  test('takes money and its charge, and says where the money is', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, SAVINGS, { heading: 'S-GF-000001-ORDINARY' });
    await main(page).getByRole('link', { name: 'Take money out' }).click();
    await expect(heading(page, 'Take money out')).toBeVisible();
    // KES 24,000 less the 500 that stays.
    await expect(mainText(page, /^KES\s23,500\.00$/)).toBeVisible();
    await amountField(page).fill('4000');
    await expect(
      mainText(page, /KES\s19,970\.00 stays in the account after a charge/),
    ).toBeVisible();
    await main(page).getByRole('combobox', { name: 'How to pay it' }).click();
    await page.getByRole('option', { name: 'Cash' }).click();
    await takeOut(page).click();

    await expect(heading(page, /^KES\s4,000\.00$/)).toBeVisible();
    await expect(mainText(page, 'Waiting at the till')).toBeVisible();
    await main(page).getByRole('link', { name: 'S-GF-000001-ORDINARY' }).click();
    await expect(mainText(page, /^KES\s19,970\.00$/).first()).toBeVisible();
  });

  test('gives notice of a large one instead, and takes it back', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, `${SAVINGS}/withdraw`, { heading: 'Take money out' });
    await amountField(page).fill('30000');
    await expect(mainText(page, /7 days of notice/)).toBeVisible();
    await expect(main(page).getByRole('combobox', { name: 'How to pay it' })).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Give notice' }).click();

    await expect(heading(page, /^KES\s30,000\.00$/)).toBeVisible();
    // Its days are not over, so it can't be paid.
    await expect(main(page).getByRole('link', { name: 'Pay it' })).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Take the notice back' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Take it back' }).click();
    await expect(mainText(page, 'Notice taken back')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Take the notice back' })).toHaveCount(0);
  });

  test('pays a notice whose days are over, from the list', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, PATH, { heading: 'Withdrawals' });
    await main(page).getByRole('tab', { name: 'Notice given' }).click();
    const rows = main(page).getByRole('table', { name: 'Notices' }).getByRole('row');
    await expect(rows).toHaveCount(3);
    const ready = rows.filter({ hasText: 'Ready' });
    await expect(ready).toHaveCount(1);
    await ready.getByRole('link').click();
    await main(page).getByRole('link', { name: 'Pay it' }).click();
    await takeOut(page).click();
    await expect(heading(page, /^KES\s20,000\.00$/)).toBeVisible();
    await expect(mainText(page, 'Taken out')).toBeVisible();

    // The other one still has days to run.
    await page.goto(`${PATH}/${WITHDRAWAL_IDS.waiting}/pay`);
    await expect(mainText(page, 'The days of notice are not over')).toBeVisible();
  });

  test('counts the days of notice by the business date, not by the calendar', async ({
    context,
    page,
  }, testInfo) => {
    // The calendar is past the day it can be paid from; the business date (07 Sep 2026) is not.
    await authenticate(context, testInfo, 'deposit-withdrawals-dateless');
    await enterAdmin(page, `${PATH}/${WITHDRAWAL_IDS.waiting}`, { heading: /KES\s16,000/ });
    await expect(main(page).getByRole('button', { name: 'Take the notice back' })).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Pay it' })).toHaveCount(0);
    await page.goto(`${PATH}/${WITHDRAWAL_IDS.waiting}/pay`);
    await expect(mainText(page, 'The days of notice are not over')).toBeVisible();
    await page.goto(`${PATH}/${WITHDRAWAL_IDS.ready}`);
    await expect(main(page).getByRole('link', { name: 'Pay it' })).toBeVisible();
  });

  test('asks who signed for a company', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, `${COMPANY}/withdraw`, { heading: 'Take money out' });
    await amountField(page).fill('10000');
    const signed = main(page).getByRole('group', { name: 'Who signed' });
    await signed.getByRole('checkbox', { name: 'Achieng Sample' }).check();
    await takeOut(page).click();
    await expect(signed.getByText('Tick at least 2 of them.')).toBeVisible();
    await signed.getByRole('checkbox', { name: 'Daudi Sample' }).check();
    await takeOut(page).click();
    await expect(heading(page, /^KES\s10,000\.00$/)).toBeVisible();
    await expect(mainText(page, 'Achieng Sample, Daudi Sample')).toBeVisible();
  });

  test('says why nothing can be taken out', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    const fixed = account(DEPOSIT_ACCOUNT_IDS.fixed);
    await enterAdmin(page, fixed, { heading: 'S-GF-000001-FIXED' });
    await expect(main(page).getByRole('link', { name: 'Take money out' })).toHaveCount(0);
    await page.goto(`${fixed}/withdraw`);
    await expect(mainText(page, /The money is fixed for a period/)).toBeVisible();
  });

  test('sends back to the branch that keeps the account', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, `${SAVINGS}/withdraw`, {
      heading: 'Take money out',
      branch: /Westlands/,
    });
    await expect(mainText(page, 'Select another branch first')).toBeVisible();
    await expect(amountField(page)).toHaveCount(0);
  });
});

test.describe('the withdrawals', () => {
  test('are filtered by status, and one that came back says so', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, PATH, { heading: 'Withdrawals' });
    const rows = main(page).getByRole('table', { name: 'Withdrawals' }).getByRole('row');
    await expect(rows).toHaveCount(5);
    await main(page).getByRole('combobox', { name: 'Status' }).click();
    await page.getByRole('option', { name: 'Back in the account' }).click();
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText('The payment failed');
    await rows.nth(1).getByRole('link').click();
    await expect(mainText(page, /didn’t reach the member/)).toBeVisible();
    await main(page).getByRole('link', { name: 'P00000090' }).click();
    await expect(page).toHaveURL(/\/payments\/payouts\//);
  });

  test('are only read without the permission to take money out', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-withdrawals-reader');
    await enterAdmin(page, `${PATH}/${WITHDRAWAL_IDS.ready}`, { heading: /KES\s20,000/ });
    await expect(main(page).getByRole('link', { name: 'Pay it' })).toHaveCount(0);
    await page.goto(SAVINGS);
    await expect(heading(page, 'S-GF-000001-ORDINARY')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Take money out' })).toHaveCount(0);
    await page.goto(`${SAVINGS}/withdraw`);
    await expect(mainText(page, /doesn't let you take money out/)).toBeVisible();
  });
});

test.describe('withdrawals: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, SCENARIO);
      await applyA11yCase(page, a11yCase);
      await enterAdmin(page, PATH, { heading: 'Withdrawals' });
      await expectA11yCaseApplied(page, a11yCase);
      for (const path of [
        PATH,
        `${PATH}/notices`,
        `${PATH}/${WITHDRAWAL_IDS.ready}`,
        `${PATH}/${WITHDRAWAL_IDS.ready}/pay`,
        SAVINGS,
        `${COMPANY}/withdraw`,
      ]) {
        await page.goto(path);
        await expect(heading(page, /./)).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
