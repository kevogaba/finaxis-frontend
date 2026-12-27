import { expect, test, type Page } from '@playwright/test';
import { IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  rowsOf,
} from './support/admin';
import { authenticate } from './support/auth';

const DAUDI = `/members/${MEMBER_IDS.daudi}`;
const TAB = `${DAUDI}/payments`;
const PAY = `${DAUDI}/held-money/${IDS.headOffice}`;
const TITLE = 'Pay with money held';
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name });
const paysRow = (page: Page, name: string) =>
  rowsOf(page, 'What it pays').filter({ hasText: name });

test.describe('money held for a member', () => {
  test('is on their record, and pays what they owe once', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'receipts');
    await enterAdmin(page, TAB, { heading: /Daudi/ });
    await expect(page.getByRole('tab', { name: 'Payments' })).toBeVisible();
    await expect(rowsOf(page, 'Money held').nth(1)).toContainText('2,000.00');
    await expect(rowsOf(page, 'Receipts')).toHaveCount(2);
    await main(page)
      .getByRole('link', { name: /^Pay what is owed/ })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
    await expect(paysRow(page, 'Bounced cheque fee')).toContainText('500.00');
    await expect(paysRow(page, 'Ordinary shares')).toContainText('1,500.00');
    await button(page, 'Pay with this money').click();
    await expect(page.getByRole('heading', { level: 1, name: /2,000\.00/ })).toBeVisible();
    await expect(mainText(page, 'Money we held')).toBeVisible();
    await page.goto(TAB);
    await expect(mainText(page, 'Nothing is held', { exact: true })).toBeVisible();
    await expect(rowsOf(page, 'Receipts')).toHaveCount(3);
  });

  test('pays only what somebody says, and holds the rest', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'held-nothing-due');
    await enterAdmin(page, PAY, { heading: TITLE });
    // Nothing is due, so there is no usual split to go back to.
    await expect(button(page, 'Go back to the usual split')).toHaveCount(0);
    await button(page, 'Pay with this money').click();
    await expect(mainText(page, 'Say what the money pays.')).toBeVisible();
    const shares = main(page).getByRole('textbox', { name: 'This payment, Savers shares' });
    await shares.fill('2500');
    await button(page, 'Pay with this money').click();
    await expect(mainText(page, 'This gives away more than there is.')).toBeVisible();
    await shares.fill('800');
    await expect(paysRow(page, 'Left over')).toContainText('1,200.00');
    await button(page, 'Pay with this money').click();
    await expect(page.getByRole('heading', { level: 1, name: /800\.00/ })).toBeVisible();
    await page.goto(TAB);
    await expect(rowsOf(page, 'Money held').nth(1)).toContainText('1,200.00');
  });

  test('stays held when there is nothing to pay', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'held-nothing-to-pay');
    await enterAdmin(page, PAY, { heading: TITLE });
    await expect(mainText(page, 'There is nothing to pay')).toBeVisible();
    await expect(button(page, 'Pay with this money')).toHaveCount(0);
  });

  test('is only read without the permission to record money', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'receipts-view-only');
    await enterAdmin(page, TAB, { heading: /Daudi/ });
    await expect(rowsOf(page, 'Money held')).toHaveCount(2);
    await expect(main(page).getByRole('link', { name: /^Pay what is owed/ })).toHaveCount(0);
    await page.goto(PAY);
    await expect(mainText(page, "This money can't be used here")).toBeVisible();
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`money held is accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'receipts');
    await enterAdmin(page, TAB, { heading: /Daudi/ });
    await expectA11yCaseApplied(page, a11yCase);
    await expect(rowsOf(page, 'Receipts')).toHaveCount(2);
    await expectNoSeriousOrCriticalViolations(page);
    await page.goto(PAY);
    await expect(button(page, 'Change the split')).toBeVisible();
    await button(page, 'Change the split').click();
    await expectNoSeriousOrCriticalViolations(page);
  });
}
