import { expect, test, type Page } from '@playwright/test';
import { RECEIPT_IDS, UNDO_RECEIPT_IDS } from './fake-api/scenarios.mts';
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

const PATH = '/payments/undo-requests';
const LIST = 'Undo requests';
const receipt = (id: keyof typeof UNDO_RECEIPT_IDS) => `/payments/receipts/${UNDO_RECEIPT_IDS[id]}`;
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name });
const more = async (page: Page, name: string) => {
  await button(page, /^More actions for receipt/).click();
  await page.getByRole('menuitem', { name }).click();
};

test.describe('undoing a receipt', () => {
  test('is asked for with a reason, and can be withdrawn', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'undo-requests');
    await enterAdmin(page, receipt('open'), { heading: /1,500\.00/ });
    await more(page, 'Undo this receipt');
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Give no cash back before they approve.');
    await dialog.getByRole('textbox').fill('The wrong member.');
    await dialog.getByRole('button', { name: 'Ask to undo it' }).click();
    await expect(mainText(page, /^You asked to undo this, so a colleague/)).toBeVisible();
    await expect(mainText(page, 'The wrong member.')).toBeVisible();
    await expect(button(page, 'Approve undoing')).toHaveCount(0);
    await page.goto(PATH);
    await expect(rowsOf(page, LIST)).toHaveCount(5);
    await page.goto(receipt('open'));
    await button(page, 'Withdraw request').click();
    await dialog.getByRole('button', { name: 'Withdraw', exact: true }).click();
    await expect(mainText(page, 'Withdrawn', { exact: true })).toBeVisible();
    // It can be asked for again.
    await more(page, 'Undo this receipt');
    await expect(dialog).toBeVisible();
  });

  test('is approved by a colleague, and the receipt no longer counts', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'undo-requests');
    await enterAdmin(page, PATH, { heading: 'Receipts' });
    await expect(rowsOf(page, LIST)).toHaveCount(4);
    await expect(rowsOf(page, LIST).nth(1)).toContainText(
      /R00000107.*Daudi.*4,000\.00.*Typed 4,000 instead of 400\./,
    );
    await page.getByRole('table', { name: LIST }).getByRole('link', { name: 'R00000107' }).click();
    await expect(mainText(page, /^Somebody asked to undo this receipt/)).toBeVisible();
    await button(page, 'Approve undoing').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('The cash comes out of the till');
    await dialog.getByRole('button', { name: 'Undo it' }).click();
    await expect(button(page, 'Approve undoing')).toHaveCount(0);
    await expect(mainText(page, 'Undone', { exact: true }).first()).toBeVisible();
    await page.goto(PATH);
    await selectMuiOption(page, 'Status', /^To decide$/);
    await expect(mainText(page, 'No requests match this filter.')).toBeVisible();
  });

  test('is rejected with a reason who asked reads', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'undo-requests');
    await enterAdmin(page, receipt('asked'), { heading: /4,000\.00/ });
    await button(page, 'Reject undoing').click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('textbox').fill('The slip says 4,000.');
    await dialog.getByRole('button', { name: 'Reject' }).click();
    await expect(mainText(page, 'The slip says 4,000.')).toBeVisible();
    await expect(mainText(page, 'Applied', { exact: true })).toBeVisible();
  });

  test('is not offered once the till that took the cash has closed', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'undo-requests');
    await enterAdmin(page, receipt('closed'), { heading: /700\.00/ });
    await button(page, /^More actions for receipt/).click();
    await expect(page.getByRole('menuitem', { name: 'Print on A4' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Undo this receipt' })).toHaveCount(0);
  });

  test('is approved by who asked only where the institution allows it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'undo-requests-self-approval');
    await enterAdmin(page, receipt('asked'), { heading: /4,000\.00/ });
    await expect(mainText(page, /high-severity event/)).toBeVisible();
    await button(page, 'Approve undoing').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Undo it' }).click();
    await expect(button(page, 'Approve undoing')).toHaveCount(0);
  });

  test('is only read without the permissions', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'undo-requests-view-only');
    await enterAdmin(page, receipt('asked'), { heading: /4,000\.00/ });
    await expect(mainText(page, 'Typed 4,000 instead of 400.')).toBeVisible();
    await expect(button(page, 'Approve undoing')).toHaveCount(0);
    await expect(button(page, 'Reject undoing')).toHaveCount(0);
    await page.goto(`/payments/receipts/${RECEIPT_IDS.daudi}`);
    await expect(button(page, 'Print slip')).toBeVisible();
    await button(page, /^More actions for receipt|^Print on A4$/).click();
    await expect(page.getByRole('menuitem', { name: 'Undo this receipt' })).toHaveCount(0);
  });

  test('says when nobody asked for anything', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'receipts');
    await enterAdmin(page, PATH, { heading: 'Receipts' });
    await expect(mainText(page, /^When somebody asks to undo a receipt/)).toBeVisible();
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`undoing is accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'undo-requests');
    await enterAdmin(page, PATH, { heading: 'Receipts' });
    await expectA11yCaseApplied(page, a11yCase);
    await expect(rowsOf(page, LIST)).toHaveCount(4);
    await expectNoSeriousOrCriticalViolations(page);
    await page.goto(receipt('asked'));
    await expect(button(page, 'Approve undoing')).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
    await button(page, 'Approve undoing').click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
  });
}
