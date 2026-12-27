import { expect, test, type Page } from '@playwright/test';
import { SETTLEMENT_IDS, STATEMENT_IDS } from './fake-api/scenarios.mts';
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

const LIST = '/payments/statements';
const NEW = `${LIST}/new`;
const TABLE = 'Imported statements';
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name });
const link = (page: Page, name: string | RegExp) => main(page).getByRole('link', { name });
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });

const FILE_HEAD = [
  'Sample Bank',
  'Account 4821',
  '',
  'Date,Ref No,Description,Credit,Debit,Balance',
];
const attach = (page: Page, lines: readonly string[]) =>
  main(page)
    .locator('input[type=file]')
    .setInputFiles({
      name: 'statement.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from([...FILE_HEAD, ...lines, 'Total'].join('\r\n')),
    });

test.describe('statements', () => {
  test('say which accounts owe one today, and are filtered', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'statements');
    await enterAdmin(page, LIST, { heading: 'Statements' });
    const today = main(page).getByRole('table', { name: 'Accounts today' });
    await expect(today.getByRole('row', { name: /Main collection account/ })).toContainText(
      '4 Sep 2026',
    );
    await expect(today.getByRole('row', { name: /Main collection account/ })).toContainText(
      'Statement missing',
    );
    await expect(today.getByRole('row', { name: /Mobile money float/ })).toContainText('Imported');
    await expect(rowsOf(page, TABLE)).toHaveCount(4);
    await selectMuiOption(page, 'Status', /^Not accepted$/);
    await expect(rowsOf(page, TABLE)).toHaveCount(2);
    await expect(page).toHaveURL(/status=REFUSED/);
  });

  test('are imported, read, and settled line by line', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'statements');
    await enterAdmin(page, LIST, { heading: 'Statements' });
    await link(page, 'Import a statement').click();
    await expect(heading(page, 'Import a statement')).toBeVisible();
    await button(page, 'Import').click();
    await expect(mainText(page, 'Choose the account.')).toBeVisible();
    await expect(mainText(page, 'Choose the file of the statement.')).toBeVisible();
    await main(page).getByRole('combobox', { name: 'Account' }).click();
    await page.getByRole('option', { name: /Main collection account/ }).click();
    await attach(page, [
      '07/09/2026,FT26250A1,DEP GF-000004,"4,000.00",,"1,288,650.00"',
      '07/09/2026,FT26250A2,CHARGES,,120.00,"1,288,530.00"',
    ]);
    await button(page, 'Import').click();
    await expect(heading(page, 'Main collection account')).toBeVisible();
    // The page follows the file until it is read. It reads itself again every 3 s (`KeepCurrent`): measured on the
    // production build, one read shows it in 3.4 s, and a file that just misses it takes a second, past the 5 s
    // an assertion waits.
    await expect(rowsOf(page, 'Lines of the statement')).toHaveCount(3, { timeout: 10_000 });
    await expect(main(page).getByRole('group', { name: 'To look at' })).toContainText('1');
    await selectMuiOption(page, 'Show', /^Made a receipt$/);
    await expect(rowsOf(page, 'Lines of the statement')).toHaveCount(2);
    await expect(mainText(page, /Member number given: GF-000004/)).toBeVisible();
  });

  test('are refused whole, with what to do about each line', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'statements');
    await enterAdmin(page, `${LIST}/${STATEMENT_IDS.refused}`, { heading: 'Mobile money float' });
    await expect(mainText(page, /^This file was not accepted/)).toBeVisible();
    await expect(rowsOf(page, 'What is wrong')).toHaveCount(4);
    await expect(mainText(page, 'It was booked outside the days you gave')).toBeVisible();
    await link(page, 'Import a corrected file').click();
    await expect(main(page).getByRole('combobox', { name: 'Account' })).toHaveValue(
      /Mobile money float/,
    );
  });

  test('take a file once, and say what is wrong with its days', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'statements');
    await enterAdmin(page, NEW, { heading: 'Import a statement' });
    const importTwice = ['07/09/2026,FT26250B1,DEPOSIT,900.00,,"1,285,550.00"'];
    for (const again of [false, true]) {
      await page.goto(`${NEW}?account=${SETTLEMENT_IDS.bank}`);
      await expect(main(page).getByRole('combobox', { name: 'Account' })).toHaveValue(/Main/);
      await attach(page, importTwice);
      if (again) {
        await main(page).getByLabel('Last day').fill('2026-09-06');
        await button(page, 'Import').click();
        await expect(mainText(page, 'This is before the first day.')).toBeVisible();
        await main(page).getByLabel('Last day').fill('2026-09-07');
      }
      await button(page, 'Import').click();
      if (again) await expect(mainText(page, 'Imported before.')).toBeVisible();
      else await expect(heading(page, 'Main collection account')).toBeVisible();
    }
  });

  test('are compared again once what was missing is recorded', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'statements');
    await enterAdmin(page, `${LIST}/${STATEMENT_IDS.waiting}`, {
      heading: 'Main collection account',
    });
    const open = main(page).getByRole('group', { name: 'To look at' });
    await expect(open).toContainText('2');
    await button(page, 'Compare again').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Compare again' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.reload();
    await expect(open).toContainText('1');
  });

  test('are only read without the permission, and without the accounts', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'statements-view-only');
    await enterAdmin(page, LIST, { heading: 'Statements' });
    await expect(rowsOf(page, TABLE)).toHaveCount(4);
    await expect(link(page, 'Import a statement')).toHaveCount(0);
    await page.goto(`${LIST}/${STATEMENT_IDS.waiting}`);
    await expect(heading(page, 'Main collection account')).toBeVisible();
    await expect(button(page, 'Compare again')).toHaveCount(0);
    await page.goto(NEW);
    await expect(mainText(page, "Your role doesn't let you import statements.")).toBeVisible();
  });

  test('name no account to a reader without them', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'statements-without-accounts');
    await enterAdmin(page, LIST, { heading: 'Statements' });
    await expect(main(page).getByRole('table', { name: 'Accounts today' })).toHaveCount(0);
    await expect(rowsOf(page, TABLE).filter({ hasText: /Account \w+/ })).toHaveCount(3);
    await expect(link(page, 'Import a statement')).toHaveCount(0);
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`statements are accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'statements');
    await applyA11yCase(page, a11yCase);
    await enterAdmin(page, LIST, { heading: 'Statements' });
    for (const [path, title] of [
      [LIST, 'Statements'],
      [NEW, 'Import a statement'],
      [`${LIST}/${STATEMENT_IDS.waiting}`, 'Main collection account'],
      [`${LIST}/${STATEMENT_IDS.refused}`, 'Mobile money float'],
    ] as const) {
      await page.goto(path);
      await expect(heading(page, title)).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    }
  });
}
