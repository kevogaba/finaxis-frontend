import { expect, test, type Page } from '@playwright/test';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  notFoundHeading,
} from './support/admin';
import { authenticate } from './support/auth';
import { TENANT_SCENARIO_IDS } from './fake-api/scenarios.mts';

const PWANI = 'Pwani Fishermen SACCO';
const KILIMO = 'Kilimo Bora SACCO';
const record = (id: string) => `/platform-admin/tenants/${id}`;
const enterSettings = (page: Page, id: string, heading: string) =>
  enterAdmin(page, `${record(id)}/settings`, {
    heading,
    organisation: /Platform/,
    branch: null,
  });
const retention = (page: Page) => page.getByRole('group', { name: 'Audit retention (days)' });
const toast = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text });
const tabs = (page: Page, label: string) =>
  page.getByRole('navigation', { name: `${label} sections` }).getByRole('tab');

test.describe('institution Settings tab (BG-12)', () => {
  test('sets the audit retention to 3000 days, then resets it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-tenants');
    await enterSettings(page, TENANT_SCENARIO_IDS.pwani, PWANI);

    await expect(tabs(page, PWANI).last()).toHaveText('Settings');
    await expect(page.getByRole('main').getByRole('region', { name: 'Audit' })).toBeVisible();
    await expect(retention(page)).toContainText('Not set');
    await expect(retention(page)).toContainText(
      'Routine records older than this are deleted, never sooner than 2555 days (7 years). Runs only where the platform has turned it on.',
    );
    await expect(retention(page).getByRole('button', { name: 'Reset to default' })).toHaveCount(0);

    await retention(page).getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit audit retention' });
    const days = edit.getByRole('spinbutton', { name: /Days/ });
    await days.fill('3000');
    await edit.getByRole('textbox', { name: 'Reason (optional)' }).fill('Regulator guidance');
    await edit.getByRole('button', { name: 'Save' }).click();
    await expect(edit).toBeHidden();
    await expect(toast(page, 'Audit retention updated')).toBeVisible();
    await expect(retention(page)).toContainText('3000 days');

    await retention(page).getByRole('button', { name: 'Reset to default' }).click();
    const reset = page.getByRole('dialog', { name: 'Reset audit retention?' });
    await reset.getByRole('button', { name: 'Reset to default' }).click();
    await expect(reset).toBeHidden();
    await expect(toast(page, 'Audit retention reset to default')).toBeVisible();
    await expect(retention(page)).toContainText('Not set');
    await expect(retention(page).getByRole('button', { name: 'Reset to default' })).toHaveCount(0);
    // I3: the Reset button is gone, so focus lands on Edit, never <body>.
    await expect(retention(page).getByRole('button', { name: 'Edit' })).toBeFocused();
  });

  test('bounds the Days field to 2555 to 36500', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'platform-tenants');
    await enterSettings(page, TENANT_SCENARIO_IDS.pwani, PWANI);

    await retention(page).getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit audit retention' });
    const days = edit.getByRole('spinbutton', { name: /Days/ });
    await expect(days).toHaveAttribute('min', '2555');
    await expect(days).toHaveAttribute('max', '36500');
    await expect(edit.getByText('2555 to 36500')).toBeVisible();
  });

  test('offers no change for an institution that is not active', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-tenants');
    await enterSettings(page, TENANT_SCENARIO_IDS.kilimo, KILIMO);

    await expect(retention(page)).toContainText('Not set');
    await expect(
      mainText(page, /Settings can be changed only for an active institution\./),
    ).toBeVisible();
    await expect(retention(page).getByRole('button')).toHaveCount(0);
  });

  test('has no Settings tab without tenant_setting.manage_platform', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-tenants-no-settings');
    await enterAdmin(page, record(TENANT_SCENARIO_IDS.pwani), {
      heading: PWANI,
      organisation: /Platform/,
      branch: null,
    });

    await expect(tabs(page, PWANI).filter({ hasText: 'Settings' })).toHaveCount(0);
    // A direct visit gets the inline state and no setting.
    await page.goto(`${record(TENANT_SCENARIO_IDS.pwani)}/settings`);
    await expect(page.getByRole('heading', { level: 1, name: PWANI })).toBeVisible();
    await expect(mainText(page, /You don't have permission/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);
    await expect(page.getByText('Audit retention (days)')).toHaveCount(0);
  });

  test('is not found for the reserved platform organisation', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-tenants');
    await enterAdmin(page, '/platform-admin/tenants', {
      heading: 'SACCO institutions',
      organisation: /Platform/,
      branch: null,
    });
    await page.goto('/platform-admin/tenants/00000000-0000-0000-0000-000000000000/settings');
    await expect(notFoundHeading(page)).toBeVisible();
  });
});

// The describe's title is what the CI --grep chunks select on ("accessibility …(light", "(dark").
test.describe('platform settings: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`has no serious or critical violations: the Settings tab and its Edit dialog (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'platform-tenants');
      await enterSettings(page, TENANT_SCENARIO_IDS.pwani, PWANI);
      await expect(page.getByRole('button', { name: /^Notifications/ })).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);

      await retention(page).getByRole('button', { name: 'Edit' }).click();
      await expect(page.getByRole('dialog', { name: 'Edit audit retention' })).toBeVisible();
      // Scan once the fade has finished: axe blends ancestor opacity into colour contrast.
      await expect(page.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
