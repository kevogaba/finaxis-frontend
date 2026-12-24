import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  rowsOf,
} from './support/admin';
import { authenticate } from './support/auth';

const RECORD = `/members/${MEMBER_IDS.recorded}`;
const TABS = [
  ['', 'Swahili'],
  ['/addresses', '12 Example Road'],
  ['/identity', 'Passport'],
  ['/related-parties', 'Spouse'],
] as const;
const main = (page: Page) => page.getByRole('main');

test.describe('member record', () => {
  test('opens from the register, and shows the member across its tabs', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, '/members', { heading: 'Register' });
    await main(page).getByRole('link', { name: 'Achieng Sample' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Achieng Sample' })).toBeVisible();
    await expect(mainText(page, 'GF-000001 · Individual · Head Office')).toBeVisible();
    // The name stays out of the browser's history.
    await expect(page).toHaveTitle(/^Member record/);
    await expect(mainText(page, '14 Feb 1988')).toBeVisible();
    await expect(mainText(page, 'Swahili')).toBeVisible();

    await page.getByRole('tab', { name: 'Addresses' }).click();
    await expect(mainText(page, '12 Example Road')).toBeVisible();

    await page.getByRole('tab', { name: 'Identity and contacts' }).click();
    await expect(mainText(page, 'Only part of each value is shown.')).toBeVisible();
    const identifiers = rowsOf(page, 'Identity and contacts');
    await expect(identifiers).toHaveCount(6);
    await expect(identifiers.nth(2)).toContainText('National ID');
    await expect(identifiers.nth(2)).toContainText('****4567');
    await expect(identifiers.nth(2)).toContainText('Verified');

    await page.getByRole('tab', { name: 'Next of kin and nominees' }).click();
    await expect(mainText(page, 'Shares come to 100.00%.')).toBeVisible();
    await expect(
      mainText(page, 'Only part of each contact and identification number is shown.'),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Register', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(rowsOf(page, 'Nominees').nth(2)).toContainText('Adhiambo Sample');
    await expect(rowsOf(page, 'Nominees').nth(2)).toContainText('40.00%');
  });

  test('goes back to the register at the member’s own status', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `/members/${MEMBER_IDS.dormant}`, { heading: 'Wanjiru Example' });
    await main(page).getByRole('link', { name: 'Back to the register' }).click();
    await expect(page).toHaveURL(/\/members\?status=DORMANT$/);
    await expect(rowsOf(page, 'Members')).toHaveCount(2);
  });

  test('says so where nothing is recorded', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `/members/${MEMBER_IDS.dormant}`, { heading: 'Wanjiru Example' });
    await page.getByRole('tab', { name: 'Addresses' }).click();
    await expect(mainText(page, 'None recorded.')).toHaveCount(2);
    await page.getByRole('tab', { name: 'Identity and contacts' }).click();
    await expect(mainText(page, 'No identity number or contact recorded')).toBeVisible();
    await page.getByRole('tab', { name: 'Next of kin and nominees' }).click();
    await expect(mainText(page, 'None recorded.')).toHaveCount(3);
  });

  test('refuses a branch-scoped reader another branch’s member', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-branch-scoped');
    // Mosi's home is Westlands; the grant is at Head Office.
    await enterAdmin(page, `/members/${MEMBER_IDS.suspended}`, { heading: 'Member record' });
    await expect(mainText(page, "You don't have access to this member.")).toBeVisible();
  });

  test('explains protected details that cannot be opened', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-keys-unavailable');
    await enterAdmin(page, RECORD, { heading: 'Member record' });
    await expect(
      mainText(page, "This member's protected details can't be opened right now."),
    ).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious accessibility violation (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members');
      await enterAdmin(page, RECORD, { heading: 'Achieng Sample' });
      for (const [tab, shown] of TABS) {
        await page.goto(`${RECORD}${tab}`);
        await expect(mainText(page, shown).first()).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
        // Wide tables scroll inside their own region, never the page.
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBeLessThanOrEqual(0);
      }
    });
  }
});
