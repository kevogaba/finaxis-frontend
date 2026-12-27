import { expect, test, type Page } from '@playwright/test';
import { FILE_LAYOUT_IDS } from './fake-api/scenarios.mts';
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

const PATH = '/payments/file-layouts';
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => main(page).getByRole('textbox', { name, exact: true });
const section = (page: Page, name: string) => main(page).getByRole('region', { name });
const step = (page: Page, name: string) =>
  expect(main(page).getByRole('heading', { level: 2, name })).toBeVisible();

/** A made-up statement: two lines above its headings, a total under its last line. */
const STATEMENT = [
  'Sample Bank',
  'Account 0000,December 2026',
  'Date,Ref No,Description,Paid in,Paid out,Balance',
  '01/12/2026,FT001,Member 1024,"1,500.00",,"11,500.00"',
  '02/12/2026,FT002,Bank charge,,50.00,"11,450.00"',
  '15/12/2026,FT003,Member 1031,"2,000.00",,"13,450.00"',
  'Total,,,"3,500.00",50.00,',
].join('\r\n');

const chooseSample = (page: Page, name: string, text: string) =>
  main(page)
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

async function startLayout(page: Page, use: RegExp, name: string, code: string) {
  await enterAdmin(page, `${PATH}/new`, { heading: 'New file layout' });
  await selectMuiOption(page, 'Used for', use);
  await field(page, 'Name').fill(name);
  await field(page, 'Code').fill(code);
}

test.describe('file layouts', () => {
  test('lists them by their use, in the URL, and opens one', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payments');
    await enterAdmin(page, '/payments', { heading: 'File layouts' });
    await expect(page).toHaveURL((url) => url.pathname === PATH);
    await expect(mainText(page, '6 layouts')).toBeVisible();
    await selectMuiOption(page, 'Used for', /^Statements$/);
    await expect(page).toHaveURL(/kind=STATEMENT/);
    await expect(rowsOf(page, 'File layouts')).toHaveCount(4);
    await main(page).getByRole('link', { name: 'Sample Bank statement', exact: true }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Sample Bank statement' }),
    ).toBeVisible();
    await expect(rowsOf(page, 'Columns').nth(4)).toContainText('Money in');
    await expect(section(page, 'How it is written')).toContainText('28/12/2026');
  });

  test('reads a sample, tries the layout on it, and saves it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payments');
    await startLayout(page, /Statements/, 'Second bank', 'second_bank');
    await chooseSample(page, 'december.csv', STATEMENT);
    await expect(mainText(page, 'december.csv')).toBeVisible();
    await button(page, 'Continue').click();

    await step(page, 'How it is written');
    await expect(mainText(page, /Headings found in the sample: Date, Ref No/)).toBeVisible();
    await expect(field(page, 'Lines to skip at the start')).toHaveValue('2');
    await button(page, 'Continue').click();

    await step(page, 'The columns');
    await button(page, 'Continue').click();
    await expect(mainText(page, 'Choose the column for: Date booked, Reference.')).toBeVisible();
    await selectMuiOption(page, 'What column 1 is', /^Date booked$/);
    await selectMuiOption(page, 'What column 2 is', /^Reference$/);
    await selectMuiOption(page, 'What column 4 is', /^Money in$/);
    await selectMuiOption(page, 'What column 5 is', /^Money out$/);
    await button(page, 'Continue').click();

    // The line of totals has no date: it is found before anything is saved.
    await step(page, 'Try it');
    await expect(mainText(page, /1 line of 4 can't be read this way/)).toBeVisible();
    await expect(mainText(page, /Line 7:/)).toBeVisible();
    await button(page, 'Back').click();
    await button(page, 'Back').click();
    await field(page, 'Lines to skip at the end').fill('1');
    await button(page, 'Continue').click();
    await button(page, 'Continue').click();
    await expect(mainText(page, /3 lines of the sample were read\./)).toBeVisible();
    await expect(rowsOf(page, 'The sample as read').nth(1)).toContainText('2026-12-01');
    await expect(rowsOf(page, 'The sample as read').nth(1)).toContainText('1500.00');

    await button(page, 'Save layout').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Second bank' })).toBeVisible();
    await expect(rowsOf(page, 'Columns')).toHaveCount(5);
  });

  test('describes a file we send without a sample, and shows an example of it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payments');
    await startLayout(page, /Payment files/, 'Second bank payments', 'SAMPLE_BANK_PAYMENTS');
    await button(page, 'Continue').click();
    await step(page, 'How it is written');
    await expect(field(page, 'Lines to skip at the start')).toHaveCount(0);
    await button(page, 'Continue').click();
    await step(page, 'The columns');
    await field(page, 'Heading 1').fill('Account');
    await field(page, 'Heading 2').fill('Amount');
    await field(page, 'Heading 3').fill('Reference');
    await button(page, 'Move column 3 up').click();
    await button(page, 'Continue').click();
    await expect(section(page, 'Example file')).toContainText('Account,Reference,Amount');

    // The code is another layout's: the form goes back to it with everything kept.
    await button(page, 'Save layout').click();
    await step(page, 'The file');
    await expect(field(page, 'Code')).toHaveAccessibleDescription(
      'Another file layout has this code.',
    );
    await field(page, 'Code').fill('SECOND_BANK_PAYMENTS');
    for (let left = 3; left > 0; left -= 1) await button(page, 'Continue').click();
    await button(page, 'Save layout').click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Second bank payments' }),
    ).toBeVisible();
  });

  test('goes on after the use is changed from a bank standard, and names an added column', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payments');
    await startLayout(page, /Statements/, 'Second bank payments', 'SECOND_BANK_PAYMENTS');
    await selectMuiOption(page, 'File type', /MT940/);
    await selectMuiOption(page, 'Used for', /Payment files/);
    await chooseSample(page, 'payments.csv', 'Account,Amount\r\n0100,50.00\r\n');
    await button(page, 'Continue').click();
    await step(page, 'How it is written');
    await button(page, 'Continue').click();
    await step(page, 'The columns');
    await selectMuiOption(page, 'What column 1 is', /^Account or phone/);
    await selectMuiOption(page, 'What column 2 is', /^Amount$/);
    await button(page, 'Add column').click();
    await field(page, 'Heading 3').fill('Reference');
    await selectMuiOption(page, 'What column 3 is', /^Reference$/);
    await button(page, 'Continue').click();
    await expect(section(page, 'Example file')).toContainText('Account,Amount,Reference');
  });

  test('saves a bank standard in two steps', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payments');
    await startLayout(page, /Statements/, 'Standard', 'STANDARD');
    await selectMuiOption(page, 'File type', /MT940/);
    await button(page, 'Continue').click();
    await expect(mainText(page, /MT940 is a published standard/)).toBeVisible();
    await button(page, 'Save layout').click();
    await expect(section(page, 'How it is written')).toContainText('Set by the MT940 standard');
  });

  test('retires one, unless an account still uses it', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payments');
    await enterAdmin(page, PATH, { heading: 'File layouts' });
    const retire = async (id: string, heading: string) => {
      await page.goto(`${PATH}/${id}`);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await button(page, 'Retire').click();
      const dialog = page.getByRole('alertdialog', { name: 'Retire this layout?' });
      await dialog.getByRole('button', { name: 'Retire' }).click();
      return dialog;
    };
    const dialog = await retire(FILE_LAYOUT_IDS.statement, 'Sample Bank statement');
    await expect(dialog).toContainText('A bank account or float still uses this layout.');
    await retire(FILE_LAYOUT_IDS.payouts, 'Sample Bank payment file');
    await expect(page.getByRole('alert').filter({ hasText: 'Layout retired' })).toBeVisible();
    await expect(button(page, 'Retire')).toHaveCount(0);
  });

  test('offers no change to a reader, and nothing without the view', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payments-reader');
    await enterAdmin(page, PATH, { heading: 'File layouts' });
    await expect(main(page).getByRole('link', { name: 'New layout' })).toHaveCount(0);
    await page.goto(`${PATH}/new`);
    await expect(mainText(page, "Your role doesn't let you add file layouts.")).toBeVisible();
    await page.goto(`${PATH}/${FILE_LAYOUT_IDS.payouts}`);
    await expect(rowsOf(page, 'Columns')).toHaveCount(6);
    await expect(button(page, 'Retire')).toHaveCount(0);
  });

  test('says that there are none yet', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payments-empty');
    await enterAdmin(page, PATH, { heading: 'File layouts' });
    await expect(mainText(page, 'No file layouts')).toBeVisible();
  });

  test.describe('accessibility', () => {
    const PAGES = [
      ['the list', PATH, 'File layouts'],
      ['a layout', `${PATH}/${FILE_LAYOUT_IDS.statement}`, 'Sample Bank statement'],
    ] as const;
    for (const a11yCase of A11Y_CASES) {
      for (const [name, path, heading] of PAGES) {
        test(`has no serious or critical violations: ${name} (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
          context,
          page,
        }, testInfo) => {
          await applyA11yCase(page, a11yCase);
          await authenticate(context, testInfo, 'payments');
          await enterAdmin(page, path, { heading });
          await expectA11yCaseApplied(page, a11yCase);
          await expectNoSeriousOrCriticalViolations(page);
        });
      }
      test(`has no serious or critical violations: the form's columns (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await applyA11yCase(page, a11yCase);
        await authenticate(context, testInfo, 'payments');
        await startLayout(page, /Statements/, 'Second bank', 'SECOND_BANK');
        await chooseSample(page, 'december.csv', STATEMENT);
        await button(page, 'Continue').click();
        await step(page, 'How it is written');
        await button(page, 'Continue').click();
        await step(page, 'The columns');
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      });
    }
  });
});
