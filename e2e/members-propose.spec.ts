import { expect, test, type Page } from '@playwright/test';
import { CHANGE_IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  openSection,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const RECORD = `/members/${MEMBER_IDS.recorded}`;
const main = (page: Page) => page.getByRole('main');
const table = (page: Page, name: string) => main(page).getByRole('table', { name });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const press = (page: Page, name: string) => main(page).getByRole('button', { name }).click();
const follow = (page: Page, name: string) => main(page).getByRole('link', { name }).click();
const pdf = { name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7') };

test.describe('proposing a change to a member', () => {
  test('proposes personal details, and leaves the record as it is', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, RECORD, { heading: 'Achieng Sample' });
    await follow(page, 'Edit personal details');
    await expect(heading(page, 'Edit personal details')).toBeVisible();
    await expect(mainText(page, /until a second person approves it/)).toBeVisible();
    // Nothing differs yet, so there is nothing to send.
    await press(page, 'Propose change');
    await expect(mainText(page, /Nothing here differs from the record/)).toBeVisible();
    await main(page).getByRole('textbox', { name: 'Occupation' }).fill('Head teacher');
    await press(page, 'Propose change');

    await expect(heading(page, 'Achieng Sample')).toBeVisible();
    await expect(mainText(page, /somebody else has to approve it/)).toBeVisible();
    await expect(table(page, 'Name and personal details').getByRole('row')).toHaveCount(2);
    await expect(table(page, 'Name and personal details')).toContainText('Head teacher');
    // One change at a time: the record says so, and offers no other.
    await page.goto(RECORD);
    await expect(mainText(page, /waiting for a second person/)).toBeVisible();
    await expect(mainText(page, 'Teacher')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Edit personal details' })).toHaveCount(0);
    await page.goto(`${RECORD}/edit/personal`);
    await expect(mainText(page, 'Another change is waiting')).toBeVisible();
  });

  test('adds the document that a change of signatories needs, and takes it off', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, '/members', { heading: 'Register' });
    await page.goto('/members?member_type=CORPORATE');
    await follow(page, 'Umoja Example Traders Ltd');
    await openSection(page, 'Profile', 'Signatories');
    await follow(page, 'Edit signing rule');
    await selectMuiOption(page, 'Who has to sign', /All/);
    await press(page, 'Propose change');

    await expect(mainText(page, /can’t be approved yet.*Needs a signing mandate/)).toBeVisible();
    await follow(page, 'Add document');
    await selectMuiOption(page, 'Document', /Signing mandate/);
    await main(page).locator('input[type="file"]').setInputFiles(pdf);
    await press(page, 'Add document');
    await expect(table(page, 'Documents')).toContainText('Signing mandate');
    await expect(main(page).getByText(/Needs a signing mandate/)).toHaveCount(0);

    await press(page, 'Remove Signing mandate');
    await page
      .getByRole('alertdialog', { name: 'Remove Signing mandate?' })
      .getByRole('button', { name: 'Remove' })
      .click();
    await expect(mainText(page, 'No documents yet')).toBeVisible();
    await expect(mainText(page, /Needs a signing mandate/)).toBeVisible();
  });

  test('proposes a new document in the place of one on record', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${RECORD}/documents`, { heading: 'Achieng Sample' });
    await expect(main(page).getByRole('button', { name: /^Remove/ })).toHaveCount(0);
    await follow(page, 'Add document');
    await selectMuiOption(page, 'Document', /Identity document/);
    await main(page).locator('input[type="file"]').setInputFiles(pdf);
    await selectMuiOption(page, 'Takes the place of', /Identity document added/);
    await press(page, 'Propose change');
    await expect(table(page, 'Documents').getByRole('row').nth(1)).toContainText(
      /Identity document added 12 Jan 2026/,
    );
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious violations and no sideways scroll (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members-changes');
      const waiting = RECORD.replace(/\d{12}$/, '000000000003');
      await enterAdmin(page, RECORD, { heading: 'Achieng Sample' });
      for (const [path, title] of [
        [`${waiting}/edit/name`, 'Edit name and membership'],
        [`${waiting}/edit/documents/new`, 'Add document'],
        [`${RECORD}/edit/name`, 'Edit name and membership'],
        [`${RECORD}/changes/${CHANGE_IDS.toDecide}/documents/new`, 'Add document'],
      ] as const) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
