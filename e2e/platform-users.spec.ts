import { expect, test, type Page } from '@playwright/test';
import { enterAdmin, mainText, openRecord, rowsOf } from './support/admin';
import { authenticate, expectHydrated, selectMuiOption } from './support/auth';
import { IDS, RECORD_SCENARIO_IDS as R, TENANT_SCENARIO_IDS as T } from './fake-api/scenarios.mts';

/** A platform page through context selection (the operator's one branch is picked by itself). */
const enterPlatform = (page: Page, pathname: string, heading: string | RegExp) =>
  enterAdmin(page, pathname, { heading, organisation: /Platform/, branch: null });

const param = (page: Page, name: string) => new URL(page.url()).searchParams.get(name);
const expectParam = (page: Page, name: string, value: string | null) =>
  expect.poll(() => param(page, name), { message: `the "${name}" query parameter` }).toBe(value);

/** The value beside a fact's label on the account record. */
const fact = (page: Page, label: string) =>
  page
    .getByRole('main')
    .locator('dt', { hasText: new RegExp(`^${label}$`) })
    .locator('+ dd');

const toast = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text });

test.describe('platform users: the directory (BG-10)', () => {
  test.use({ timezoneId: 'Africa/Nairobi' });

  test('searches accounts across institutions and keeps the search in the URL', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records');
    await enterPlatform(page, '/platform-admin/users', 'Users');

    await expect(
      mainText(page, 'Everyone with an account, across all institutions.'),
    ).toBeVisible();
    // Accounts of Acme, Pwani and the platform organisation in one list: a first page of ten.
    await expect(rowsOf(page, 'Users')).toHaveCount(11);
    await expect(mainText(page, '10 users', { exact: true })).toBeVisible();

    const search = page.getByRole('searchbox', { name: 'Search' });
    await expectHydrated(search);
    await search.fill('mensah');
    await search.press('Enter');
    await expectParam(page, 'q', 'mensah');
    await expect(rowsOf(page, 'Users')).toHaveCount(2);
    const row = rowsOf(page, 'Users').nth(1);
    await expect(row).toContainText('Esi Mensah');
    await expect(row).toContainText('esi.mensah@acme.example');
    // Esi belongs to Acme and Pwani: the count of institutions, right-aligned.
    await expect(row.getByRole('cell', { name: '2', exact: true })).toBeVisible();
    await expect(mainText(page, '1 user', { exact: true })).toBeVisible();

    // A search that no account matches says so, and a failed read is never shown as this.
    await search.fill('no-such-person');
    await search.press('Enter');
    await expect(mainText(page, 'No users match these filters.')).toBeVisible();
  });

  test('filters by account status and by an institution the account belongs to', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records');
    await enterPlatform(page, '/platform-admin/users', 'Users');

    await selectMuiOption(page, 'Institution', /^Pwani Fishermen SACCO$/);
    await expectParam(page, 'organisationId', T.pwani);
    await expect(rowsOf(page, 'Users')).toHaveCount(2);
    await expect(rowsOf(page, 'Users').nth(1)).toContainText('Esi Mensah');

    // The platform organisation is on offer too, and its members are listed.
    await selectMuiOption(page, 'Institution', /^Platform$/);
    await expectParam(page, 'organisationId', IDS.platformOrganisation);
    await expect(rowsOf(page, 'Users')).toHaveCount(4);

    await selectMuiOption(page, 'Institution', /^All institutions$/);
    await expectParam(page, 'organisationId', null);
    await selectMuiOption(page, 'Account status', /^Suspended$/);
    await expectParam(page, 'userStatus', 'SUSPENDED');
    await expect(rowsOf(page, 'Users')).toHaveCount(3);
    await expect(mainText(page, '2 users', { exact: true })).toBeVisible();
  });

  test('sorts by a header, keeping the filter, and opens an account from its name', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records');
    await enterPlatform(page, '/platform-admin/users', 'Users');
    // Context selection drops a deep link's query string: the filter is navigated to.
    await page.goto('/platform-admin/users?userStatus=SUSPENDED');
    await expect(rowsOf(page, 'Users')).toHaveCount(3);

    await page.getByRole('table', { name: 'Users' }).getByRole('link', { name: 'Email' }).click();
    await expectParam(page, 'sortBy', 'email');
    await expectParam(page, 'sortDir', 'ASC');
    expect(param(page, 'userStatus')).toBe('SUSPENDED');
    await expect(rowsOf(page, 'Users').nth(1)).toContainText('baraka.mwita@acme.example');

    await openRecord(page, 'Users', 'Baraka Mwita');
    await expect(page).toHaveURL(new RegExp(`/platform-admin/users/${R.baraka}$`));
  });
});

test.describe('platform users: the account record (BG-10, BG-17)', () => {
  test.use({ timezoneId: 'Africa/Nairobi' });

  test("shows the phone, the last sign-in and the account's institutions", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records');
    await enterPlatform(page, `/platform-admin/users/${R.esi}`, 'Esi Mensah');

    await expect(fact(page, 'Phone')).toHaveText('+254712000140');
    // UTC, whatever the viewer's zone.
    await expect(fact(page, 'Last sign-in')).toHaveText('25 Nov 2026, 09:30 UTC');
    const table = page.getByRole('table', { name: 'Institutions' });
    await expect(table.getByRole('row')).toHaveCount(3);
    await expect(table.getByRole('link', { name: 'Acme SACCO' })).toBeVisible();
    await expect(table.getByRole('link', { name: 'Pwani Fishermen SACCO' })).toBeVisible();
    await expect(page.getByText(/Shows the newest \d+ of \d+ memberships/)).toHaveCount(0);

    // An account with no phone and no sign-in reads "—" and "Never", never a blank or "null".
    await page.goto(`/platform-admin/users/${R.achieng}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Achieng Odera' })).toBeVisible();
    await expect(fact(page, 'Phone')).toHaveText('—');
    await expect(fact(page, 'Last sign-in')).toHaveText('Never');
    await expect(page.getByRole('main')).not.toContainText(/undefined|null/);
  });

  test("opens the user's record at an institution from its row; the platform row is not a link", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records');
    await enterPlatform(page, `/platform-admin/users/${IDS.jane}`, 'Backend Jane Manager');

    const table = page.getByRole('table', { name: 'Institutions' });
    // The platform organisation's own membership is listed, as text: it is this record.
    await expect(table.getByText('Platform', { exact: true })).toBeVisible();
    await expect(table.getByRole('link', { name: 'Platform', exact: true })).toHaveCount(0);

    await table.getByRole('link', { name: 'Acme SACCO' }).click();
    await expect(page).toHaveURL(
      new RegExp(`/platform-admin/tenants/${IDS.acme}/users/${IDS.jane}$`),
    );
    await expect(
      page.getByRole('heading', { level: 1, name: 'Backend Jane Manager' }),
    ).toBeVisible();
    await expect(mainText(page, 'Membership in Acme SACCO')).toBeVisible();
  });

  test('edits the display name and the phone, and the directory shows the new name', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records');
    await enterPlatform(page, `/platform-admin/users/${R.achieng}`, 'Achieng Odera');

    const trigger = page.getByRole('button', { name: 'Edit profile', exact: true });
    await expectHydrated(trigger);
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: "Edit Achieng Odera's profile" });
    await expect(dialog.getByRole('textbox', { name: 'Phone' })).toHaveValue('');
    await expect(dialog.getByText('A phone can be changed but not removed.')).toBeVisible();
    await dialog.getByRole('textbox', { name: /^Display name/ }).fill('Achieng Odera-Wanjiru');
    // No country is assumed for a first phone; choosing one reads a number as it is dialled.
    await dialog.getByRole('combobox', { name: 'Country code' }).fill('kenya');
    await page.getByRole('option', { name: 'Kenya (+254)' }).click();
    await dialog.getByRole('textbox', { name: 'Phone' }).fill('0712 345 678');
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(toast(page, 'Profile updated')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Achieng Odera-Wanjiru' }),
    ).toBeVisible();
    await expect(fact(page, 'Phone')).toHaveText('+254712345678');

    await page.goto('/platform-admin/users?q=wanjiru');
    await expect(rowsOf(page, 'Users')).toHaveCount(2);
    await expect(rowsOf(page, 'Users').nth(1)).toContainText('Achieng Odera-Wanjiru');
  });

  test('keeps what was typed when the phone cannot be one', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records');
    await enterPlatform(page, `/platform-admin/users/${R.esi}`, 'Esi Mensah');

    const trigger = page.getByRole('button', { name: 'Edit profile', exact: true });
    await expectHydrated(trigger);
    await trigger.click();
    // The whole country code can be read, not cut short by the field's buttons.
    const code = page.getByRole('dialog').getByRole('combobox', { name: 'Country code' });
    await expect(code).toHaveValue('KE +254');
    expect(await code.evaluate((input) => input.scrollWidth - input.clientWidth)).toBe(0);
    const dialog = page.getByRole('dialog', { name: "Edit Esi Mensah's profile" });
    await dialog.getByRole('textbox', { name: 'Phone' }).fill('0712 00014');
    await dialog.getByRole('button', { name: 'Save' }).click();

    const phone = dialog.getByRole('textbox', { name: 'Phone' });
    await expect(phone).toHaveAccessibleDescription(
      'Enter a valid phone number. Check the country code and the number of digits.',
    );
    await expect(phone).toBeFocused();
    await expect(phone).toHaveValue('0712 00014');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await expect(fact(page, 'Phone')).toHaveText('+254712000140');
  });

  test('says nothing changed when it is saved as it opened', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records');
    await enterPlatform(page, `/platform-admin/users/${R.esi}`, 'Esi Mensah');

    const trigger = page.getByRole('button', { name: 'Edit profile', exact: true });
    await expectHydrated(trigger);
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: "Edit Esi Mensah's profile" });
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(dialog.getByRole('alert')).toContainText('Change the name or phone first.');
    await expect(dialog).toBeVisible();
  });

  test('hides Edit profile from a role without user.update', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records-read-only');
    await enterPlatform(page, `/platform-admin/users/${R.esi}`, 'Esi Mensah');

    // The record has rendered (its facts and institutions), so the absence below is real.
    await expect(fact(page, 'Phone')).toHaveText('+254712000140');
    await expect(page.getByRole('button', { name: 'Edit profile' })).toHaveCount(0);
  });

  test('never offers Edit profile on a deactivated account', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records');
    await enterPlatform(page, `/platform-admin/users/${R.faraji}`, 'Faraji Juma');

    await expect(fact(page, 'Account')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit profile' })).toHaveCount(0);
  });

  test('answers an unknown account with not-found', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records');
    await enterPlatform(page, '/platform-admin/users', 'Users');

    await page.goto('/platform-admin/users/17000000-0000-4000-8000-0000000000ee');
    await expect(
      page.getByRole('heading', { level: 1, name: "We couldn't find that page" }),
    ).toBeVisible();
  });

  test('holds a 100-character institution name inside its card at 375 px', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records');
    await enterPlatform(page, `/platform-admin/users/${R.nyokabi}`, /^Nyokabi Wairimu/);
    await page.setViewportSize({ width: 375, height: 812 });

    const table = page.getByRole('table', { name: 'Institutions' });
    const name = table.getByRole('link', { name: /^Nairobi Metropolitan/ });
    await expect(name).toBeVisible();
    // The name truncates inside its cell, and the page itself never scrolls sideways.
    await expect
      .poll(async () => (await name.boundingBox())?.width ?? 0)
      .toBeLessThanOrEqual(0.6 * 375 + 1);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
});
