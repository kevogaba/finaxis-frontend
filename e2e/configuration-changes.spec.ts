import { expect, test, type Page } from '@playwright/test';
import { enterAdmin, expectNoSeriousOrCriticalViolations, mainText } from './support/admin';
import { authenticate } from './support/auth';

const PATH = '/admin/configuration-changes';
const enter = (page: Page) => enterAdmin(page, PATH, { heading: 'Configuration changes' });

test.describe('configuration changes (the tenant log)', () => {
  test('lists the changes newest first, hiding a sensitive value and naming the approver', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'configuration-changes');
    await enter(page);

    await expect(
      page
        .getByRole('navigation', { name: 'Administration' })
        .getByRole('link', { name: 'Change history' }),
    ).toBeVisible();
    await expect(mainText(page, '8 changes')).toBeVisible();
    const table = page.getByRole('main').getByRole('table', { name: 'Configuration changes' });
    // One header row and eight changes.
    await expect(table.getByRole('row')).toHaveCount(9);
    // The default page size is 20, one of the rows-per-page options.
    await expect(
      page.getByRole('main').getByRole('combobox', { name: /rows per page/i }),
    ).toHaveText('20');

    const rows = table.getByRole('row');
    await expect(rows.nth(1)).toContainText('07 Sep 2026');
    await expect(rows.nth(1)).toContainText('Backend Jane Manager');
    await expect(rows.nth(1)).toContainText('Setting');
    await expect(rows.nth(1)).toContainText('audit_retention_days');
    await expect(rows.nth(1)).toContainText('Changed');
    await expect(rows.nth(1)).toContainText('2555');
    await expect(rows.nth(1)).toContainText('3650');
    // A setting has no approver.
    await expect(rows.nth(1)).not.toContainText('Approved by');

    // A masked value reads Hidden on both sides, with no approver for a setting.
    await expect(rows.nth(2)).toContainText('webhook_signing_secret');
    await expect(rows.nth(2)).toContainText('Hidden');
    await expect(rows.nth(2)).not.toContainText('REDACTED');
    await expect(rows.nth(2)).not.toContainText('Approved by');

    // An ADD has no old side (a dash).
    await expect(rows.nth(3)).toContainText('Added');
    await expect(rows.nth(3)).toContainText('Cash at bank');

    // The closure and the regulatory pack binding were approved by a second person.
    await expect(rows.nth(5)).toContainText('Approved by Second Checker');
    await expect(rows.nth(7)).toContainText('Regulatory pack binding');
    await expect(rows.nth(7)).toContainText('Approved by Second Checker');

    // A JSON null old value reads Empty.
    await expect(rows.nth(8)).toContainText('Empty');
  });

  test('keeps the entity filter in the URL and lists only its changes', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'configuration-changes');
    await enter(page);
    await page.goto(`${PATH}?entityType=GL_ACCOUNT`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Configuration changes' }),
    ).toBeVisible();
    await expect(mainText(page, '1 change')).toBeVisible();
    const table = page.getByRole('main').getByRole('table', { name: 'Configuration changes' });
    await expect(table.getByRole('row')).toHaveCount(2);
    await expect(table).toContainText('Cash at bank');
  });

  test('opens a change in a drawer with its full values and no Metadata block, and closes back to the list', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'configuration-changes');
    await enter(page);

    await page
      .getByRole('main')
      .getByRole('link', { name: /View change: Changed webhook_signing_secret, 06 Sep 2026/ })
      .click();
    const drawer = page.getByRole('dialog');
    await expect(
      drawer.getByRole('heading', { level: 2, name: 'Changed · webhook_signing_secret' }),
    ).toBeVisible();
    await expect(drawer).toContainText('Hidden');
    await expect(drawer.getByRole('heading', { name: 'Metadata' })).toHaveCount(0);
    await drawer.getByRole('button', { name: 'Close' }).click();
    await expect(drawer).toHaveCount(0);
    await expect(page).not.toHaveURL(/event=/);
  });

  test('says so when the change named in the URL is not on the page', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'configuration-changes');
    await enter(page);
    await page.goto(`${PATH}?event=00000000-0000-4000-8000-00000000ffff`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Configuration changes' }),
    ).toBeVisible();
    await expect(
      page.getByRole('main').getByText('That change is not on this page.'),
    ).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('shows the forbidden state, and hides the nav item, without config_change.view', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'configuration-changes-denied');
    await enter(page);

    await expect(page.getByRole('main').getByText("You don't have permission")).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Administration' })
        .getByRole('link', { name: 'Change history' }),
    ).toHaveCount(0);
  });

  test('passes an accessibility scan of the list', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'configuration-changes');
    await enter(page);
    await expect(mainText(page, '8 changes')).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
  });
});
