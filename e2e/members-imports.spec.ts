import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { IMPORT_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  rowsOf,
  statusChip,
} from './support/admin';
import { authenticate } from './support/auth';

const IMPORTS = '/members/imports';
const main = (page: Page) => page.getByRole('main');
const csv = (text: string, name = 'members.csv') => ({
  name,
  mimeType: 'application/vnd.ms-excel',
  buffer: Buffer.from(text),
});

test.describe('bringing members in from an older system', () => {
  test('uploads a file, and shows what the check found', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-imports');
    await enterAdmin(page, IMPORTS, { heading: 'Imports' });
    await expect(rowsOf(page, 'Imports')).toHaveCount(3);
    await main(page).getByRole('link', { name: 'Import members' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Import members' })).toBeVisible();

    const layout = page.waitForEvent('download');
    await main(page)
      .getByRole('button', { name: /Download/ })
      .click();
    expect(await readFile(await (await layout).path(), 'utf8')).toContain('#MEMBER,member_number,');

    const submit = main(page).getByRole('button', { name: 'Upload and check' });
    await submit.click();
    await expect(mainText(page, 'Choose a file.')).toBeVisible();
    const file = main(page).locator('input[type=file]');
    await file.setInputFiles(csv('x', 'members.xlsx'));
    await submit.click();
    await expect(mainText(page, 'Choose a CSV file.')).toBeVisible();
    await file.setInputFiles(
      csv('MEMBER,5001\nIDENTIFIER,5001,PHONE,+254700000501\nMEMBER,5002\n'),
    );
    await submit.click();

    await expect(mainText(page, /The file is being checked/)).toBeVisible();
    // The page reads itself again every 3 seconds.
    await expect(mainText(page, /Somebody has to approve it first/)).toBeVisible();
    await expect(statusChip(page, 'Pending approval')).toBeVisible();
    const warnings = main(page).getByRole('table', { name: 'Warnings' });
    await expect(warnings.getByRole('cell', { name: 'No phone number.' })).toBeVisible();
    await expect(main(page).getByRole('table', { name: 'Errors' })).toHaveCount(0);

    await expect(mainText(page, /You uploaded this file, so somebody else/)).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);

    await page.goto(`${IMPORTS}/new`);
    await expect(mainText(page, 'Another import is still open')).toBeVisible();
    await expect(main(page).locator('input[type=file]')).toHaveCount(0);
    await main(page).getByRole('link', { name: 'See the open import' }).click();
    await main(page).getByRole('button', { name: 'Withdraw' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Withdraw this import?' });
    await dialog.getByRole('button', { name: 'Withdraw' }).click();
    await expect(dialog).toBeHidden();
    await expect(statusChip(page, 'Withdrawn')).toBeVisible();
  });

  test('groups the errors of a file, and gives the whole report', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-imports');
    await enterAdmin(page, IMPORTS, { heading: 'Imports' });
    await page.goto(`${IMPORTS}?status=INVALID`);
    await expect(rowsOf(page, 'Imports')).toHaveCount(2);
    await main(page).getByRole('table', { name: 'Imports' }).getByRole('link').click();
    await expect(page).toHaveURL(`${IMPORTS}/${IMPORT_IDS.invalid}`);
    await expect(mainText(page, /The file has errors, so nothing can be added/)).toBeVisible();
    const errors = main(page).getByRole('table', { name: 'Errors' });
    await expect(errors.getByRole('row').nth(1)).toContainText('No branch has this code.');
    await expect(errors.getByRole('row').nth(1)).toContainText('home_branch_code');
    await expect(errors.getByRole('row').nth(1)).toContainText('and 4 more');
    const report = page.waitForEvent('download');
    await main(page)
      .getByRole('button', { name: /Download/ })
      .click();
    expect(await readFile(await (await report).path(), 'utf8')).toContain(
      '402,ERROR,date_in_future,joined_on',
    );
  });

  test('is only read by who decides on imports', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-imports-checker');
    await enterAdmin(page, IMPORTS, { heading: 'Imports' });
    await expect(rowsOf(page, 'Imports')).toHaveCount(3);
    await expect(main(page).getByRole('link', { name: 'Import members' })).toHaveCount(0);
    await page.goto(`${IMPORTS}/new`);
    await expect(mainText(page, /doesn't let you import members/)).toBeVisible();
  });

  test('is approved by somebody else, and its members are added', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-imports-open');
    await enterAdmin(page, `${IMPORTS}/${IMPORT_IDS.pending}`, { heading: 'Import of 6 Sep 2026' });
    await expect(main(page).getByRole('button', { name: 'Withdraw' })).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Approve' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add these members?' });
    await expect(dialog.getByText(/All 2 members in the file/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(dialog).toBeHidden();
    await expect(mainText(page, /2 members were added to the register/)).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
  });

  test('is rejected with a reason, which the import keeps', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-imports-open');
    await enterAdmin(page, `${IMPORTS}/${IMPORT_IDS.pending}`, { heading: 'Import of 6 Sep 2026' });
    await main(page).getByRole('button', { name: 'Reject' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Reject this import?' });
    await dialog.getByRole('textbox', { name: /Reason/ }).fill('This is last year’s file.');
    await dialog.getByRole('button', { name: 'Reject' }).click();
    await expect(dialog).toBeHidden();
    await expect(statusChip(page, 'Rejected')).toBeVisible();
    await expect(mainText(page, 'This is last year’s file.')).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious violations and no sideways scroll (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members-imports');
      await enterAdmin(page, IMPORTS, { heading: 'Imports' });
      for (const [path, shown] of [
        [IMPORTS, 'Uploaded by'],
        [`${IMPORTS}/new`, 'Before you start'],
        [`${IMPORTS}/${IMPORT_IDS.invalid}`, 'What the check found'],
      ] as const) {
        await page.goto(path);
        await expect(mainText(page, shown, { exact: true }).first()).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          ),
        ).toBe(true);
      }
    });
  }
});
