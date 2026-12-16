import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { authenticate, selectMuiOption } from './support/auth';

const COLUMNS =
  'occurred_at,action,outcome,severity,actor_type,actor_user_id,branch_id,subject_user_id,entity_type,entity_id,request_id';
// The seeded log runs 4-7 Sep 2026, so a window over it stays inside the platform's 31 days.
const SEEDED_WINDOW = '?occurredFrom=2026-09-04T00:00:00.000Z&occurredTo=2026-09-07T23:59:59.999Z';

async function enter(page: Page, query = SEEDED_WINDOW) {
  await page.goto('/admin/audit');
  await selectMuiOption(page, 'Organisation', /Greenfield/);
  await selectMuiOption(page, 'Branch', /Head Office/);
  await expect(page.getByRole('heading', { level: 1, name: 'Audit trail' })).toBeVisible();
  // Choosing the context drops the query, so the filters are applied once it is chosen.
  await page.goto(`/admin/audit${query}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Audit trail' })).toBeVisible();
}

const exportButton = (page: Page) => page.getByRole('button', { name: 'Export CSV' });
const download = (page: Page) => page.getByRole('button', { name: 'Download CSV' });

test.describe('audit export', () => {
  test('downloads the filtered events as a CSV', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page);

    await exportButton(page).click();
    const dialog = page.getByRole('dialog', { name: 'Export audit events' });
    await expect(dialog.getByText(/Up to 31 days and 10,000 events/)).toBeVisible();
    const [file] = await Promise.all([page.waitForEvent('download'), download(page).click()]);

    expect(file.suggestedFilename()).toMatch(/^audit-events-\d{2}-\d{2}-\d{4}\.csv$/);
    const path = await file.path();
    const { readFile } = await import('node:fs/promises');
    const lines = (await readFile(path, 'utf8')).trimEnd().split('\r\n');
    expect(lines[0]).toBe(COLUMNS);
    expect(lines).toHaveLength(31); // header + the 30 seeded events
    await expect(dialog).toBeHidden();
  });

  test('says when too many events match, and keeps the dialog open to narrow it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'audit-export-small-cap');
    await enter(page);
    await exportButton(page).click();
    await download(page).click();
    const dialog = page.getByRole('dialog', { name: 'Export audit events' });
    await expect(dialog.getByRole('alert')).toContainText('More than 10,000 events match.');
    await expect(dialog).toBeVisible();
  });

  test('refuses a window over 31 days before asking the platform', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page, '?occurredFrom=2026-07-01T00:00:00.000Z&occurredTo=2026-09-07T23:59:59.999Z');
    await exportButton(page).click();
    await download(page).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
      'Keep the window to 31 days or less.',
    );
  });

  test('names the rate limit after five exports in a minute', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await exportButton(page).click();
      await Promise.all([page.waitForEvent('download'), download(page).click()]);
      await expect(page.getByRole('dialog')).toBeHidden();
    }
    await exportButton(page).click();
    await download(page).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
      "You've exported 5 files in the last minute.",
    );
  });

  test('is absent without audit.export', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'audit-no-export');
    await enter(page);
    await expect(page.getByRole('main').getByText('30 events')).toBeVisible();
    await expect(exportButton(page)).toBeHidden();
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`has no serious accessibility violations at 375 px (${colorScheme})`, async ({
      context,
      page,
    }, testInfo) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: 375, height: 812 });
      await authenticate(context, testInfo);
      await enter(page);
      await exportButton(page).click();
      await expect(page.getByRole('dialog', { name: 'Export audit events' })).toBeVisible();
      // MUI's Fade sets opacity on the dialog container, and axe blends it into contrast: scanning
      // mid-fade reports a false violation (as business-date.spec's dialog scan explains).
      await expect(page.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        ),
      ).toBe(false);
      const results = await new AxeBuilder({ page }).analyze();
      expect(
        results.violations.filter((violation) =>
          ['serious', 'critical'].includes(violation.impact ?? ''),
        ),
      ).toEqual([]);
    });
  }
});
