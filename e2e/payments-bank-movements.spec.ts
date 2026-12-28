import { expect, test, type Page } from '@playwright/test';
import { DIFFERENCE_IDS, MOVEMENT_IDS, SETTLEMENT_IDS } from './fake-api/scenarios.mts';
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

const LIST = '/payments/bank-movements';
const TABLE = 'To and from the bank';
const at = (id: string) => `${LIST}/${id}`;
const main = (page: Page) => page.getByRole('main');
const link = (page: Page, name: string | RegExp) => main(page).getByRole('link', { name });
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name });
const heading = (page: Page, name: string) =>
  main(page).getByRole('heading', { level: 1, name, exact: true });

async function pick(page: Page, label: string, name: RegExp) {
  await main(page).getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name }).click();
}

test.describe('money to and from the bank', () => {
  test('is listed, and what is late stands out', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'bank-movements');
    await enterAdmin(page, '/payments/tills', { heading: 'Tills and cash' });
    await main(page).getByRole('tab', { name: 'To and from the bank' }).click();
    await expect(rowsOf(page, TABLE)).toHaveCount(8);
    await selectMuiOption(page, 'Status', /^Late$/);
    await expect(rowsOf(page, TABLE)).toHaveCount(2);
    const late = rowsOf(page, TABLE).nth(1);
    await expect(late).toContainText('KES 500,000.00');
    await expect(late).toContainText('3 days late');
    await late.getByRole('link').first().click();
    await expect(heading(page, 'KES 500,000.00')).toBeVisible();
    await expect(mainText(page, 'FT26246FL01')).toBeVisible();
  });

  test('is asked for, and waits for a colleague', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'bank-movements');
    await enterAdmin(page, `${LIST}/new`, { heading: 'Move money' });
    await button(page, 'Ask for approval').click();
    await expect(mainText(page, 'Choose where the money leaves.')).toBeVisible();
    await pick(page, 'From', /^Head Office vault/);
    await pick(page, 'To', /^Main collection account/);
    await main(page).getByLabel('Amount (KES)').fill('9000000');
    await button(page, 'Ask for approval').click();
    await expect(mainText(page, 'The vault holds less than this.')).toBeVisible();
    await main(page).getByLabel('Amount (KES)').fill('250000');
    await main(page).getByLabel('Reason').fill('Banking the morning’s cash.');
    await button(page, 'Ask for approval').click();
    await expect(heading(page, 'KES 250,000.00')).toBeVisible();
    await expect(mainText(page, 'Banking the morning’s cash.')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await button(page, 'Withdraw').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Withdraw' }).click();
    await expect(mainText(page, 'Withdrawn', { exact: true })).toBeVisible();
  });

  test('is approved by another person, then sent from the vault', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'bank-movements');
    await enterAdmin(page, at(MOVEMENT_IDS.asked), {
      heading: 'KES 400,000.00',
      branch: /Head Office/,
    });
    await button(page, 'Approve').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
    await button(page, 'It was sent').click();
    await page.getByRole('dialog').getByLabel("Bank's reference").fill('SLIP 88');
    await page.getByRole('dialog').getByRole('button', { name: 'It was sent' }).click();
    await expect(mainText(page, 'On its way', { exact: true })).toBeVisible();
    await expect(mainText(page, 'SLIP 88')).toBeVisible();
    await expect(mainText(page, /^No statement of Main collection account shows/)).toBeVisible();

    await page.goto('/payments/till');
    await expect(rowsOf(page, 'Cash in and out').nth(1)).toContainText('KES 400,000.00');
    await rowsOf(page, 'Cash in and out').nth(1).getByRole('link').click();
    await expect(heading(page, 'KES 400,000.00')).toBeVisible();

    // Whoever sent it doesn't call it off.
    await button(page, 'Call off').click();
    await page.getByRole('alertdialog').getByLabel('Reason').fill('The bank was closed.');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Call off' }).click();
    await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText(
      'somebody else must call it off',
    );
  });

  test('is counted into the vault, exactly', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'bank-movements');
    await enterAdmin(page, at(MOVEMENT_IDS.cash), {
      heading: 'KES 60,000.00',
      branch: /Head Office/,
    });
    await button(page, 'It arrived').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Counted (KES)').fill('59000');
    await dialog.getByRole('button', { name: 'It arrived' }).click();
    await expect(dialog.getByText(/^Not what was sent/)).toBeVisible();
    await dialog.getByLabel('Counted (KES)').fill('60000');
    await dialog.getByRole('button', { name: 'It arrived' }).click();
    await expect(mainText(page, 'Arrived', { exact: true })).toBeVisible();
  });

  test('is confirmed on an account from its statement', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'bank-movements');
    await enterAdmin(page, at(MOVEMENT_IDS.late), {
      heading: 'KES 500,000.00',
      branch: /Westlands/,
    });
    await button(page, 'It arrived').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('combobox')).toContainText('QX77FLOAT');
    await dialog.getByRole('button', { name: 'It arrived' }).click();
    await expect(mainText(page, 'Arrived', { exact: true })).toBeVisible();
  });

  test('asks for the branch where the ledger books it', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'bank-movements');
    await enterAdmin(page, at(MOVEMENT_IDS.late), { heading: 'KES 500,000.00' });
    await expect(mainText(page, /^Select .* at the top of the page/)).toBeVisible();
    await expect(button(page, 'It arrived')).toHaveCount(0);
  });

  test('is opened from its difference', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'differences');
    await enterAdmin(page, `/payments/differences/${DIFFERENCE_IDS.transfer}`, {
      heading: 'Money between accounts has not arrived',
    });
    await link(page, /^Movement/).click();
    await expect(heading(page, 'KES 500,000.00')).toBeVisible();
  });

  test('shows what is on an account against its limits', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'bank-movements');
    await enterAdmin(page, `/payments/accounts/${SETTLEMENT_IDS.float}`, {
      heading: 'Mobile money float',
    });
    await expect(mainText(page, 'KES 62,400.00')).toBeVisible();
    await expect(mainText(page, 'Less than it should keep')).toBeVisible();
    await page.goto(`/payments/accounts/${SETTLEMENT_IDS.bank}`);
    await expect(mainText(page, 'KES 1,284,650.00')).toBeVisible();
  });

  for (const a11y of A11Y_CASES) {
    test(`meets the accessibility rules (${a11y.colorScheme}, ${a11y.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'bank-movements');
      await applyA11yCase(page, a11y);
      await enterAdmin(page, LIST, { heading: 'Tills and cash' });
      await expectA11yCaseApplied(page, a11y);
      await expect(rowsOf(page, TABLE)).toHaveCount(8);
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(at(MOVEMENT_IDS.late));
      await expect(heading(page, 'KES 500,000.00')).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(`${LIST}/new`);
      await expect(heading(page, 'Move money')).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
