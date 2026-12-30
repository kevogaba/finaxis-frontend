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

const SCENARIO = 'deposit-accounts-keeper';
const PATH = '/deposits/accounts';
const NEW = `${PATH}/new`;
const DEPOSITS = `${PATH}/member-deposits/${DEPOSIT_ACCOUNT_IDS.deposits}`;
const SCHOOL_FEES = `${PATH}/savings/${DEPOSIT_ACCOUNT_IDS.schoolFees}`;
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

async function choose(page: Page, name: string) {
  await main(page).getByRole('combobox', { name: 'What to open' }).click();
  await page.getByRole('option', { name }).click();
}

test.describe('opening and changing an account', () => {
  test('finds the member by number, never in the address, and opens savings for a child', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, PATH, { heading: 'Accounts' });
    await main(page).getByRole('link', { name: 'Open an account' }).click();
    const number = main(page).getByRole('textbox', { name: 'Member number' });
    await number.fill('GF-999999');
    await main(page).getByRole('button', { name: 'Continue' }).click();
    await expect(main(page).getByRole('alert')).toBeVisible();
    await number.fill('GF-000004');
    await main(page).getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(new RegExp(`${NEW}\\?member=${MEMBER_IDS.daudi}$`));
    await expect(mainText(page, /home branch/)).toBeVisible();

    await choose(page, "Children's savings");
    await main(page).getByRole('button', { name: 'Open account' }).click();
    await expect(mainText(page, "Enter the child's name.")).toBeVisible();
    await main(page).getByRole('textbox', { name: "Child's name" }).fill('Baraka Sample');
    await main(page).getByLabel("Child's date of birth").fill('2020-05-06');
    await main(page).getByRole('button', { name: 'Open account' }).click();
    // The member has one of these already, so the number goes on counting.
    await expect(heading(page, 'S-GF-000004-CHILDREN-2')).toBeVisible();
    await expect(mainText(page, /^Baraka Sample, born /)).toBeVisible();
  });

  test('opens member deposits with a monthly amount, from the member’s record', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, `/members/${MEMBER_IDS.daudi}/deposits`, { heading: 'Daudi Sample' });
    await main(page).getByRole('link', { name: 'Open an account' }).click();
    await choose(page, 'Monthly deposits');
    const monthly = main(page).getByRole('textbox', { name: 'Monthly amount (KES)' });
    await monthly.fill('1500');
    await main(page).getByRole('button', { name: 'Open account' }).click();
    await expect(mainText(page, /below the least in the by-laws/)).toBeVisible();
    await monthly.fill('2500');
    await main(page).getByRole('button', { name: 'Open account' }).click();
    await expect(heading(page, 'D-GF-000004-DEPOSITS')).toBeVisible();
    await expect(mainText(page, /^KES\s2,500\.00 since /)).toBeVisible();

    // One account of each kind of member deposit.
    await page.goto(`${NEW}?member=${MEMBER_IDS.daudi}`);
    await main(page).getByRole('combobox', { name: 'What to open' }).click();
    await expect(page.getByRole('option', { name: 'Everyday savings' })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Monthly deposits' })).toHaveCount(0);
  });

  test('changes the monthly amount and keeps the earlier ones', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, DEPOSITS, { heading: 'D-GF-000001-DEPOSITS' });
    await main(page).getByRole('link', { name: 'Change the monthly amount' }).click();
    await main(page).getByRole('textbox', { name: 'New monthly amount (KES)' }).fill('4000');
    await main(page).getByRole('combobox', { name: 'From' }).click();
    await page.getByRole('option').nth(1).click();
    await main(page).getByRole('button', { name: 'Save' }).click();
    const rows = main(page).getByRole('table', { name: 'Monthly amounts' }).getByRole('row');
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(1)).toContainText(/KES\s4,000\.00.*Starts later/);
    await expect(rows.nth(2)).toContainText(/February 2026.*KES\s3,000\.00.*Now/);
    await expect(rows.nth(3)).toContainText('Replaced by a later one');
  });

  test('chooses where the yearly interest goes', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, DEPOSITS, { heading: 'D-GF-000001-DEPOSITS' });
    await main(page)
      .getByRole('button', { name: /^More actions/ })
      .click();
    await page.getByRole('menuitem', { name: 'Choose where interest goes' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: 'Yearly interest goes to' }).click();
    const cash = page.getByRole('option').nth(3);
    const label = (await cash.textContent()) ?? '';
    await cash.click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(mainText(page, label)).toBeVisible();
  });

  test('changes what a savings account is for', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, SCHOOL_FEES, { heading: 'S-GF-000001-TARGET' });
    await main(page)
      .getByRole('button', { name: /^More actions/ })
      .click();
    await page.getByRole('menuitem', { name: 'Change details' }).click();
    const name = main(page).getByRole('textbox', { name: 'Name for this account' });
    await expect(name).toHaveValue('School fees');
    await expect(main(page).getByLabel('Reach it by')).toHaveValue('2027-01-04');
    await name.fill('University fees');
    await main(page).getByRole('button', { name: 'Save' }).click();
    await expect(heading(page, 'S-GF-000001-TARGET')).toBeVisible();
    await expect(mainText(page, /University fees/)).toBeVisible();
  });

  test('says why nothing can be opened or changed', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, NEW, { heading: 'Open an account' });
    await page.goto(`${NEW}?member=${MEMBER_IDS.suspended}`);
    await expect(mainText(page, /Only an active member/)).toBeVisible();
    await page.goto(`/members/${MEMBER_IDS.suspended}/deposits`);
    await expect(main(page).getByRole('tab', { name: 'Deposits' })).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Open an account' })).toHaveCount(0);
    await page.goto(`${PATH}/member-deposits/${DEPOSIT_ACCOUNT_IDS.exited}`);
    await expect(heading(page, 'D-GF-000029-DEPOSITS')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Change the monthly amount' })).toHaveCount(
      0,
    );
    await page.goto(`${PATH}/member-deposits/${DEPOSIT_ACCOUNT_IDS.exited}/monthly/new`);
    await expect(mainText(page, 'This account is closed')).toBeVisible();
  });

  test('offers nothing to someone who only reads', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-accounts');
    await enterAdmin(page, PATH, { heading: 'Accounts' });
    await expect(main(page).getByRole('link', { name: 'Open an account' })).toHaveCount(0);
    await page.goto(DEPOSITS);
    await expect(heading(page, 'D-GF-000001-DEPOSITS')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Change the monthly amount' })).toHaveCount(
      0,
    );
    await page.goto(`${DEPOSITS}/monthly/new`);
    await expect(mainText(page, /doesn't let you change accounts/)).toBeVisible();
  });
});

test.describe('opening and changing an account: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, SCENARIO);
      await applyA11yCase(page, a11yCase);
      await enterAdmin(page, NEW, { heading: 'Open an account' });
      await expectA11yCaseApplied(page, a11yCase);
      await page.goto(`${NEW}?member=${MEMBER_IDS.daudi}`);
      await choose(page, 'Saving for a goal');
      await expect(main(page).getByLabel('Reach it by')).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
      for (const path of [
        NEW,
        `${DEPOSITS}/monthly`,
        `${DEPOSITS}/monthly/new`,
        `${SCHOOL_FEES}/details`,
      ]) {
        await page.goto(path);
        await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
