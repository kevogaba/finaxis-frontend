import { expect, test, type Page } from '@playwright/test';
import { IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  rowsOf,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const PATH = '/members';
const main = (page: Page) => page.getByRole('main');

test.describe('members register', () => {
  test('is reached from the application switcher, and lists active members by page', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, '/admin/branches', { heading: 'Branches' });
    await page.getByRole('button', { name: 'Switch application', exact: true }).click();
    await page.getByRole('button', { name: /^Members/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Register' })).toBeVisible();
    await expect(page).toHaveURL((url) => url.pathname === PATH);

    await expect(rowsOf(page, 'Members')).toHaveCount(21);
    await expect(rowsOf(page, 'Members').nth(1)).toContainText('Achieng Sample');
    await expect(rowsOf(page, 'Members').nth(1)).toContainText('GF-000001');
    await expect(rowsOf(page, 'Members').nth(1)).toContainText('Head Office');
    await expect(mainText(page, '25 members', { exact: true })).toBeVisible();
    await expect(page.getByText(/Draftee/)).toHaveCount(0);

    await main(page)
      .getByRole('button', { name: /next page/i })
      .click();
    await expect(rowsOf(page, 'Members')).toHaveCount(6);
    await expect(page).toHaveURL(/page=1/);
  });

  test('narrows by status, by branch and by type, in the URL', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, PATH, { heading: 'Register' });

    await selectMuiOption(page, 'Status', /Dormant/);
    await expect(rowsOf(page, 'Members')).toHaveCount(2);
    await expect(rowsOf(page, 'Members').nth(1)).toContainText('Wanjiru Example');
    await expect(page).toHaveURL(/status=DORMANT/);

    await selectMuiOption(page, 'Status', /Suspended/);
    await selectMuiOption(page, 'Branch', /Westlands/);
    await expect(page).toHaveURL(new RegExp(`branch_id=${IDS.westlands}`));
    await expect(rowsOf(page, 'Members').nth(1)).toContainText('Mosi Example');

    await page.goto(`${PATH}?member_type=CORPORATE`);
    await expect(rowsOf(page, 'Members')).toHaveCount(2);
    await expect(rowsOf(page, 'Members').nth(1)).toContainText('Umoja Example Traders Ltd');
  });

  test('never lists applications, even when the address asks for drafts', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, PATH, { heading: 'Register' });
    await page.goto(`${PATH}?status=DRAFT`);
    await expect(mainText(page, '25 members', { exact: true })).toBeVisible();
    await expect(page.getByText(/Draftee/)).toHaveCount(0);
  });

  test('tells a branch-scoped reader what is shown, and refuses another branch', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-branch-scoped');
    await enterAdmin(page, PATH, { heading: 'Register' });
    await expect(mainText(page, 'Only members of branches you can view are shown.')).toBeVisible();
    await expect(mainText(page, '15 members you can view')).toBeVisible();

    await page.goto(`${PATH}?branch_id=${IDS.westlands}`);
    await expect(mainText(page, "You don't have access to this branch's members.")).toBeVisible();
    await selectMuiOption(page, 'Branch', /All your branches/);
    await expect(mainText(page, '15 members you can view')).toBeVisible();
  });

  test('says so when there is no member', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-empty');
    await enterAdmin(page, PATH, { heading: 'Register' });
    await expect(mainText(page, 'No members', { exact: true })).toBeVisible();
  });

  test('is closed to a user who can view no member', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-denied');
    await enterAdmin(page, PATH, { heading: 'Members' });
    await expect(mainText(page, 'No members access')).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious accessibility violation (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members-branch-scoped');
      await enterAdmin(page, PATH, { heading: 'Register' });
      await expect(rowsOf(page, 'Members')).toHaveCount(16);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      // The wide table scrolls inside its own region, never the page.
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
    });
  }
});
