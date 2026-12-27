import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const LIST = '/members/applications';
const DRAFT = `/members/${MEMBER_IDS.draft}`;
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const press = (page: Page, name: string) => main(page).getByRole('button', { name }).click();
const rows = (page: Page) => main(page).getByRole('table', { name: 'Documents' }).getByRole('row');
const png = (size = 5) => {
  const buffer = Buffer.alloc(size, 1);
  buffer.set([0x89, 0x50, 0x4e, 0x47]);
  return { name: 'scan.png', mimeType: 'image/png', buffer };
};

async function add(page: Page, type: RegExp, file = png()) {
  await selectMuiOption(page, 'Document', type);
  await main(page).getByLabel(/^File/).setInputFiles(file);
}

test.describe('documents of a member', () => {
  test('an application keeps documents, one at a time', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, LIST, { heading: 'Applications' });
    await page.goto(DRAFT);
    await main(page).getByRole('link', { name: 'Add documents' }).click();
    await expect(heading(page, 'Add document')).toBeVisible();

    // As large as the platform takes: it has to pass the action's own limit too.
    await add(page, /Identity document/, png(5 * 1024 * 1024));
    await main(page)
      .getByLabel(/Valid until/)
      .fill('2031-02-13');
    await press(page, 'Add document');
    await expect(page.getByRole('tab', { name: 'Documents', selected: true })).toBeVisible();
    await expect(rows(page).filter({ hasText: 'Identity document' })).toContainText('13 Feb 2031');

    await main(page).getByRole('link', { name: 'Add document' }).click();
    await expect(heading(page, 'Add document')).toBeVisible();
    await add(page, /Proof of payment/);
    await press(page, 'Add document');
    await expect(heading(page, 'Edit document details')).toBeVisible();
    await main(page)
      .getByRole('textbox', { name: /Payment reference/ })
      .fill('RCPT 77');
    await press(page, 'Save changes');
    const proof = rows(page).filter({ hasText: 'RCPT 77' });
    await expect(proof).toBeVisible();

    await press(page, 'Remove Proof of payment');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
    await expect(proof).toHaveCount(0);
  });

  test('says at the field what is wrong with a file', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, LIST, { heading: 'Applications' });
    await page.goto(`${DRAFT}/edit/documents/new`);
    await expect(heading(page, 'Add document')).toBeVisible();
    const file = main(page).getByLabel(/^File/);
    await add(page, /Photo/, png(5 * 1024 * 1024 + 1));
    await press(page, 'Add document');
    await expect(file).toHaveAccessibleDescription(/larger than 5 MB/);
    // Named as an image, but it isn't one: only the platform can tell.
    await file.setInputFiles({ ...png(), buffer: Buffer.from('not an image') });
    await press(page, 'Add document');
    await expect(main(page).getByText(/isn't what its name says it is/)).toBeVisible();
  });

  test('downloads a document, and offers no more than the reader may open', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, '/members', { heading: 'Register' });
    await page.goto(`/members/${MEMBER_IDS.recorded}/documents`);
    await expect(mainText(page, /^PNG image, \d+ KB$/).first()).toBeVisible();
    const saving = page.waitForEvent('download');
    await press(page, 'Download Identity document');
    const saved = await saving;
    expect(saved.suggestedFilename()).toBe('identity-document.png');
    expect((await readFile(await saved.path())).subarray(1, 4).toString()).toBe('PNG');
    // An admitted member's documents can't be changed here.
    await expect(main(page).getByRole('button', { name: /^Remove/ })).toHaveCount(0);
  });

  test('withholds the rest from someone who only sees members', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-branch-scoped');
    await enterAdmin(page, '/members', { heading: 'Register' });
    await page.goto(`/members/${MEMBER_IDS.recorded}/documents`);
    await expect(main(page).getByRole('button', { name: 'Download Photo' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download Identity document' })).toHaveCount(0);
    await expect(mainText(page, 'Not shown to you')).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious or critical violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members');
      await enterAdmin(page, LIST, { heading: 'Applications' });
      const check = async () => {
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      };
      await page.goto(`${DRAFT}/edit/documents/new`);
      await add(page, /Proof of payment/);
      await check();
      await press(page, 'Add document');
      await expect(heading(page, 'Edit document details')).toBeVisible();
      await check();
      await page.goto(`${DRAFT}/documents`);
      await expect(rows(page)).toHaveCount(2);
      await check();
    });
  }
});
