import { expect, test, type Page } from '@playwright/test';
import { RECEIPT_IDS, UNIDENTIFIED_IDS } from './fake-api/scenarios.mts';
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

const LIST = '/payments/unidentified';
const TABLE = 'Unidentified money';
const at = (id: string) => `${LIST}/${id}`;
const main = (page: Page) => page.getByRole('main');
const link = (page: Page, name: string | RegExp) => main(page).getByRole('link', { name });
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name });
const heading = (page: Page, name: string, level = 1) =>
  main(page).getByRole('heading', { level, name });

async function answer(page: Page, kind: RegExp, label: string, value: string) {
  await selectMuiOption(page, 'What is it', kind);
  await main(page).getByLabel(label).fill(value);
  await main(page).getByLabel('How do you know').fill('The member showed the bank slip.');
  await button(page, 'Submit for approval').click();
}

test.describe('unidentified money', () => {
  test('is listed from its receipt, the oldest first', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'unidentified');
    await enterAdmin(page, `/payments/receipts/${RECEIPT_IDS.unknown}`, {
      heading: 'KES 7,500.00',
    });
    await link(page, 'See unidentified money').click();
    await expect(rowsOf(page, TABLE)).toHaveCount(5);
    const first = rowsOf(page, TABLE).nth(1);
    await expect(first).toContainText('J MWANGI');
    await expect(first).toContainText('KES 3,200.00');
    await expect(first).toContainText('3 days late');
    await expect(rowsOf(page, TABLE).filter({ hasText: 'DAUDI K' })).toContainText('To approve');
    await selectMuiOption(page, 'Last day', /^Already passed$/);
    await expect(rowsOf(page, TABLE)).toHaveCount(2);
    await page.goto(`${LIST}?status=REFUNDED`);
    await expect(rowsOf(page, TABLE)).toHaveCount(2);
    await expect(rowsOf(page, TABLE).nth(1)).toContainText('Sent back');
  });

  test('is said to be a member’s, and waits for a colleague', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'unidentified');
    await enterAdmin(page, at(UNIDENTIFIED_IDS.late), { heading: 'KES 3,200.00' });
    await expect(mainText(page, 'Esther says she paid nothing in September.')).toBeVisible();
    await button(page, 'Submit for approval').click();
    await expect(mainText(page, 'Choose what it is.')).toBeVisible();
    await answer(page, /^A member/, 'Member number', 'GF-999999');
    await expect(mainText(page, /^No member/)).toBeVisible();
    await main(page).getByLabel('Member number').fill('GF-000005');
    await button(page, 'Submit for approval').click();
    await expect(heading(page, 'The answer to approve', 2)).toBeVisible();
    await expect(link(page, /Esther .* GF-000005/).first()).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await button(page, 'Withdraw').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Withdraw' }).click();
    await expect(button(page, 'Submit for approval')).toBeVisible();
  });

  test('is given to the member a colleague named', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'unidentified');
    await enterAdmin(page, at(UNIDENTIFIED_IDS.asked), { heading: 'KES 4,500.00' });
    await expect(heading(page, 'What it would pay', 2)).toBeVisible();
    await button(page, 'Approve').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Daudi');
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(heading(page, 'How it was settled', 2)).toBeVisible();
    await expect(mainText(page, 'Owner found')).toBeVisible();
    await expect(button(page, 'Submit for approval')).toHaveCount(0);
  });

  test('stays unidentified when the answer is rejected', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'unidentified');
    await enterAdmin(page, at(UNIDENTIFIED_IDS.asked), { heading: 'KES 4,500.00' });
    await button(page, 'Reject').click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByLabel('Reason for rejecting').fill('The slip is from another month.');
    await dialog.getByRole('button', { name: 'Reject' }).click();
    await expect(mainText(page, 'The slip is from another month.')).toBeVisible();
    await expect(button(page, 'Submit for approval')).toBeVisible();
  });

  test('is approved by who answered where the check is off', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'unidentified-self-approval');
    await enterAdmin(page, at(UNIDENTIFIED_IDS.own), { heading: 'KES 60,000.00' });
    await button(page, 'Approve').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
    await expect(mainText(page, /their own answer/)).toBeVisible();
  });

  test('is only read without the permission', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'unidentified-view-only');
    await enterAdmin(page, at(UNIDENTIFIED_IDS.asked), { heading: 'KES 4,500.00' });
    await expect(heading(page, 'The money', 2)).toBeVisible();
    for (const name of ['Approve', 'Reject', 'Submit for approval']) {
      await expect(button(page, name)).toHaveCount(0);
    }
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`unidentified money is accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'unidentified');
    await applyA11yCase(page, a11yCase);
    await enterAdmin(page, LIST, { heading: 'Receipts' });
    for (const [path, title] of [
      [LIST, 'Receipts'],
      [at(UNIDENTIFIED_IDS.late), 'KES 3,200.00'],
      [at(UNIDENTIFIED_IDS.asked), 'KES 4,500.00'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    }
  });
}
