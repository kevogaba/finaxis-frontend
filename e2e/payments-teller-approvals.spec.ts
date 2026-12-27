import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS, TELLER_APPROVAL_IDS } from './fake-api/scenarios.mts';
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

const PATH = '/payments/teller-approvals';
const LIST = 'Above a limit';
const daudiPays = (amount: string) =>
  `/payments/till/take?member=${MEMBER_IDS.daudi}&amount=${amount}`;
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name });
const link = (page: Page, name: string | RegExp) => main(page).getByRole('link', { name });
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });

test.describe('cash above a limit, for the teller', () => {
  test('is asked for from the cash that was refused, and can be withdrawn', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'teller-limits');
    await enterAdmin(page, '/payments/till', { heading: 'Front counter' });
    await page.goto(daudiPays('600000'));
    await expect(button(page, 'Ask for approval')).toHaveCount(0);
    await button(page, /^Take KES\s600,000\.00$/).click();
    await expect(mainText(page, /^This is more than you may take on your own/)).toBeVisible();
    await button(page, 'Ask for approval').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(/600,000\.00 from Daudi/);
    await dialog.getByRole('button', { name: 'Ask for approval' }).click();
    await expect(heading(page, /600,000\.00/)).toBeVisible();
    await expect(mainText(page, /a colleague whose limit covers it must approve/)).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await page.goto('/payments/till');
    await expect(rowsOf(page, 'Above your limit')).toHaveCount(2);
    await page.getByRole('table', { name: 'Above your limit' }).getByRole('link').click();
    await button(page, 'Withdraw').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Withdraw' }).click();
    await expect(mainText(page, 'Withdrawn', { exact: true })).toBeVisible();
    await page.goto('/payments/till');
    await expect(heading(page, 'Front counter')).toBeVisible();
    await expect(rowsOf(page, 'Above your limit')).toHaveCount(0);
  });

  test('is taken once with the approval, which is then used', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'teller-limits-approved');
    await enterAdmin(page, `${PATH}/${TELLER_APPROVAL_IDS.own}`, { heading: /600,000\.00/ });
    // It is for this amount only.
    await page.goto(`${daudiPays('700000')}&approval=${TELLER_APPROVAL_IDS.own}`);
    await expect(mainText(page, /^The approval in this address can’t be used/)).toBeVisible();
    await page.goto(`${PATH}/${TELLER_APPROVAL_IDS.own}`);
    await link(page, 'Take the cash').click();
    await expect(mainText(page, /^A colleague approved this/)).toBeVisible();
    await button(page, /^Take KES\s600,000\.00$/).click();
    await expect(heading(page, /600,000\.00 received/)).toBeVisible();
    await page.goto(`${PATH}/${TELLER_APPROVAL_IDS.own}`);
    await expect(mainText(page, 'Used', { exact: true })).toBeVisible();
    await expect(link(page, 'Open the receipt')).toBeVisible();
    await expect(link(page, 'Take the cash')).toHaveCount(0);
    // The till holds more than it may now, so it takes nothing until cash went to the vault.
    await page.goto(daudiPays('1000'));
    await expect(mainText(page, 'You can’t take cash now')).toBeVisible();
  });

  test('can be approved by the teller where the institution allows it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'teller-limits-self-approval');
    await enterAdmin(page, `${PATH}/${TELLER_APPROVAL_IDS.own}`, { heading: /600,000\.00/ });
    await expect(mainText(page, /high-severity event/)).toBeVisible();
    await button(page, 'Approve').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
    await expect(link(page, 'Take the cash')).toBeVisible();
    await expect(main(page)).toContainText('(who asked for it)');
  });
});

test.describe('cash above a limit, for a supervisor', () => {
  test('lists what tellers asked, and finds what waits', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'teller-limits');
    await enterAdmin(page, PATH, { heading: 'Tills and cash' });
    await expect(rowsOf(page, LIST)).toHaveCount(5);
    await expect(rowsOf(page, LIST).nth(1)).toContainText(/Daudi.*GF-000004.*620,000\.00/);
    await selectMuiOption(page, 'Status', /^To decide$/);
    await expect(rowsOf(page, LIST)).toHaveCount(3);
    await selectMuiOption(page, 'Status', /^Withdrawn$/);
    await expect(mainText(page, 'No requests match this filter.')).toBeVisible();
  });

  test('says when nobody asked for anything', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'teller-limits-empty');
    await enterAdmin(page, PATH, { heading: 'Tills and cash' });
    await expect(mainText(page, /^A teller asks here when/)).toBeVisible();
  });

  test('approves one, and is told when it is above their own limit too', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'teller-limits');
    await enterAdmin(page, `${PATH}/${TELLER_APPROVAL_IDS.tooMuch}`, { heading: /2,500,000\.00/ });
    await button(page, 'Approve').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(dialog).toContainText('above your own limit too');
    await page.goto(`${PATH}/${TELLER_APPROVAL_IDS.asked}`);
    await button(page, 'Approve').click();
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(mainText(page, 'Approved, not used yet')).toBeVisible();
    // Only the teller who asked can use it.
    await expect(link(page, 'Take the cash')).toHaveCount(0);
  });

  test('rejects one with a reason the teller reads', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'teller-limits');
    await enterAdmin(page, `${PATH}/${TELLER_APPROVAL_IDS.asked}`, { heading: /620,000\.00/ });
    await button(page, 'Reject').click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('textbox').fill('Pay it into the bank.');
    await dialog.getByRole('button', { name: 'Reject' }).click();
    await expect(mainText(page, 'Rejected', { exact: true })).toBeVisible();
    await expect(mainText(page, 'Pay it into the bank.')).toBeVisible();
  });

  test('offers no decision without the permission', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'teller-limits-view-only');
    await enterAdmin(page, `${PATH}/${TELLER_APPROVAL_IDS.asked}`, { heading: /620,000\.00/ });
    await expect(mainText(page, 'To decide')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await expect(button(page, 'Reject')).toHaveCount(0);
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`cash above a limit is accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'teller-limits-asked');
    await enterAdmin(page, PATH, { heading: 'Tills and cash' });
    await expectA11yCaseApplied(page, a11yCase);
    await expect(rowsOf(page, LIST)).toHaveCount(6);
    await expectNoSeriousOrCriticalViolations(page);
    await page.goto(`${PATH}/${TELLER_APPROVAL_IDS.asked}`);
    await expect(button(page, 'Approve')).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
    await page.goto('/payments/till');
    await expect(rowsOf(page, 'Above your limit')).toHaveCount(2);
    await expectNoSeriousOrCriticalViolations(page);
  });
}
