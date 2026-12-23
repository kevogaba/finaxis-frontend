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
import { authenticate } from './support/auth';

const PATH = '/admin/authority-limits';
const enter = (page: Page) => enterAdmin(page, PATH, { heading: 'Authority limits' });

test.describe('authority limits (list and detail)', () => {
  test('lists the seeded limits newest first, with the act, amount, window, status and proposer', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'authority-limits');
    await enter(page);

    await expect(
      page
        .getByRole('navigation', { name: 'Administration' })
        .getByRole('link', { name: 'Authority limits' }),
    ).toBeVisible();
    const table = page
      .getByRole('main')
      .getByRole('region', { name: 'Authority limits table' })
      .getByRole('table', { name: 'Authority limits' });
    await expect(table.getByRole('row')).toHaveCount(4);

    const rows = table.getByRole('row');
    await expect(rows.nth(1)).toContainText('Backend Jane Manager');
    await expect(rows.nth(1)).toContainText('Reverse journals');
    await expect(rows.nth(1)).toContainText('50,000.00');
    await expect(rows.nth(1)).toContainText('Pending approval');
    await expect(rows.nth(3)).toContainText('Tenant admin');
    await expect(rows.nth(3)).toContainText('Approve journals');
    await expect(rows.nth(3)).toContainText('250,000.00');
    await expect(rows.nth(3)).toContainText('Open');
    await expect(rows.nth(3)).toContainText('Approved');
  });

  test('keeps the status filter in the URL and lists only the matching limits', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'authority-limits');
    await enter(page);
    // The filter lives in the URL: the organisation chosen above stays in the browser context.
    await page.goto(`${PATH}?status=PENDING`);
    await expect(page.getByRole('heading', { level: 1, name: 'Authority limits' })).toBeVisible();

    const table = page.getByRole('main').getByRole('table', { name: 'Authority limits' });
    await expect(table.getByRole('row')).toHaveCount(2);
    await expect(table).toContainText('Reverse journals');
    await expect(table).not.toContainText('Tenant admin');
  });

  test('opens a limit record with every field, its decision and its reason', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'authority-limits');
    await enter(page);

    // The approved role limit is the row that reads Approved; the rejected one names the same role.
    await page
      .getByRole('main')
      .getByRole('row')
      .filter({ hasText: 'Approved' })
      .getByRole('link', { name: 'Tenant admin' })
      .click();
    await expect(page).toHaveURL(
      /\/admin\/authority-limits\/18500000-0000-4000-8000-000000000001$/,
    );
    await expect(page.getByRole('heading', { level: 1, name: 'Tenant admin' })).toBeVisible();

    const main = page.getByRole('main');
    await expect(main.getByText('Approve journals', { exact: true })).toBeVisible();
    await expect(main.getByText('KES 250,000.00', { exact: true })).toBeVisible();
    await expect(main.getByText('Second Checker')).toBeVisible();
    await expect(main.getByText('Backend Jane Manager')).toBeVisible();
    await expect(main.getByText('Open', { exact: true })).toBeVisible();
  });

  test('shows the rejection reason on a rejected limit', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'authority-limits');
    await enterAdmin(page, `${PATH}/18500000-0000-4000-8000-000000000003`, {
      heading: 'Tenant admin',
    });

    await expect(mainText(page, 'Too high for this role.')).toBeVisible();
    await expect(statusChip(page, 'Rejected')).toBeVisible();
  });

  test('shows the forbidden state, and hides the nav item, without authority_limit.view', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'authority-limits-denied');
    await enter(page);

    await expect(page.getByRole('main').getByText("You don't have permission")).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Administration' })
        .getByRole('link', { name: 'Authority limits' }),
    ).toHaveCount(0);
  });

  test('explains a tenant with no limits, with no table and no error', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'authority-limits-empty');
    await enter(page);

    await expect(mainText(page, 'No authority limits exist yet.')).toBeVisible();
    await expect(page.getByRole('main').getByRole('table')).toHaveCount(0);
    await expect(page.getByRole('main').getByText('Something went wrong')).toHaveCount(0);
  });

  test.describe('accessibility', () => {
    for (const a11yCase of A11Y_CASES) {
      test(`has no serious a11y violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await applyA11yCase(page, a11yCase);
        await authenticate(context, testInfo, 'authority-limits');
        await enter(page);
        await expect(
          page.getByRole('main').getByRole('table', { name: 'Authority limits' }),
        ).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      });
    }
  });

  test.describe('accessibility of a pending record', () => {
    // The checker's proposal is PENDING and open to Jane's decision, so the record shows its Decide card.
    const PENDING_LIMIT = '18500000-0000-4000-8000-000000000004';
    for (const a11yCase of A11Y_CASES) {
      test(`has no serious a11y violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await applyA11yCase(page, a11yCase);
        await authenticate(context, testInfo, 'authority-limits-actions');
        await enterAdmin(page, `${PATH}/${PENDING_LIMIT}`, { heading: 'Tenant admin' });
        const main = page.getByRole('main');
        await expect(main.getByRole('button', { name: 'Approve' })).toBeVisible();
        await expect(main.getByRole('button', { name: 'Reject' })).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      });
    }
  });
});
