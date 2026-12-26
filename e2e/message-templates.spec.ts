import { expect, test, type Page } from '@playwright/test';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  statusChip,
} from './support/admin';
import { authenticate, expectHydrated, selectMuiOption } from './support/auth';

const PATH = '/admin/message-templates';
const ADMITTED = `${PATH}/member-admitted/SMS/en`;
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

test.describe('message templates', () => {
  test('lists whose wording each message has, and filters it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'message-templates');
    await enterAdmin(page, PATH, { heading: 'Message templates' });
    await expect(mainText(page, '53 templates')).toBeVisible();
    const rows = main(page).getByRole('row');
    await expect(rows.nth(1)).toContainText('Member admittedSMSEnglishYour institution');
    await expect(rows.nth(2)).toContainText("Your institution's, off");
    await expect(rows.nth(4)).toContainText('Confirmation code');
    await expect(rows.nth(4)).toContainText("Platform's");

    await selectMuiOption(page, 'Language', /Swahili/);
    await expect(mainText(page, '26 templates')).toBeVisible();
    await expect(page).toHaveURL(/language=sw/);
  });

  test('rewrites a message, then switches the wording off', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'message-templates');
    await enterAdmin(page, `${PATH}/member-exited/EMAIL/en`, { heading: 'Member exited' });
    await expect(statusChip(page, "The platform's wording is sent")).toBeVisible();
    await main(page).getByRole('link', { name: 'Write your own wording' }).click();

    await expect(heading(page, 'Edit wording')).toBeVisible();
    // It starts from the platform's wording.
    await expect(main(page).getByLabel(/^Subject/)).toHaveValue('Membership ended');
    const text = main(page).getByLabel(/^Message/);
    await text.fill('Dear {member_name},\n\nPay by {due_date}.');
    await main(page).getByRole('button', { name: 'Save wording' }).click();
    await expect(mainText(page, '{due_date} can’t be used in this message.')).toBeVisible();
    await text.fill('Dear {member_name},\n\nThank you for your years with {society_name}.');
    await main(page).getByRole('button', { name: 'Save wording' }).click();

    await expect(heading(page, 'Member exited')).toBeVisible();
    await expect(statusChip(page, 'Your wording is sent')).toBeVisible();
    await expect(mainText(page, /Thank you for your years with \{society_name\}\./)).toBeVisible();

    await main(page).getByRole('link', { name: 'Edit your wording' }).click();
    await main(page).getByRole('checkbox', { name: 'Send this wording' }).uncheck();
    await main(page).getByRole('button', { name: 'Save wording' }).click();
    await expect(statusChip(page, "The platform's wording is sent")).toBeVisible();
    await expect(mainText(page, /Switched off, so it is not sent\./)).toBeVisible();
  });

  test('keeps a wording somebody else saved in the meantime', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'message-templates');
    await enterAdmin(page, `${ADMITTED}/edit`, { heading: 'Edit wording' });
    const other = await context.newPage();
    await other.goto(`${ADMITTED}/edit`);
    const theirs = main(other).getByLabel(/^Message/);
    // Text typed before React takes the field over is put in front of the wording, not in its place.
    await expectHydrated(theirs);
    await theirs.fill('Theirs, {member_name}.');
    await other.getByRole('main').getByRole('button', { name: 'Save wording' }).click();
    await expect(heading(other, 'Member admitted')).toBeVisible();

    await main(page)
      .getByLabel(/^Message/)
      .fill('Mine, {member_name}.');
    await main(page).getByRole('button', { name: 'Save wording' }).click();
    await expect(mainText(page, /This wording changed after you opened this page/)).toBeVisible();
    await main(page).getByRole('link', { name: 'Reload without saving' }).click();
    await expect(main(page).getByLabel(/^Message/)).toHaveValue('Theirs, {member_name}.');
  });

  test('says when the pack does not use the language', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'message-templates');
    await enterAdmin(page, `${PATH}/member-admitted/SMS/sw/edit`, { heading: 'Edit wording' });
    await main(page)
      .getByLabel(/^Message/)
      .fill('Karibu {member_name}.');
    await main(page).getByRole('button', { name: 'Save wording' }).click();
    await expect(mainText(page, /regulatory pack doesn't use this language/)).toBeVisible();
    await expect(main(page).getByLabel(/^Message/)).toHaveValue('Karibu {member_name}.');

    // One written before the pack dropped the language can still be switched off.
    await page.goto(`${PATH}/member-exited/SMS/sw`);
    await expect(statusChip(page, 'Your wording is sent')).toBeVisible();
    await main(page).getByRole('link', { name: 'Edit your wording' }).click();
    await main(page).getByRole('checkbox', { name: 'Send this wording' }).uncheck();
    await main(page).getByRole('button', { name: 'Save wording' }).click();
    await expect(statusChip(page, "The platform's wording is sent")).toBeVisible();
  });

  test('is closed to a person without the permission', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'message-templates-denied');
    await enterAdmin(page, PATH, { heading: 'Message templates' });
    await expect(mainText(page, "You don't have permission")).toBeVisible();
    await expect(page.getByRole('link', { name: 'Message templates' })).toHaveCount(0);
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious or critical accessibility violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'message-templates');
      await enterAdmin(page, PATH, { heading: 'Message templates' });
      for (const [path, name] of [
        [PATH, 'Message templates'],
        [ADMITTED, 'Member admitted'],
        [`${ADMITTED}/edit`, 'Edit wording'],
      ] as const) {
        await page.goto(path);
        await expect(heading(page, name)).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
