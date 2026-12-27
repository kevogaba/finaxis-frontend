import { expect, test, type Page } from '@playwright/test';
import { PAYOUT_IDS, WRITTEN_CHEQUE_IDS } from './fake-api/scenarios.mts';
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

const LIST = '/payments/cheques-written';
const TABLE = 'Cheques written';
const WRITE = `/payments/payouts/${PAYOUT_IDS.byCheque}/cheque`;
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name });
const link = (page: Page, name: string | RegExp) => main(page).getByRole('link', { name });
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });

test.describe('cheques written', () => {
  test('are listed beside the payouts, and filtered', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'written-cheques');
    await enterAdmin(page, '/payments/payouts', { heading: 'Paying members' });
    await main(page).getByRole('tab', { name: TABLE }).click();
    await expect(rowsOf(page, TABLE)).toHaveCount(4);
    await selectMuiOption(page, 'Status', /^Not presented yet$/);
    await expect(rowsOf(page, TABLE)).toHaveCount(3);
    await expect(page).toHaveURL(/status=ISSUED/);
  });

  test('pay an approved payout, each number once', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'written-cheques');
    await enterAdmin(page, `/payments/payouts/${PAYOUT_IDS.byCheque}`, { heading: /12,500\.00/ });
    await link(page, 'Write a cheque').click();
    await expect(heading(page, 'Write a cheque')).toBeVisible();
    await button(page, 'Record the cheque').click();
    await expect(mainText(page, 'Enter the number printed on the cheque.')).toBeVisible();
    const number = main(page).getByRole('textbox', { name: 'Cheque number' });
    await number.fill('000912');
    await button(page, 'Record the cheque').click();
    await expect(mainText(page, 'Used before on this account.')).toBeVisible();
    await number.fill('000 913');
    await button(page, 'Record the cheque').click();
    await expect(mainText(page, 'Cheque 000913').first()).toBeVisible();
    await expect(mainText(page, /only a colleague can cancel it/)).toBeVisible();
    await expect(button(page, 'Cancel this cheque')).toHaveCount(0);
    await link(page, 'P00000109').click();
    await expect(mainText(page, /^The cheque was written/)).toBeVisible();
    await expect(link(page, '000913')).toBeVisible();
    await expect(link(page, 'Write a cheque')).toHaveCount(0);
    await page.goto(WRITE);
    await expect(mainText(page, 'No cheque can be written here')).toBeVisible();
  });

  test('confirm their payout once the bank paid', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'written-cheques');
    await enterAdmin(page, `${LIST}/${WRITTEN_CHEQUE_IDS.own}`, { heading: /12,000\.00/ });
    await button(page, 'The bank paid it').click();
    await page.getByRole('dialog').getByRole('button', { name: 'The bank paid it' }).click();
    await expect(mainText(page, 'What became of it')).toBeVisible();
    await expect(button(page, 'The bank paid it')).toHaveCount(0);
    await link(page, 'P00000111').click();
    await expect(mainText(page, 'Paid', { exact: true })).toBeVisible();
  });

  test('are cancelled by a colleague, and the member is owed the money again', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'written-cheques');
    await enterAdmin(page, `${LIST}/${WRITTEN_CHEQUE_IDS.written}`, { heading: /80,000\.00/ });
    await button(page, 'Cancel this cheque').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Ask the bank to stop it first');
    await dialog.getByRole('button', { name: 'Cancel this cheque' }).click();
    await expect(mainText(page, 'The member is owed the money again.')).toBeVisible();
    await link(page, 'P00000110').click();
    await expect(mainText(page, 'Failed', { exact: true })).toBeVisible();
  });

  test('are only read without the permissions', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'written-cheques-view-only');
    await enterAdmin(page, `${LIST}/${WRITTEN_CHEQUE_IDS.written}`, { heading: /80,000\.00/ });
    await expect(button(page, /bank paid it|Cancel this/)).toHaveCount(0);
    await page.goto(`/payments/payouts/${PAYOUT_IDS.byCheque}`);
    await expect(heading(page, /12,500\.00/)).toBeVisible();
    await expect(link(page, 'Write a cheque')).toHaveCount(0);
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`cheques written are accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'written-cheques');
    await applyA11yCase(page, a11yCase);
    await enterAdmin(page, LIST, { heading: 'Paying members' });
    for (const [path, title] of [
      [LIST, 'Paying members'],
      [WRITE, 'Write a cheque'],
      [`${LIST}/${WRITTEN_CHEQUE_IDS.presented}`, /4,300\.00/],
    ] as const) {
      await page.goto(path);
      await expect(heading(page, title)).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    }
  });
}
