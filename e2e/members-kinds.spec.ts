import { expect, test, type Page } from '@playwright/test';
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

const LIST = '/members/applications';
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const save = (page: Page) => main(page).getByRole('button', { name: 'Save changes' }).click();

async function start(page: Page, type: RegExp, name: string) {
  await page.goto(`${LIST}/new`);
  await selectMuiOption(page, 'Member type', type);
  await expect(main(page).getByLabel(/First name/)).toHaveCount(0);
  await main(page).getByRole('textbox', { name: /^Name/ }).fill(name);
  await main(page)
    .getByLabel(/Home branch/)
    .fill('Head');
  await page.getByRole('option', { name: 'Head Office' }).click();
  await main(page).getByRole('button', { name: 'Start application' }).click();
  await expect(heading(page, name)).toBeVisible();
}

test.describe('joint, group and corporate members', () => {
  test('a group applies by its name, with a registration number and no next of kin', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, LIST, { heading: 'Applications' });
    await start(page, /Group/, 'Umoja Group');

    await expect(mainText(page, 'Not started')).toHaveCount(5);
    await openSection(page, 'Profile', 'Signatories');
    await expect(page.getByRole('tab', { name: 'Employment' })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Next of kin and nominees' })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Overview' }).click();

    await main(page).getByRole('link', { name: 'Edit name and membership' }).click();
    await main(page).getByRole('textbox', { name: /^Name/ }).fill('Umoja Women');
    await save(page);
    await expect(heading(page, 'Umoja Women')).toBeVisible();

    await main(page).getByRole('link', { name: 'Add identity and contacts' }).first().click();
    await expect(heading(page, 'Edit identity and contacts')).toBeVisible();
    await expect(main(page).getByLabel('National ID')).toHaveCount(0);
    await main(page).getByLabel('Registration number').fill('CS/1234');
    await save(page);
    await expect(mainText(page, 'Not started')).toHaveCount(4);
    await expect(mainText(page, 'Needs a tax number.')).toBeVisible();

    // The addresses go with the name, which the platform needs on every save.
    await main(page).getByRole('link', { name: 'Add addresses' }).click();
    await main(page)
      .getByLabel(/Line 1/)
      .fill('1 Example Lane');
    // The institution's own country is there already.
    await expect(main(page).getByRole('combobox', { name: /Country/ })).toHaveValue('Kenya');
    await main(page).getByRole('button', { name: 'Continue' }).click();
    await main(page).getByRole('button', { name: 'Save addresses' }).click();
    await expect(mainText(page, '1 Example Lane')).toBeVisible();
    await expect(heading(page, 'Umoja Women')).toBeVisible();
  });

  test('a group records the permission it needs to join', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, LIST, { heading: 'Applications' });
    await start(page, /Group/, 'Umoja Group');
    await main(page).getByRole('link', { name: 'Add documents' }).click();
    await expect(heading(page, 'Add document')).toBeVisible();
    await selectMuiOption(page, 'Document', /Permission to join/);
    await expect(mainText(page, /What allows this group or company to join/)).toBeVisible();
    await expect(main(page).getByLabel(/Valid until/)).toHaveCount(0);
    await main(page)
      .getByLabel(/^File/)
      .setInputFiles({
        name: 'resolution.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.7 resolution'),
      });
    await main(page).getByRole('button', { name: 'Add document' }).click();
    await expect(page.getByRole('tab', { name: 'Documents', selected: true })).toBeVisible();
    await expect(
      main(page).getByRole('table', { name: 'Documents' }).getByRole('row'),
    ).toContainText(['', 'Permission to join']);
  });

  test('a joint account can hold an email address only, and nothing waits for it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, LIST, { heading: 'Applications' });
    await start(page, /Joint/, 'Amina and Juma Example');
    await expect(main(page).getByRole('link', { name: 'Add identity and contacts' })).toHaveCount(
      1,
    );
    await main(page).getByRole('link', { name: 'Add identity and contacts' }).click();
    await expect(heading(page, 'Edit identity and contacts')).toBeVisible();
    await expect(main(page).getByRole('textbox')).toHaveCount(1);
    await main(page).getByLabel('Email').fill('joint@example.org');
    await save(page);
    await openSection(page, 'Profile', 'Identity and contacts');
    await expect(mainText(page, 'joint@example.org')).toBeVisible();

    // A page for a person's details leads back to the record.
    await page.goto(`${new URL(page.url()).pathname.replace('/identity', '')}/edit/personal`);
    await expect(heading(page, 'Amina and Juma Example')).toBeVisible();
  });

  test('offers no choice of type where the by-laws admit people alone', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-individuals-only');
    await enterAdmin(page, LIST, { heading: 'Applications' });
    await page.goto(`${LIST}/new`);
    await expect(main(page).getByLabel(/First name/)).toBeVisible();
    await expect(main(page).getByLabel(/Member type/)).toHaveCount(0);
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
      await page.goto(`${LIST}/new`);
      await selectMuiOption(page, 'Member type', /Corporate/);
      await expect(main(page).getByRole('textbox', { name: /^Name/ })).toBeVisible();
      await check();
      await start(page, /Corporate/, 'Example Traders Limited');
      await check();
      const record = new URL(page.url()).pathname;
      for (const [path, title] of [
        [`${record}/edit/name`, 'Edit name and membership'],
        [`${record}/edit/identity`, 'Edit identity and contacts'],
      ] as const) {
        await page.goto(path);
        await expect(heading(page, title)).toBeVisible();
        await check();
      }
    });
  }
});
