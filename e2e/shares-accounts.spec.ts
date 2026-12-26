import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS, SHARE_ACCOUNT_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const PATH = '/shares/accounts';
const RECORDED = `${PATH}/${SHARE_ACCOUNT_IDS.recorded}`;
const NUMBER = 'GF-000001-ORDINARY';
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const table = (page: Page, name: string) => main(page).getByRole('table', { name, exact: true });

test.describe('share accounts', () => {
  test('is where Shares opens, and lists who holds what', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'share-accounts');
    await enterAdmin(page, '/shares', { heading: 'Share accounts' });
    await expect(page).toHaveURL(new RegExp(`${PATH}$`));

    const rows = table(page, 'Share accounts').getByRole('row');
    await expect(rows).toHaveCount(6);
    await expect(rows.nth(1)).toContainText(NUMBER);
    await expect(rows.nth(1)).toContainText(/KES\s24,000\.00/);
    await expect(rows.nth(1)).toContainText('240');
    await expect(rows.nth(1)).toContainText('Head Office');

    await main(page).getByRole('combobox', { name: 'Product' }).click();
    await page.getByRole('option', { name: 'Savers shares' }).click();
    await expect(rows).toHaveCount(2);
    await expect(page).toHaveURL(/share_product_id=/);
  });

  test('shows what an account holds, with the reversed payment marked', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'share-accounts');
    await enterAdmin(page, PATH, { heading: 'Share accounts' });
    await main(page).getByRole('link', { name: NUMBER }).click();
    await expect(heading(page, NUMBER)).toBeVisible();
    await expect(mainText(page, /240 \(KES\s100\.00 each\)/)).toBeVisible();

    const rows = table(page, 'Movements').getByRole('row');
    await expect(rows.nth(1)).toContainText('Paid by another member');
    await expect(rows.nth(2)).toContainText('RCT-000131');
    await expect(rows.nth(2)).toContainText('Reversed');
    await main(page)
      .getByRole('button', { name: /next page/i })
      .click();
    await expect(table(page, 'Movements').getByText('Opening balance')).toBeVisible();
  });

  test('states the account between two dates, page by page', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'share-accounts');
    await enterAdmin(page, RECORDED, { heading: NUMBER });
    await main(page).getByRole('tab', { name: 'Statement' }).click();
    await expect(page).toHaveURL(/statement\?.*from=/);
    await page.goto(`${RECORDED}/statement?from=2026-02-01&to=2026-12-31`);

    const rows = table(page, 'Statement').getByRole('row');
    await expect(rows.nth(1)).toContainText(/Balance at the start.*KES\s10,000\.00/);
    await expect(rows.last()).toContainText(/Balance carried forward.*KES\s20,000\.00/);
    await main(page)
      .getByRole('button', { name: /next page/i })
      .click();
    await expect(rows.nth(1)).toContainText(/Balance brought forward.*KES\s20,000\.00/);
    await expect(rows.last()).toContainText(/Balance at the end.*KES\s24,000\.00/);

    // A page link that no longer holds starts again, and says so.
    await page.goto(`${RECORDED}/statement?from=2026-02-01&to=2026-12-31&cursor=v1.bm8.bm8`);
    await expect(mainText(page, /starts again from the first page/)).toBeVisible();
    await expect(rows.nth(1)).toContainText('Balance at the start');
  });

  test("shows a member's shares on their record, against the by-laws' least", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'share-accounts');
    await enterAdmin(page, `/members/${MEMBER_IDS.recorded}`, { heading: 'Achieng Sample' });
    await main(page).getByRole('tab', { name: 'Shares' }).click();
    await expect(mainText(page, /^KES\s25,250\.00$/)).toBeVisible();
    await expect(mainText(page, /KES\s20,000\.00 \(reached\)/)).toBeVisible();
    await expect(table(page, 'Share accounts').getByRole('row')).toHaveCount(3);
  });

  test('says so when only some branches can be seen', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'share-accounts-branch-scoped');
    await enterAdmin(page, PATH, { heading: 'Share accounts' });
    await expect(mainText(page, /Only accounts of branches you can view/)).toBeVisible();
    await expect(table(page, 'Share accounts').getByRole('row')).toHaveCount(5);
    await expect(main(page).getByRole('combobox', { name: 'Product' })).toHaveCount(0);

    await page.goto(`${PATH}/${SHARE_ACCOUNT_IDS.westlands}`);
    await expect(mainText(page, /don't have access to this share account/)).toBeVisible();
    // Their accounts elsewhere may be missing, so nothing is added up.
    await page.goto(`/members/${MEMBER_IDS.recorded}/shares`);
    await expect(table(page, 'Share accounts')).toBeVisible();
    await expect(main(page).getByText('Shares held')).toHaveCount(0);
  });

  test('explains an empty list', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'share-accounts-empty');
    await enterAdmin(page, PATH, { heading: 'Share accounts' });
    await expect(mainText(page, /opens with their first payment/)).toBeVisible();
  });

  test('leaves the Shares tab out for a reader of members alone', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `/members/${MEMBER_IDS.recorded}`, { heading: 'Achieng Sample' });
    await expect(main(page).getByRole('tab', { name: 'Changes' })).toBeVisible();
    await expect(main(page).getByRole('tab', { name: 'Shares' })).toHaveCount(0);
  });
});

test.describe('share accounts: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'share-accounts');
      await applyA11yCase(page, a11yCase);
      await enterAdmin(page, PATH, { heading: 'Share accounts' });
      await expectA11yCaseApplied(page, a11yCase);
      for (const path of [
        PATH,
        RECORDED,
        `${RECORDED}/statement?from=2026-02-01&to=2026-12-31`,
        `/members/${MEMBER_IDS.recorded}/shares`,
      ]) {
        await page.goto(path);
        await expect(main(page).getByRole('table').first()).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
