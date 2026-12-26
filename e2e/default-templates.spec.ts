import { expect, test, type Page } from '@playwright/test';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate, expectHydrated, selectMuiOption } from './support/auth';

const PATH = '/platform-admin/message-templates';
const ADMITTED = `${PATH}/member-admitted/SMS/en`;
const main = (page: Page) => page.getByRole('main');
const enter = (page: Page, path: string, name: string) =>
  enterAdmin(page, path, { heading: name, organisation: /Platform/, branch: null });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

test.describe('the platform’s default message templates', () => {
  test('finds a default and rewrites it for every institution', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'default-templates');
    await enter(page, PATH, 'Message templates');
    await expect(mainText(page, '50 templates')).toBeVisible();
    await expect(main(page).getByRole('columnheader', { name: 'Wording' })).toHaveCount(0);
    await selectMuiOption(page, 'Message', /^Member admitted$/);
    await expect(mainText(page, '4 templates')).toBeVisible();
    await main(page)
      .getByRole('row', { name: /Email English/ })
      .getByRole('link')
      .click();

    await expect(heading(page, 'Member admitted')).toBeVisible();
    await main(page).getByRole('link', { name: 'Edit wording' }).click();
    await expect(heading(page, 'Edit wording')).toBeVisible();
    await expect(main(page).getByRole('checkbox')).toHaveCount(0);
    const text = main(page).getByLabel(/^Message/);
    await text.fill('Dear {member_name}, pay by {due_date}.');
    await main(page).getByRole('button', { name: 'Save wording' }).click();
    await expect(mainText(page, '{due_date} can’t be used in this message.')).toBeVisible();
    await text.fill('Dear {member_name}, you are member {member_number}.');
    await main(page).getByRole('button', { name: 'Save wording' }).click();

    await expect(heading(page, 'Member admitted')).toBeVisible();
    await expect(
      mainText(page, 'Dear {member_name}, you are member {member_number}.'),
    ).toBeVisible();
  });

  test('keeps a default somebody else saved in the meantime', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'default-templates');
    await enter(page, `${ADMITTED}/edit`, 'Edit wording');
    const other = await context.newPage();
    await other.goto(`${ADMITTED}/edit`);
    const theirs = main(other).getByLabel(/^Message/);
    await expectHydrated(theirs);
    await theirs.fill('Theirs, {member_name}.');
    await main(other).getByRole('button', { name: 'Save wording' }).click();
    await expect(heading(other, 'Member admitted')).toBeVisible();

    await main(page)
      .getByLabel(/^Message/)
      .fill('Mine, {member_name}.');
    await main(page).getByRole('button', { name: 'Save wording' }).click();
    await expect(mainText(page, /This wording changed after you opened this page/)).toBeVisible();
    await main(page).getByRole('link', { name: 'Reload without saving' }).click();
    await expect(main(page).getByLabel(/^Message/)).toHaveValue('Theirs, {member_name}.');
  });

  test('can be read without being changed', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'default-templates-read-only');
    await enter(page, ADMITTED, 'Member admitted');
    await expect(mainText(page, "The platform's wording")).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Edit wording' })).toHaveCount(0);
    await page.goto(`${ADMITTED}/edit`);
    await expect(mainText(page, "You don't have permission")).toBeVisible();
    await expect(main(page).getByLabel(/^Message/)).toHaveCount(0);
  });

  test('is closed without the view', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'platform-operator');
    await enter(page, PATH, 'Message templates');
    await expect(mainText(page, "You don't have permission")).toBeVisible();
    await expect(page.getByRole('link', { name: 'Message templates' })).toHaveCount(0);
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious violations and no sideways scroll (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'default-templates');
      await enter(page, PATH, 'Message templates');
      for (const [path, name] of [
        [PATH, 'Message templates'],
        [ADMITTED, 'Member admitted'],
        [`${ADMITTED}/edit`, 'Edit wording'],
      ] as const) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: name })).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
