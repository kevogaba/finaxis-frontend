import { expect, test, type Page } from '@playwright/test';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  rowsOf,
} from './support/admin';
import { authenticate } from './support/auth';
import { IDS } from './fake-api/scenarios.mts';

const ACME = `/platform-admin/tenants/${IDS.acme}`;

const enterPlatform = (page: Page, pathname: string, heading: string | RegExp) =>
  enterAdmin(page, pathname, { heading, organisation: /Platform/, branch: null });

test.describe('platform audit', () => {
  test('lists the platform log, filters it and opens an event', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records');
    await enterPlatform(page, '/platform-admin/audit', 'Audit');

    const rows = rowsOf(page, 'Audit events');
    await expect(rows).toHaveCount(3); // header + two platform events
    await expect(rows.nth(1)).toContainText('Suspended account');
    await expect(page.getByRole('main').getByText('2 events')).toBeVisible();
    // The platform log has no branches: no Branch filter.
    await expect(page.getByRole('combobox', { name: 'Branch acted on' })).toHaveCount(0);

    await page.goto('/platform-admin/audit?outcome=FAILURE');
    await expect(page.getByRole('main').getByText('0 events')).toBeVisible();

    await page.goto('/platform-admin/audit');
    await rows
      .nth(1)
      .getByRole('link', { name: /view event/i })
      .click();
    const drawer = page.getByRole('dialog');
    await expect(drawer.getByRole('heading', { name: 'Suspended account' })).toBeVisible();
    await expect(drawer.getByText('Left the SACCO')).toBeVisible();
  });

  test("shows an institution's log on its record, with a branch filter", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records');
    await enterPlatform(page, `${ACME}/audit`, 'Acme SACCO');

    await expect(page.getByRole('tab', { name: 'Audit' })).toHaveAttribute('aria-selected', 'true');
    const rows = rowsOf(page, 'Audit events');
    await expect(rows).toHaveCount(4); // header + three
    await expect(rows.nth(1)).toContainText('Access denied');

    await rows
      .nth(1)
      .getByRole('link', { name: /view event/i })
      .click();
    const drawer = page.getByRole('dialog');
    await expect(drawer.getByRole('heading', { name: 'Access denied' })).toBeVisible();
    await expect(drawer.getByText(/aren't shown in the platform workspace/)).toBeVisible();

    await page.goto(`${ACME}/audit?outcome=DENIED`);
    await expect(page.getByRole('main').getByText('1 event')).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Branch acted on' })).toBeVisible();
  });

  test('offers no Audit without audit.view', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records-no-audit');
    await enterPlatform(page, '/platform-admin', 'Platform overview');
    await expect(page.getByRole('link', { name: 'Audit', exact: true })).toHaveCount(0);
  });

  for (const a11y of A11Y_CASES) {
    test(`has no serious accessibility violations (${a11y.colorScheme}, ${a11y.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11y);
      await authenticate(context, testInfo, 'platform-records');
      await enterPlatform(page, `${ACME}/audit`, 'Acme SACCO');
      await expectA11yCaseApplied(page, a11y);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
