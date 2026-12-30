import { expect, test, type Page } from '@playwright/test';
import { DEPOSIT_ACCOUNT_IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const PATH = '/deposits/accounts';
const SAVINGS = `${PATH}/savings/${DEPOSIT_ACCOUNT_IDS.savings}`;
const DEPOSITS = `${PATH}/member-deposits/${DEPOSIT_ACCOUNT_IDS.deposits}`;
const NUMBER = 'S-GF-000001-ORDINARY';
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const table = (page: Page, name: string) => main(page).getByRole('table', { name, exact: true });

test.describe('deposit and savings accounts', () => {
  test('is where the module opens, each family on its own tab', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-accounts');
    await enterAdmin(page, '/deposits', { heading: 'Accounts' });
    await expect(page).toHaveURL(new RegExp(`${PATH}$`));
    const rows = table(page, 'Accounts').getByRole('row');
    await expect(rows).toHaveCount(7);
    await expect(rows.nth(1)).toContainText('Achieng Sample');
    await expect(rows.nth(1)).toContainText(/KES\s100,000\.00.*Fixed for a period/);

    await main(page).getByRole('tab', { name: 'Member deposits' }).click();
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(1)).toContainText(/KES\s66,000\.00.*KES\s30,000\.00/);
  });

  test("finds accounts by a member's number, and narrows by product", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-accounts');
    await enterAdmin(page, PATH, { heading: 'Accounts' });
    const rows = table(page, 'Accounts').getByRole('row');
    const search = main(page).getByRole('searchbox', { name: 'Account or member number' });
    await search.fill('GF-000001');
    await search.press('Enter');
    await expect(rows).toHaveCount(4);
    await main(page).getByRole('combobox', { name: 'Product' }).click();
    await page.getByRole('option', { name: 'Saving for a goal' }).click();
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText('School fees');

    await page.goto(`${PATH}?number=GF-0000`);
    await expect(mainText(page, /matched whole/)).toBeVisible();
  });

  test('shows what an account holds, with the undone payment marked', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-accounts');
    await enterAdmin(page, PATH, { heading: 'Accounts' });
    await main(page).getByRole('link', { name: NUMBER }).first().click();
    await expect(heading(page, NUMBER)).toBeVisible();
    await expect(mainText(page, /^KES\s84\.20$/)).toBeVisible();
    // Neither the address nor the browser's history names the member.
    await expect(page).toHaveTitle(/^Deposit account/);
    const rows = table(page, 'Movements').getByRole('row');
    await expect(rows.nth(1)).toContainText('Undone');
    await expect(rows.nth(2)).toContainText(/Paid in.*Undone since/);
    await main(page)
      .getByRole('button', { name: /next page/i })
      .click();
    await expect(table(page, 'Movements').getByText('Opening balance')).toBeVisible();
  });

  test('says what is particular to each kind of account', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-accounts');
    await enterAdmin(page, DEPOSITS, { heading: 'D-GF-000001-DEPOSITS' });
    await expect(mainText(page, /paid back only when the member leaves/)).toBeVisible();
    await expect(mainText(page, 'On hold for loans or a legal order')).toBeVisible();
    await expect(mainText(page, /^KES\s36,000\.00$/)).toBeVisible();
    await expect(mainText(page, /^As the by-laws say/)).toBeVisible();

    await page.goto(`${PATH}/savings/${DEPOSIT_ACCOUNT_IDS.child}`);
    await expect(mainText(page, /^Amani Sample, born /)).toBeVisible();
    await page.goto(`${PATH}/savings/${DEPOSIT_ACCOUNT_IDS.fixed}`);
    await expect(mainText(page, /^This money is placed/)).toBeVisible();
    await page.goto(`${PATH}/savings/${DEPOSIT_ACCOUNT_IDS.dormant}`);
    await expect(mainText(page, 'Dormant since')).toBeVisible();
    await page.goto(`${PATH}/savings/${DEPOSIT_ACCOUNT_IDS.schoolFees}`);
    await expect(mainText(page, /^KES\s60,000\.00 by /)).toBeVisible();
  });

  test('states the account between two dates, page by page', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-accounts');
    await enterAdmin(page, SAVINGS, { heading: NUMBER });
    await main(page).getByRole('tab', { name: 'Statement' }).click();
    await expect(page).toHaveURL(/statement\?.*from=/);
    await page.goto(`${SAVINGS}/statement?from=2026-02-01&to=2026-12-31`);
    const rows = table(page, 'Statement').getByRole('row');
    await expect(rows.nth(1)).toContainText(/Balance at the start.*KES\s10,000\.00/);
    await expect(rows.last()).toContainText('Balance carried forward');
    await main(page)
      .getByRole('button', { name: /next page/i })
      .click();
    await expect(rows.nth(1)).toContainText('Balance brought forward');
    await expect(rows.last()).toContainText(/Balance at the end.*KES\s24,000\.00/);

    // A page link that no longer holds starts again, and says so.
    await page.goto(`${SAVINGS}/statement?from=2026-02-01&to=2026-12-31&cursor=v1.bm8.bm8`);
    await expect(mainText(page, /starts again from the first page/)).toBeVisible();
    await expect(rows.nth(1)).toContainText('Balance at the start');
  });

  test("prints every movement of the dates, with the member's number and not their name", async ({
    context,
    page,
  }, testInfo) => {
    await page.addInitScript(() => {
      window.print = () => {
        document.body.dataset.printed = 'yes';
      };
    });
    await authenticate(context, testInfo, 'deposit-accounts');
    await enterAdmin(page, SAVINGS, { heading: NUMBER });
    await page.goto(`${SAVINGS}/statement?from=2026-02-01&to=2026-12-31`);
    await main(page).getByRole('button', { name: 'Print' }).click();
    await expect(page.locator('body[data-printed="yes"]')).toBeAttached();
    await page.emulateMedia({ media: 'print' });
    const paper = page.locator('[data-print-statement]');
    // Thirty movements, more than the page on the screen, between the header and the two balances.
    await expect(paper.getByRole('row')).toHaveCount(33);
    await expect(paper).toContainText('GF-000001');
    await expect(paper).toContainText(/Balance at the end.*KES\s24,000\.00/);
    await expect(paper).not.toContainText('Achieng');
    await expect(page.getByRole('main')).toBeHidden();
  });

  test('shows what a member saves on their record, the two families apart', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-accounts');
    await enterAdmin(page, `/members/${MEMBER_IDS.recorded}`, { heading: 'Achieng Sample' });
    await main(page).getByRole('tab', { name: 'Deposits' }).click();
    const savings = table(page, 'Savings (FOSA)').getByRole('row');
    await expect(savings).toHaveCount(5);
    await expect(savings.last()).toContainText(/Together.*KES\s139,000\.00/);
    const deposits = table(page, 'Member deposits (BOSA)').getByRole('row');
    await expect(deposits).toHaveCount(2);
    await expect(deposits.nth(1)).toContainText(/KES\s30,000\.00.*KES\s66,000\.00/);

    await page.goto(`/members/${MEMBER_IDS.esther}/deposits`);
    await expect(mainText(page, 'This member has no savings account.')).toBeVisible();
  });

  test('shows only the family and the branches the reader may see', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-accounts-branch-scoped');
    await enterAdmin(page, `${PATH}/member-deposits`, { heading: 'Accounts' });
    await expect(mainText(page, /Only accounts of branches you can view/)).toBeVisible();
    await expect(table(page, 'Accounts').getByRole('row')).toHaveCount(3);
    await page.goto(`${PATH}/member-deposits/${DEPOSIT_ACCOUNT_IDS.westlands}`);
    await expect(mainText(page, /don't have access to this account/)).toBeVisible();
    // Accounts elsewhere may be missing, so nothing is added up.
    await page.goto(`/members/${MEMBER_IDS.recorded}/deposits`);
    await expect(table(page, 'Savings (FOSA)')).toBeVisible();
    await expect(main(page).getByText('Together')).toHaveCount(0);
  });

  test('has no tab for a family the reader may not see', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-accounts-savings-only');
    await enterAdmin(page, PATH, { heading: 'Accounts' });
    await expect(main(page).getByRole('tab')).toHaveCount(1);
    await page.goto(DEPOSITS);
    await expect(table(page, 'Movements')).toHaveCount(0);
    await expect(heading(page, 'Account')).toBeVisible();
    await page.goto(`/members/${MEMBER_IDS.recorded}/deposits`);
    await expect(table(page, 'Savings (FOSA)')).toBeVisible();
    await expect(table(page, 'Member deposits (BOSA)')).toHaveCount(0);
  });

  test('opens on member deposits for who may see only those', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-accounts-bosa-only');
    await enterAdmin(page, PATH, { heading: 'Accounts' });
    await expect(page).toHaveURL(`${PATH}/member-deposits`);
    await expect(main(page).getByRole('tab')).toHaveCount(1);
  });

  test('explains an empty list', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-accounts-empty');
    await enterAdmin(page, `${PATH}/member-deposits`, { heading: 'Accounts' });
    await expect(mainText(page, /opens with the first money/)).toBeVisible();
  });
});

test.describe('deposit and savings accounts: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'deposit-accounts');
      await applyA11yCase(page, a11yCase);
      await enterAdmin(page, PATH, { heading: 'Accounts' });
      await expectA11yCaseApplied(page, a11yCase);
      for (const path of [
        PATH,
        DEPOSITS,
        `${SAVINGS}/statement?from=2026-02-01&to=2026-12-31`,
        `/members/${MEMBER_IDS.recorded}/deposits`,
      ]) {
        await page.goto(path);
        await expect(main(page).getByRole('table').first()).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
