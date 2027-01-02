import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const PATH = '/loans/late';
const main = (page: Page) => page.getByRole('main');
const rowsOf = (page: Page, name: string) =>
  main(page).getByRole('table', { name, exact: true }).getByRole('row');
const tile = (page: Page, name: string) => main(page).getByRole('group', { name, exact: true });

test.describe('late loans', () => {
  test('adds them up by how late they are, and narrows the list to one step', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-accounts');
    await enterAdmin(page, PATH, { heading: 'Late loans' });
    const rows = rowsOf(page, 'Late loans');
    await expect(rows).toHaveCount(3);
    await expect(rows.filter({ hasText: 'L-000002' })).toContainText(
      /KES\s15,124\.00.*64 days late/,
    );
    await expect(tile(page, '31 to 90 days')).toContainText(/KES\s15,124\.00 overdue/);
    await expect(tile(page, 'Over 180 days')).toContainText('Nothing overdue');
    await tile(page, '1 to 30 days').getByRole('link', { name: 'Show 1 to 30 days' }).click();
    await expect(page).toHaveURL(/how_late=1-30/);
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText('L-000003');
  });

  test('says so to a reader of one branch, and when nobody is late', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-accounts-branch-scoped');
    await enterAdmin(page, PATH, { heading: 'Late loans' });
    await expect(mainText(page, /your own branches only/)).toBeVisible();
    await page.goto(`${PATH}?how_late=over-180`);
    await expect(mainText(page, 'No late loans match these filters.')).toBeVisible();
  });

  test("shows a member's loans on their record, and comes back to them", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-accounts');
    await enterAdmin(page, `/members/${MEMBER_IDS.recorded}`, { heading: /Achieng/ });
    await main(page).getByRole('tab', { name: 'Loans' }).click();
    const rows = rowsOf(page, 'Loans');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toContainText(/L-000001.*KES\s120,000\.00/);
    await expect(rows.nth(2)).toContainText('Repaid');
    await rows.nth(1).getByRole('link', { name: 'L-000001' }).click();
    await main(page)
      .getByRole('link', { name: /Achieng/ })
      .click();
    await expect(page).toHaveURL(new RegExp(`/members/${MEMBER_IDS.recorded}/loans$`));
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious accessibility problem (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'loan-accounts');
      await enterAdmin(page, PATH, { heading: 'Late loans' });
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
