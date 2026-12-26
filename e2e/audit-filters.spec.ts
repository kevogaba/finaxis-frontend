import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { authenticate, selectMuiOption } from './support/auth';

// The seeded log runs 4-8 Sep 2026; one window over it stays inside the platform's 31 days.
const WINDOW = 'occurredFrom=2026-09-04T00:00:00.000Z&occurredTo=2026-09-08T23:59:59.999Z';

async function enter(page: Page, query = '') {
  await page.goto('/admin/audit');
  await selectMuiOption(page, 'Organisation', /Greenfield/);
  await selectMuiOption(page, 'Branch', /Head Office/);
  await expect(page.getByRole('heading', { level: 1, name: 'Audit trail' })).toBeVisible();
  // Choosing the context drops the query, so the filters are applied once it is chosen.
  await page.goto(`/admin/audit${query ? `?${query}` : ''}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Audit trail' })).toBeVisible();
}

const table = (page: Page) => page.getByRole('table', { name: 'Audit events' });

test.describe('audit filters', () => {
  test('filters refusals at high severity', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'audit-filters');
    await enter(page);
    await selectMuiOption(page, 'Outcome', /^Denied$/);
    await expect(page).toHaveURL(/outcome=DENIED/);
    await selectMuiOption(page, 'Severity', /High and above/);
    await expect(page).toHaveURL(/minSeverity=HIGH/);
    await expect(page.getByRole('main').getByText('1 event')).toBeVisible();
    await expect(table(page).getByText('Access denied')).toBeVisible();
  });

  test('filters by the branch acted on and by actor type', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'audit-filters');
    await enter(page);
    await selectMuiOption(page, 'Branch acted on', /Westlands/);
    await expect(page.getByRole('main').getByText('1 event')).toBeVisible();
    await expect(table(page).getByText('Suspended branch')).toBeVisible();
    await page.getByRole('link', { name: 'Clear filters' }).click();
    // The next filter builds on the address, so the cleared one has to be there first.
    await expect(page).not.toHaveURL(/branchId/);
    await selectMuiOption(page, 'Done by', /^System$/);
    await expect(page).toHaveURL(/actorType=SYSTEM/);
    await expect(table(page).getByRole('row').nth(1)).toContainText('System');
  });

  test('text search needs From and a window of 31 days or less', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'audit-filters');
    await enter(page, 'q=suspend');
    await expect(
      page
        .getByRole('main')
        .getByText("Text search covers up to 31 days from 'From'. Set From, or narrow the dates."),
    ).toBeVisible();

    await page.goto(`/admin/audit?${WINDOW}&q=su`);
    await expect(
      page.getByRole('main').getByText('Search needs at least 3 characters.'),
    ).toBeVisible();

    await page.goto(`/admin/audit?${WINDOW}&q=suspend`);
    await expect(page.getByRole('main').getByText('2 events')).toBeVisible();
    await expect(table(page).getByText('Suspended membership')).toBeVisible();
  });

  test('a person has one history, about them and by them', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'audit-filters');
    await enter(page);
    await page.goto('/admin/users/55555555-5555-4555-8555-555555555555/audit');
    await expect(page.getByRole('button', { name: 'About this person' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Performed by this person' })).toBeVisible();
    await expect(page.getByRole('main').getByText(/before the platform/)).toBeVisible();
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`has no axe violations with filters applied, ${scheme}`, async ({
      context,
      page,
    }, testInfo) => {
      await page.emulateMedia({ colorScheme: scheme });
      await authenticate(context, testInfo, 'audit-filters');
      await enter(page, `${WINDOW}&q=su&outcome=DENIED`);
      await expect(
        page.getByRole('main').getByText('Search needs at least 3 characters.'),
      ).toBeVisible();
      const results = await new AxeBuilder({ page }).analyze();
      expect(
        results.violations.filter((violation) =>
          ['serious', 'critical'].includes(violation.impact ?? ''),
        ),
      ).toEqual([]);
    });
  }
});
