import { expect, test, type Page } from '@playwright/test';
import { enterAdmin, expectNoSeriousOrCriticalViolations } from './support/admin';
import { authenticate, clickInMuiPopover, expectHydrated } from './support/auth';
import { ROLE_SCENARIO_IDS } from './fake-api/scenarios.mts';

// The question asked before a page with unsaved changes is left (docs/ui-patterns.md, "Unsaved
// changes"), on one form: every form holds its changes through the same hook.

const RECORD = `/admin/roles/${ROLE_SCENARIO_IDS.opsSupervisor}`;
const NAME = 'Operations lead';

const question = (page: Page) => page.getByRole('alertdialog', { name: 'Leave without saving?' });
const roleName = (page: Page) => page.getByRole('textbox', { name: 'Role name' });
const rail = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Administration' }).getByRole('link', { name, exact: true });

/** Opens the role's edit page from its record, so that Back leads to the record. */
async function openForm(page: Page): Promise<void> {
  await enterAdmin(page, RECORD, { heading: 'Operations supervisor' });
  await page.getByRole('main').getByRole('link', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Edit role' })).toBeVisible();
  await expectHydrated(roleName(page));
}

async function changeName(page: Page): Promise<void> {
  await roleName(page).fill(NAME);
  await expect(roleName(page)).toHaveValue(NAME);
}

test.describe('unsaved changes', () => {
  test.beforeEach(async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await openForm(page);
  });

  test('a link asks first: Stay keeps what was typed and the focus, Leave goes there', async ({
    page,
  }) => {
    await changeName(page);

    await rail(page, 'Branches').click();
    await expect(question(page)).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
    await page.getByRole('button', { name: 'Stay on this page' }).click();
    await expect(question(page)).toHaveCount(0);
    await expect(rail(page, 'Branches')).toBeFocused();
    await expect(roleName(page)).toHaveValue(NAME);

    await rail(page, 'Branches').click();
    await page.keyboard.press('Escape');
    await expect(question(page)).toHaveCount(0);
    await expect(page).toHaveURL(`${RECORD}/edit`);

    await rail(page, 'Branches').click();
    await page.getByRole('button', { name: 'Leave page' }).click();
    await expect(page).toHaveURL('/admin/branches');
    await rail(page, 'Settings').click();
    await expect(page).toHaveURL('/admin/settings');
    await expect(question(page)).toHaveCount(0);
  });

  test('the browser Back button asks first, and Leave completes the same step back', async ({
    page,
  }) => {
    await changeName(page);

    await page.evaluate(() => {
      history.back();
    });
    await expect(question(page)).toBeVisible();
    await expect(page).toHaveURL(`${RECORD}/edit`);
    await page.getByRole('button', { name: 'Stay on this page' }).click();
    await expect(question(page)).toHaveCount(0);
    await expect(roleName(page)).toHaveValue(NAME);

    await page.evaluate(() => {
      history.back();
    });
    await page.getByRole('button', { name: 'Leave page' }).click();
    await expect(page).toHaveURL(RECORD);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Operations supervisor' }),
    ).toBeVisible();
  });

  test('reloading the tab brings up the browser’s own question', async ({ page }) => {
    await changeName(page);

    const asked = page.waitForEvent('dialog');
    const reload = page.evaluate(() => {
      location.reload();
    });
    const dialog = await asked;
    expect(dialog.type()).toBe('beforeunload');
    await dialog.dismiss();
    await reload;
    await expect(roleName(page)).toHaveValue(NAME);
  });

  test('the shell controls that are not links ask too', async ({ page }) => {
    await changeName(page);

    await page.getByRole('button', { name: /Switch organi[sz]ation|Greenfield/ }).click();
    await expect(question(page)).toBeVisible();
    await page.getByRole('button', { name: 'Stay on this page' }).click();
    await expect(question(page)).toHaveCount(0);

    await page.getByRole('button', { name: /backend\.jane/ }).click();
    await clickInMuiPopover(page.getByRole('button', { name: 'Log out' }));
    await expect(question(page)).toBeVisible();
    await page.getByRole('button', { name: 'Stay on this page' }).click();
    await expect(question(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Log out' })).toBeEnabled();
  });

  test('nothing asks after a save, or when nothing was changed', async ({ page }) => {
    await page.getByRole('main').getByRole('link', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(RECORD);
    await page.getByRole('main').getByRole('link', { name: 'Edit', exact: true }).click();
    await expectHydrated(roleName(page));

    await changeName(page);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
    await expect(question(page)).toHaveCount(0);
  });
});
