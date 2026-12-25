import { expect, test, type Page } from '@playwright/test';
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

const PATH = '/members/find';
const HEADING = { heading: 'Find a member' };
const main = (page: Page) => page.getByRole('main');
const field = (page: Page, name: RegExp) => main(page).getByRole('textbox', { name });
const search = (page: Page) => main(page).getByRole('button', { name: 'Search', exact: true });

test.describe('find a member', () => {
  test('finds people by part of a name, applications included, and opens one', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, '/members', { heading: 'Register' });
    await page
      .getByRole('navigation', { name: 'Members' })
      .getByRole('link', { name: 'Find a member' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Find a member' })).toBeVisible();

    await field(page, /Name/).fill('draftee');
    await field(page, /Name/).press('Enter');
    await expect(rowsOf(page, 'Members')).toHaveCount(3);
    await expect(rowsOf(page, 'Members').nth(1)).toContainText('Amina Draftee');
    await expect(rowsOf(page, 'Members').nth(1)).toContainText('Not issued');
    // Nothing that was typed is in the address.
    await expect(page).toHaveURL((url) => url.pathname === PATH && url.search === '');

    await main(page).getByRole('link', { name: 'Amina Draftee' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Amina Draftee' })).toBeVisible();
  });

  test('pages the results without touching the address', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, PATH, HEADING);
    await field(page, /Name/).fill('sample');
    await search(page).click();
    await expect(mainText(page, '24 members', { exact: true })).toBeVisible();
    await main(page)
      .getByRole('button', { name: /next page/i })
      .click();
    await expect(rowsOf(page, 'Members')).toHaveCount(5);
    await expect(page).toHaveURL((url) => url.pathname === PATH && url.search === '');
  });

  test('finds a person by a phone number as it is dialled, and says it is recorded', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, PATH, HEADING);
    await selectMuiOption(page, 'Search by', /Identity number or contact/);
    await expect(mainText(page, /This search is recorded in the audit trail/)).toBeVisible();
    await selectMuiOption(page, 'Type', /Phone/);
    await field(page, /Phone/).fill('0700 000 101');
    await search(page).click();
    await expect(rowsOf(page, 'Members')).toHaveCount(2);
    await expect(rowsOf(page, 'Members').nth(1)).toContainText('Achieng Sample');

    // A value that cannot be one is refused at its field, and stays there to be corrected.
    await field(page, /Phone/).fill('12');
    await search(page).click();
    await expect(field(page, /Phone/)).toHaveAccessibleDescription(
      'Enter a valid phone number. Check the country code and the number of digits.',
    );
    await expect(field(page, /Phone/)).toBeFocused();
    await expect(field(page, /Phone/)).toHaveValue('12');
  });

  test('says when nobody is found, by whole member number', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, PATH, HEADING);
    await selectMuiOption(page, 'Search by', /Member number/);
    await field(page, /Member number/).fill('GF-00000');
    await search(page).click();
    await expect(mainText(page, 'No member found')).toBeVisible();
    await field(page, /Member number/).fill('GF-000001');
    await search(page).click();
    await expect(rowsOf(page, 'Members').nth(1)).toContainText('Achieng Sample');
  });

  test('asks to wait after too many searches, and keeps what was typed', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-search-limited');
    await enterAdmin(page, PATH, HEADING);
    await field(page, /Name/).fill('sample');
    await search(page).click();
    await expect(
      mainText(page, 'Too many searches. Wait a minute, then search again.'),
    ).toBeVisible();
    await expect(field(page, /Name/)).toHaveValue('sample');
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious accessibility violation (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members-branch-scoped');
      await enterAdmin(page, PATH, HEADING);
      await expect(
        mainText(page, 'Only members of branches you can view are shown.'),
      ).toBeVisible();
      await field(page, /Name/).fill('example');
      await search(page).click();
      // Mosi Example is at Westlands, which this reader cannot view.
      await expect(rowsOf(page, 'Members')).toHaveCount(4);
      await selectMuiOption(page, 'Search by', /Identity number or contact/);
      await field(page, /National ID/).fill('11234567');
      await search(page).click();
      await expect(rowsOf(page, 'Members')).toHaveCount(2);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
    });
  }
});
