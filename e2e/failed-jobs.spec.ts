import { expect, test, type Page } from '@playwright/test';
import { enterAdmin, expectNoSeriousOrCriticalViolations, mainText } from './support/admin';
import { authenticate } from './support/auth';

const PATH = '/platform-admin/failed-jobs';
const enter = (page: Page) =>
  enterAdmin(page, PATH, { heading: 'Failed jobs', organisation: /Platform/, branch: null });
const jobTable = (page: Page) =>
  page.getByRole('main').getByRole('table', { name: 'Failed jobs', exact: true });
const toast = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text });

test.describe('failed background jobs (platform ADR 0063 decision 13)', () => {
  test('lists what failed, why and when, a page at a time', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'failed-jobs');
    await enter(page);

    await expect(mainText(page, '13 failed jobs')).toBeVisible();
    const rows = jobTable(page).getByRole('row');
    await expect(rows).toHaveCount(11);
    await expect(rows.nth(1)).toContainText('Create a sign-in account');
    await expect(rows.nth(1)).toContainText('The service was down or too slow to answer.');
    await expect(rows.nth(1)).toContainText('23 Dec 2026, 22:28 UTC');
    await expectNoSeriousOrCriticalViolations(page);

    await page.getByRole('main').getByRole('button', { name: 'Next page' }).click();
    await expect(page).toHaveURL(/page=1/);
    await expect(rows).toHaveCount(4);
  });

  test('runs one job again with a reason, and it leaves the list', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'failed-jobs');
    await enter(page);

    await jobTable(page)
      .getByRole('button', { name: /^Run again: Send a welcome email/ })
      .click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Send a welcome email, failed 23 Dec 2026, 21:28 UTC');
    await expectNoSeriousOrCriticalViolations(page);
    await dialog.getByLabel('Reason').fill('Mail is back');
    await dialog.getByRole('button', { name: 'Run again' }).click();

    await expect(toast(page, 'Job queued to run again')).toBeVisible();
    await expect(mainText(page, '12 failed jobs')).toBeVisible();
    await expect(jobTable(page)).not.toContainText('Send a welcome email');
  });

  test('says so when someone else ran the job first', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'failed-jobs');
    await enter(page);
    const other = await context.newPage();
    await other.goto(PATH);

    for (const tab of [page, other]) {
      await jobTable(tab)
        .getByRole('button', { name: /^Run again: Send a welcome email/ })
        .click();
      await tab.getByRole('dialog').getByLabel('Reason').fill('Mail is back');
    }
    await page.getByRole('dialog').getByRole('button', { name: 'Run again' }).click();
    await expect(toast(page, 'Job queued to run again')).toBeVisible();
    await other.getByRole('dialog').getByRole('button', { name: 'Run again' }).click();
    await expect(other.getByRole('dialog').getByRole('alert')).toContainText(
      'This job is no longer failed.',
    );
  });

  test('runs every job of a kind again, on every page', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'failed-jobs');
    await enter(page);

    await jobTable(page)
      .getByRole('button', { name: /^Run all of this kind: Create a sign-in account/ })
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Reason').fill('Keycloak is back');
    await dialog.getByRole('button', { name: 'Run all' }).click();

    await expect(toast(page, '11 jobs queued to run again')).toBeVisible();
    await expect(mainText(page, '2 failed jobs')).toBeVisible();
  });

  test('offers a reader no action', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'failed-jobs-read-only');
    await enter(page);

    await expect(mainText(page, '13 failed jobs')).toBeVisible();
    await expect(jobTable(page).getByRole('button')).toHaveCount(0);
  });

  test('reads nothing for a caller without the permission', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'platform-operator');
    await enter(page);

    await expect(jobTable(page)).toHaveCount(0);
    await expect(
      page
        .getByRole('navigation', { name: 'Platform Administration' })
        .getByRole('link', { name: 'Failed jobs' }),
    ).toHaveCount(0);
  });
});
