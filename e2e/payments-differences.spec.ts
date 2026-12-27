import { expect, test, type Page } from '@playwright/test';
import { DIFFERENCE_IDS, STATEMENT_IDS } from './fake-api/scenarios.mts';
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

const LIST = '/payments/differences';
const TABLE = 'Differences';
const OUT = 'Money went out and nothing explains it';
const IN = 'Money came in and nothing explains it';
const at = (id: string) => `${LIST}/${id}`;
const main = (page: Page) => page.getByRole('main');
const link = (page: Page, name: string | RegExp) => main(page).getByRole('link', { name });
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const answers = (page: Page) => main(page).getByRole('combobox', { name: 'What is it' });

async function settle(page: Page, answer: RegExp, field?: [label: string, value: string]) {
  await selectMuiOption(page, 'What is it', answer);
  if (field) await main(page).getByLabel(field[0]).fill(field[1]);
  await main(page).getByLabel('Note').fill('Checked against the bank’s advice.');
  await button(page, 'Settle').click();
}

test.describe('differences', () => {
  test('are listed with what the bank wrote, the oldest first', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'differences');
    await enterAdmin(page, '/payments/statements', { heading: 'Statements' });
    await main(page).getByRole('tab', { name: 'Differences' }).click();
    await expect(rowsOf(page, TABLE)).toHaveCount(8);
    const first = rowsOf(page, TABLE).nth(1);
    await expect(first).toContainText('BULK PAYMENTS');
    await expect(first).toContainText('KES 3,760.00');
    await expect(first).toContainText('2 days late');
    await expect(rowsOf(page, TABLE).filter({ hasText: 'P00000103' })).toContainText('2,310.00');
    await selectMuiOption(page, 'Problem', /^The amounts differ$/);
    await expect(rowsOf(page, TABLE)).toHaveCount(2);
    await page.goto(`${LIST}?status=RESOLVED`);
    await expect(rowsOf(page, TABLE)).toHaveCount(3);
    await expect(mainText(page, 'Settled itself')).toBeVisible();
    await page.goto(`/payments/statements/${STATEMENT_IDS.waiting}`);
    await link(page, 'Differences').click();
    await expect(page).toHaveURL(/settlement_account_id=/);
    await expect(rowsOf(page, TABLE)).toHaveCount(7);
  });

  test('are settled by the payment file the bank took as one amount', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'differences');
    await enterAdmin(page, at(DIFFERENCE_IDS.file), { heading: OUT });
    await button(page, 'Settle').click();
    await expect(mainText(page, 'Choose what it is.')).toBeVisible();
    await expect(mainText(page, 'Say how you know this.')).toBeVisible();
    // The one file of this amount is chosen already.
    await settle(page, /^A payment file/);
    await expect(main(page).getByRole('heading', { name: 'How it was settled' })).toBeVisible();
    await expect(mainText(page, 'It is something we recorded')).toBeVisible();
    await expect(button(page, 'Settle')).toHaveCount(0);
  });

  test('are settled by the number of a receipt', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'differences');
    await enterAdmin(page, at(DIFFERENCE_IDS.receipt), { heading: IN });
    await settle(page, /^A receipt we recorded$/, ['Receipt number', 'R99999999']);
    await expect(mainText(page, 'No receipt you can view has this number.')).toBeVisible();
    await main(page).getByLabel('Receipt number').fill('R00000011');
    await button(page, 'Settle').click();
    await expect(mainText(page, /^It has another amount/)).toBeVisible();
    await main(page).getByLabel('Receipt number').fill('R00000012');
    await button(page, 'Settle').click();
    await expect(mainText(page, 'It is something we recorded')).toBeVisible();
  });

  test('are settled by the journal that records them', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'differences');
    await enterAdmin(page, at(DIFFERENCE_IDS.interest), { heading: IN });
    await settle(page, /^Something accounting/, ['Journal number', '1006']);
    await expect(mainText(page, /^It records another amount/)).toBeVisible();
    await main(page).getByLabel('Journal number').fill('1005');
    await button(page, 'Settle').click();
    await link(page, 'Open the journal').click();
    await expect(page).toHaveURL(/\/accounting\/journals\//);
  });

  test('offer only the answers that fit', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'differences');
    await enterAdmin(page, at(DIFFERENCE_IDS.amount), { heading: 'The amounts differ' });
    await expect(link(page, 'R00000011')).toBeVisible();
    await settle(page, /^What we recorded was undone$/);
    await expect(mainText(page, /^Undo it on its own page first/)).toBeVisible();

    await page.goto(at(DIFFERENCE_IDS.balance));
    await expect(answers(page)).toHaveText('Accept it as it is');

    await page.goto(at(DIFFERENCE_IDS.transfer));
    await expect(heading(page, 'Money between accounts has not arrived')).toBeVisible();
    await expect(mainText(page, /Nobody can settle it here/)).toBeVisible();
    await expect(button(page, 'Settle')).toHaveCount(0);
  });

  test('are left to somebody who had no part in the money', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'differences-own-part');
    await enterAdmin(page, at(DIFFERENCE_IDS.interest), { heading: IN });
    await settle(page, /^The bank put it right$/);
    await expect(mainText(page, /^You had a part in this money/)).toBeVisible();
    await expect(main(page).getByLabel('Note')).toHaveValue(/Checked against/);
  });

  test('say when whoever settled them had a part', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'differences-not-independent');
    await enterAdmin(page, at(DIFFERENCE_IDS.interest), { heading: IN });
    await settle(page, /^The bank put it right$/);
    await expect(mainText(page, /^Whoever settled this had a part in the money/)).toBeVisible();
  });

  test('are only read without the permission', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'differences-view-only');
    await enterAdmin(page, at(DIFFERENCE_IDS.file), { heading: OUT });
    await expect(mainText(page, /BULK PAYMENTS/)).toBeVisible();
    await expect(button(page, 'Settle')).toHaveCount(0);
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`differences are accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'differences');
    await applyA11yCase(page, a11yCase);
    await enterAdmin(page, LIST, { heading: 'Statements' });
    for (const [path, title] of [
      [LIST, 'Statements'],
      [at(DIFFERENCE_IDS.file), OUT],
      [at(DIFFERENCE_IDS.settled), OUT],
    ] as const) {
      await page.goto(path);
      await expect(heading(page, title)).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    }
  });
}
