import { expect, test, type Page } from '@playwright/test';
import { TILL_IDS } from './fake-api/scenarios.mts';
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

const PATH = '/payments/tills';
const TITLE = 'Tills and cash';
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const link = (page: Page, name: string) => main(page).getByRole('link', { name, exact: true });
const field = (page: Page, name: string) => main(page).getByRole('textbox', { name, exact: true });
const section = (page: Page, name: string) => main(page).getByRole('region', { name });
const row = (page: Page, name: string) =>
  rowsOf(page, 'Tills and vaults').filter({ has: page.getByRole('link', { name, exact: true }) });
const toast = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text });

test.describe('tills and vaults', () => {
  test('says where the cash is and who holds it, filtered in the URL', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'tills');
    await enterAdmin(page, '/payments', { heading: TITLE });
    await expect(page).toHaveURL((url) => url.pathname === PATH);
    await expect(mainText(page, '6 tills')).toBeVisible();
    await expect(row(page, 'Front counter')).toContainText('Second Checker');
    await expect(row(page, 'Front counter')).toContainText('Must send cash');
    await expect(row(page, 'Second counter')).toContainText('Difference to decide');
    await expect(row(page, 'Side window')).toContainText('Nobody');
    await expect(row(page, 'Westlands vault')).toContainText('No limit');
    await selectMuiOption(page, 'Branch', /^Westlands Branch$/);
    await expect(page).toHaveURL(/branch_id=/);
    await expect(rowsOf(page, 'Tills and vaults')).toHaveCount(2);
  });

  test('approves the difference of a till somebody else holds', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'tills');
    await enterAdmin(page, `${PATH}/${TILL_IDS.short}`, { heading: 'Second counter' });
    const count = section(page, 'The count');
    await expect(count).toContainText(/Short by KES\s100\.00/);
    await expect(count).toContainText('One hundred less after the last payment.');
    await expect(rowsOf(page, 'Days')).toHaveCount(3);
    await button(page, 'Approve the difference').click();
    const dialog = page.getByRole('dialog', { name: 'Approve the difference?' });
    await expect(dialog).toContainText(/Short by KES\s100\.00 is booked/);
    await dialog.getByRole('button', { name: 'Approve the difference' }).click();
    await expect(toast(page, 'Difference approved')).toBeVisible();
    await expect(count).toContainText('Backend Jane Manager');
    await expect(section(page, 'Now')).toContainText(/KES\s38,100\.00/);
    await expect(button(page, 'Approve the difference')).toHaveCount(0);
  });

  test('asks for the branch of the till before its difference is decided', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'tills');
    await enterAdmin(page, `${PATH}/${TILL_IDS.short}`, {
      heading: 'Second counter',
      branch: /Westlands/,
    });
    await expect(mainText(page, /^Select Head Office/)).toBeVisible();
    await expect(button(page, 'Approve the difference')).toHaveCount(0);
  });

  test("leaves the holder's own difference to somebody else", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'tills-own-difference');
    await enterAdmin(page, `${PATH}/${TILL_IDS.short}`, { heading: 'Second counter' });
    await expect(
      mainText(page, 'You hold this till, so someone else must decide the difference.'),
    ).toBeVisible();
    await expect(button(page, 'Approve the difference')).toHaveCount(0);
  });

  test('lets the holder approve it with the second person switched off', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'tills-self-approval');
    await enterAdmin(page, `${PATH}/${TILL_IDS.short}`, { heading: 'Second counter' });
    await button(page, 'Approve the difference').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve the difference' }).click();
    await expect(section(page, 'The count')).toContainText('(the person who held the till)');
  });

  test('opens a closed day again, with a reason', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'tills');
    await enterAdmin(page, `${PATH}/${TILL_IDS.done}`, { heading: 'Side window' });
    await button(page, 'Reopen the day').click();
    const dialog = page.getByRole('dialog', { name: 'Reopen the day?' });
    await dialog.getByRole('textbox', { name: 'Reason for reopening' }).fill('A late payment.');
    await dialog.getByRole('button', { name: 'Reopen the day' }).click();
    await expect(toast(page, 'Day reopened')).toBeVisible();
    await expect(section(page, 'The count')).toContainText('A late payment.');
    await expect(section(page, 'Now')).toContainText('Second Checker');
  });

  test('adds a till, changes its limit and closes it for good', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'tills');
    await enterAdmin(page, PATH, { heading: TITLE });
    await link(page, 'New till').click();
    await expect(page.getByRole('heading', { level: 1, name: 'New till' })).toBeVisible();
    await selectMuiOption(page, 'Kind', /^Vault/);
    await selectMuiOption(page, 'Branch', /^Westlands Branch$/);
    await field(page, 'Name').fill('Westlands counter');
    await field(page, 'Code').fill('till-wl-1');
    await button(page, 'Add').click();
    // Westlands has a vault, so the platform refuses a second.
    await expect(mainText(page, /The branch has a vault already/)).toBeVisible();
    await selectMuiOption(page, 'Kind', /^Till/);
    await button(page, 'Add').click();
    await expect(mainText(page, 'Enter the most cash this till may hold.')).toBeVisible();
    await field(page, 'Most cash it may hold (KES)').fill('50000');
    await button(page, 'Add').click();

    await expect(page.getByRole('heading', { level: 1, name: 'Westlands counter' })).toBeVisible();
    await expect(main(page)).toContainText('TILL-WL-1');
    await link(page, 'Edit').click();
    await field(page, 'Most cash it may hold (KES)').fill('75000');
    await button(page, 'Save').click();
    await expect(section(page, 'Now')).toContainText(/KES\s75,000\.00/);
    await button(page, 'More actions for Westlands counter').click();
    await page.getByRole('menuitem', { name: 'Close for good' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Close for good' }).click();
    await expect(toast(page, 'Till closed')).toBeVisible();
    await expect(main(page)).toContainText('Closed for good');
    await expect(link(page, 'Edit')).toHaveCount(0);
  });

  test('keeps to the branches a person may see', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'tills-branch-scoped');
    await enterAdmin(page, PATH, { heading: TITLE });
    await expect(mainText(page, 'Only tills of branches you can view are shown.')).toBeVisible();
    await expect(mainText(page, '5 tills')).toBeVisible();
    await expect(link(page, 'Westlands vault')).toHaveCount(0);
    await link(page, 'Second counter').click();
    await expect(button(page, 'Approve the difference')).toBeVisible();
    await page.goto(`${PATH}/${TILL_IDS.westlandsVault}`);
    await expect(main(page)).not.toContainText('Westlands vault');
    // The bank accounts are the institution's: a grant at one branch opens none of them.
    await page.goto('/payments/accounts');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Accounts and layouts' }),
    ).toBeVisible();
    await expect(main(page).getByRole('tab')).toHaveCount(0);
  });

  test('offers no change to a reader', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'tills-reader');
    await enterAdmin(page, PATH, { heading: TITLE });
    await expect(link(page, 'New till')).toHaveCount(0);
    await page.goto(`${PATH}/new`);
    await expect(mainText(page, "Your role doesn't let you add tills.")).toBeVisible();
    await page.goto(`${PATH}/${TILL_IDS.done}`);
    await expect(section(page, 'Now')).toContainText('Nobody');
    await expect(button(page, 'Reopen the day')).toHaveCount(0);
    await expect(link(page, 'Edit')).toHaveCount(0);
  });

  test('says what to add first', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'tills-empty');
    await enterAdmin(page, PATH, { heading: TITLE });
    await expect(mainText(page, /Add the vault of each branch first/)).toBeVisible();
  });

  test.describe('accessibility', () => {
    const PAGES = [
      ['the list', PATH, TITLE],
      ['a till', `${PATH}/${TILL_IDS.short}`, 'Second counter'],
      ['a new till', `${PATH}/new`, 'New till'],
      ['the settings', `${PATH}/${TILL_IDS.open}/edit`, 'Edit till'],
    ] as const;
    for (const a11yCase of A11Y_CASES) {
      for (const [name, path, heading] of PAGES) {
        test(`has no serious or critical violations: ${name} (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
          context,
          page,
        }, testInfo) => {
          await applyA11yCase(page, a11yCase);
          await authenticate(context, testInfo, 'tills');
          await enterAdmin(page, path, { heading });
          await expectA11yCaseApplied(page, a11yCase);
          await expectNoSeriousOrCriticalViolations(page);
        });
      }
    }
  });
});
