import { expect, test, type Page } from '@playwright/test';
import { LEAVING_IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const REFUNDS = '/deposits/refunds';
const OFFSETS = `${REFUNDS}/offsets`;
const HEADING = { heading: 'Refunds and loan offsets' };
const TO_DECIDE = `${OFFSETS}/member-deposits/${LEAVING_IDS.toDecide}`;
const EXITS = `/members/${MEMBER_IDS.daudi}/exits`;
const main = (page: Page) => page.getByRole('main');
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const rows = (page: Page, name: string) => main(page).getByRole('table', { name }).getByRole('row');
const choose = async (page: Page, field: RegExp, option: string) => {
  await main(page).getByRole('combobox', { name: field }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
};

test.describe('refunds and loan offsets', () => {
  test('sends money that never arrived again', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-leaving');
    await enterAdmin(page, REFUNDS, HEADING);
    await expect(rows(page, 'Refunds').nth(1)).toContainText('Select Westlands');
    await expect(main(page).getByRole('combobox', { name: /^Kind of account/ })).toHaveText(
      'Savings (FOSA)',
    );
    await choose(page, /^Kind of account/, 'Member deposits (BOSA)');
    await expect(rows(page, 'Refunds')).toHaveCount(3);
    const owed = rows(page, 'Refunds').filter({ hasText: 'Tumaini Sample' });
    await expect(owed).toContainText(/Nominee of Omari Example.*14,400\.00.*Still owed/);
    await expect(rows(page, 'Refunds').filter({ hasText: 'Neema Sample' })).toContainText(
      'See their payouts',
    );
    await owed.getByRole('button', { name: /^Pay Tumaini Sample again/ }).click();
    await expect(dialog(page)).toContainText(/14,400\.00 becomes a new payout to Tumaini Sample/);
    await dialog(page).getByRole('button', { name: 'Pay again' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(owed).toContainText('Sent');
    await expect(owed.getByRole('button')).toHaveCount(0);
    await choose(page, /^Status/, 'Still owed');
    await expect(mainText(page, 'No refunds match this status.')).toBeVisible();
  });

  test('sends money of a branch only from that branch', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-leaving');
    await enterAdmin(page, REFUNDS, { ...HEADING, branch: /Westlands/ });
    await main(page)
      .getByRole('button', { name: /^Pay Neema Sample again/ })
      .click();
    await dialog(page).getByRole('button', { name: 'Pay again' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(rows(page, 'Refunds').nth(1)).toContainText('Sent');
  });

  test('rejects a loan to be paid from deposits, whose loan the reader can’t open', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-leaving');
    await enterAdmin(page, OFFSETS, HEADING);
    await choose(page, /^Kind of account/, 'Member deposits (BOSA)');
    await expect(rows(page, 'Loan offsets')).toHaveCount(3);
    await rows(page, 'Loan offsets').filter({ hasText: '12,000.00' }).getByRole('link').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/12,000\.00/);
    await expect(mainText(page, /It pays a loan that you can’t open/)).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Reject' }).click();
    await dialog(page)
      .getByRole('textbox', { name: /^Reason/ })
      .fill('The member paid in August');
    await dialog(page).getByRole('button', { name: 'Reject' }).click();
    await expect(mainText(page, 'The member paid in August')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Reject' })).toHaveCount(0);
    await main(page).getByRole('link', { name: 'Back to loan offsets' }).click();
    await expect(rows(page, 'Loan offsets').filter({ hasText: '6,500.00' })).toContainText(
      'Paid from deposits',
    );
  });

  test('takes back one’s own request', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-leaving');
    await enterAdmin(page, `${OFFSETS}/savings/${LEAVING_IDS.own}`, { heading: /4,000\.00/ });
    await expect(main(page).getByRole('button', { name: 'Reject' })).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Take back' }).click();
    await dialog(page).getByRole('button', { name: 'Take it back' }).click();
    await expect(mainText(page, 'Taken back', { exact: true })).toBeVisible();
  });

  test('offers nothing to a reader', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-leaving-reader');
    await enterAdmin(page, REFUNDS, HEADING);
    await choose(page, /^Kind of account/, 'Member deposits (BOSA)');
    await expect(rows(page, 'Refunds')).toHaveCount(3);
    await expect(main(page).getByRole('button', { name: /^Pay / })).toHaveCount(0);
    await page.goto(TO_DECIDE);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/12,000\.00/);
    await expect(main(page).getByRole('button', { name: 'Reject' })).toHaveCount(0);
  });

  test('says on an exit what its deposits wait for, and where to settle it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-leaving');
    await enterAdmin(page, EXITS, { heading: 'Daudi Sample' });
    await expect(mainText(page, /^29 Oct 2026, as the law says$/)).toBeVisible();
    await expect(mainText(page, /A loan is to be paid from the member’s deposits/)).toBeVisible();
    await expect(mainText(page, /No interest rate for people who leave/)).toBeVisible();
    await expect(mainText(page, /^Completing it adds the interest due/)).toBeVisible();
    await main(page).getByRole('link', { name: 'Open the loan offsets' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Refunds and loan offsets');
  });

  for (const testCase of A11Y_CASES) {
    test(`stays accessible: ${testCase.colorScheme}, ${testCase.label}`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, testCase);
      await authenticate(context, testInfo, 'deposit-leaving');
      await enterAdmin(page, REFUNDS, HEADING);
      await expectA11yCaseApplied(page, testCase);
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(TO_DECIDE);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(/12,000\.00/);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
