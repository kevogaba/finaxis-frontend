import { expect, test, type Page } from '@playwright/test';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const enter = (page: Page) =>
  enterAdmin(page, '/accounting', { heading: 'Accounting', branch: null });
const capability = (page: Page, name: string) =>
  page.getByRole('main').getByRole('listitem').filter({ hasText: name });

test.describe('accounting workspace', () => {
  test('shows every capability a member holding all three roles has, and the Accounting entry', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page);

    await expect(
      page.getByRole('navigation', { name: 'Accounting' }).getByRole('link', { name: 'Overview' }),
    ).toBeVisible();
    for (const name of [
      'View the chart of accounts',
      'Prepare manual journals',
      'Approve journals',
      'Run the fiscal calendar',
      'Read reports',
    ]) {
      await expect(capability(page, name)).toBeVisible();
    }
    await expect(capability(page, 'Approve journals')).toContainText('organisation-wide');
  });

  test('lists only approval capabilities for an approver', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page);

    await expect(capability(page, 'Approve journals')).toBeVisible();
    await expect(capability(page, 'Approve chart changes')).toBeVisible();
    await expect(capability(page, 'Prepare manual journals')).toHaveCount(0);
    await expect(capability(page, 'Run the fiscal calendar')).toHaveCount(0);
  });

  test('shows an inline forbidden state to a member with no accounting access', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-no-accounting');
    await page.goto('/accounting');
    await selectMuiOption(page, 'Organisation', /Greenfield/);
    await expect(page).toHaveURL((url) => url.pathname === '/accounting');
    await expect(page.getByRole('main').getByText('No accounting access')).toBeVisible();
  });

  test('offers the Accounting workspace in the switcher only to holders of an accounting permission', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-controller');
    await enter(page);
    await page
      .getByRole('button', { name: /Switch application/ })
      .first()
      .click();
    await expect(
      page.getByRole('dialog').getByRole('button', { name: /Accounting/ }),
    ).toBeVisible();
  });

  test('keeps the Accounting tile out of the switcher for a member with no accounting access', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-no-accounting');
    await page.goto('/accounting');
    await selectMuiOption(page, 'Organisation', /Greenfield/);
    await expect(page.getByRole('main').getByText('No accounting access')).toBeVisible();
    await page
      .getByRole('button', { name: /Switch application/ })
      .first()
      .click();
    await expect(
      page.getByRole('dialog').getByRole('button', { name: /Administration/ }),
    ).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('button', { name: /Accounting/ })).toHaveCount(
      0,
    );
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious accessibility violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-all-roles');
      await applyA11yCase(page, a11yCase);
      await enter(page);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
