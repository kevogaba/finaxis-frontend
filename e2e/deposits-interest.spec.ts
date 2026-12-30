import { expect, test, type Page } from '@playwright/test';
import { INTEREST_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const LIST = '/deposits/interest';
const LEAVING = `${LIST}/leaving-rates`;
const CURRENT = `${LIST}/${INTEREST_IDS.current}`;
const HEADING = { heading: 'Yearly interest' };
const TITLE = /, 2025$/;
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const link = (page: Page, name: string) => main(page).getByRole('link', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const confirm = (page: Page, name: string) =>
  dialog(page).getByRole('button', { name, exact: true });
const table = (page: Page, name: string) => main(page).getByRole('table', { name, exact: true });
const status = (page: Page, value: string) => main(page).getByText(value, { exact: true }).first();
const field = (page: Page, name: RegExp) => main(page).getByRole('textbox', { name });
const more = (page: Page) => main(page).getByRole('button', { name: /^More actions/ });
const choose = async (page: Page, name: RegExp, option: string | RegExp) => {
  await main(page).getByRole('combobox', { name }).click();
  await page.getByRole('option', { name: option }).click();
};
const attach = async (page: Page) => {
  await main(page)
    .locator('input[type=file]')
    .setInputFiles({
      name: 'minute.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4'),
    });
  await button(page, 'Attach minute').click();
};

test.describe('yearly interest', () => {
  test('lists the years and the rates for people who leave', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-interest-reader');
    await enterAdmin(page, LIST, HEADING);
    const rows = table(page, 'Yearly interest').getByRole('row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toContainText(/2025.*9\.5%.*KES\s8,170\.00.*Pending approval/);
    await expect(rows.nth(2)).toContainText(/2024.*9%.*Paid/);
    await expect(link(page, 'Declare interest')).toHaveCount(0);

    await main(page).getByRole('tab', { name: 'Rate for people who leave' }).click();
    const rates = table(page, 'Rates for people who leave').getByRole('row');
    await expect(rates).toHaveCount(3);
    await choose(page, /^Status/, 'Approved');
    await expect(rates).toHaveCount(2);
    await expect(rates.nth(1)).toContainText(/2 Feb 2026.*7%.*You/);
  });

  test('declares a year, and the page follows the working out', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-interest-to-declare');
    await enterAdmin(page, LIST, HEADING);
    await link(page, 'Declare interest').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Declare interest' })).toBeVisible();
    await button(page, 'Work it out').click();
    await expect(mainText(page, 'Choose the year.')).toBeVisible();
    // 2026 isn't over, so it isn't offered.
    await main(page).getByRole('combobox', { name: /^Year/ }).click();
    await expect(page.getByRole('option', { name: /2026/ })).toHaveCount(0);
    await page.getByRole('option', { name: /2025/ }).click();
    await field(page, /^Rate a year/).fill('9.5');
    await button(page, 'Work it out').click();

    await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
    await expect(status(page, 'Pending approval')).toBeVisible({ timeout: 15_000 });
    await expect(mainText(page, /KES\s8,170\.00/)).toBeVisible();
    await expect(mainText(page, /someone else must approve it/)).toBeVisible();
    await button(page, 'Take back').click();
    await confirm(page, 'Take it back').click();
    await expect(status(page, 'Taken back')).toBeVisible();
  });

  test('pays it from the surplus where the by-laws say so', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-interest-surplus');
    await enterAdmin(page, `${LIST}/new`, { heading: 'Declare interest' });
    await choose(page, /^Year/, /2025/);
    await field(page, /^Rate a year/).fill('9.5');
    await button(page, 'Work it out').click();
    await expect(main(page).getByRole('alert').first()).toContainText(/surplus/i);
    await choose(page, /^Surplus/, /9,000\.00/);
    await button(page, 'Work it out').click();
    await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
    await expect(link(page, 'How it was shared out')).toBeVisible();
  });

  test('is approved after seeing the tax, and paid once the minute is there', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-interest-pending');
    await enterAdmin(page, CURRENT, { heading: TITLE });
    await expect(mainText(page, /KES\s408\.50/)).toBeVisible();
    await expect(mainText(page, /KES\s7,761\.50/)).toBeVisible();
    await button(page, 'Approve').click();
    await expect(dialog(page)).toContainText(/KES\s8,170\.00 as owed to members on 2 accounts/);
    await confirm(page, 'Approve').click();
    await expect(status(page, 'Not paid yet')).toBeVisible({ timeout: 15_000 });
    await expect(button(page, 'Pay members')).toHaveCount(0);
  });

  test('pays each member, and says who is still owed', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-interest-posted');
    await enterAdmin(page, CURRENT, { heading: TITLE });
    const steps = main(page).getByRole('list', { name: 'What is left before members are paid' });
    await expect(steps.getByRole('listitem').nth(1)).toContainText('Not yet.');
    await steps.getByRole('link', { name: 'Attach the minute' }).click();
    await attach(page);
    await expect(steps.getByRole('listitem').nth(1)).toContainText('Done.');
    await button(page, 'Pay members').click();
    await expect(dialog(page)).toContainText(/can't be undone/);
    await confirm(page, 'Pay members').click();
    await expect(status(page, 'Partly paid')).toBeVisible({ timeout: 15_000 });
    await expect(mainText(page, /KES\s1,805\.00 is still owed/)).toBeVisible();

    await main(page).getByRole('tab', { name: 'Members' }).click();
    const rows = table(page, 'Interest by member').getByRole('row');
    await expect(rows).toHaveCount(3);
    await choose(page, /^Show/, /owed/i);
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText('Still owed');
  });

  test('is undone before anybody is paid', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-interest-posted');
    await enterAdmin(page, CURRENT, { heading: TITLE });
    await more(page).click();
    await page.getByRole('menuitem', { name: 'Undo the declaration' }).click();
    await dialog(page)
      .getByRole('textbox', { name: 'Reason for undoing' })
      .fill('The members agreed to 9.75%.');
    await confirm(page, 'Undo it').click();
    await expect(status(page, 'Undone')).toBeVisible();
    await expect(mainText(page, 'The members agreed to 9.75%.')).toBeVisible();
  });

  test('says why nobody can be paid while the law’s tax is unknown', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-interest-no-tax');
    await enterAdmin(page, CURRENT, { heading: TITLE });
    await expect(mainText(page, /doesn't state the tax on interest yet/)).toBeVisible();
    await expect(button(page, 'Pay members')).toHaveCount(0);
  });

  test('asks a second person to approve it', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-interest-own');
    await enterAdmin(page, CURRENT, { heading: TITLE });
    await expect(mainText(page, /someone else must approve it/)).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
  });

  test('is approved alone where the institution allows it', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-interest-alone');
    await enterAdmin(page, CURRENT, { heading: TITLE });
    await button(page, 'Approve').click();
    await confirm(page, 'Approve').click();
    await expect(status(page, 'Not paid yet')).toBeVisible({ timeout: 15_000 });
    await expect(mainText(page, /approved their own/)).toBeVisible();
  });

  test('proposes a rate for people who leave', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-interest-to-declare');
    await enterAdmin(page, LEAVING, HEADING);
    // One waits already, and a product has one at a time.
    await link(page, 'Propose a rate').click();
    await field(page, /^Rate a year/).fill('7.5');
    await main(page)
      .getByLabel(/^First day/)
      .fill('2026-11-01');
    await button(page, 'Propose rate').click();
    await expect(main(page).getByRole('alert').first()).toContainText(/waits for a decision/);
  });

  test('approves a rate for people who leave', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-interest-pending');
    await enterAdmin(page, '/deposits/approvals', { heading: 'Approvals' });
    await main(page).getByRole('row').filter({ hasText: '1 Sep 2026' }).getByRole('link').click();
    await button(page, 'Approve').click();
    await confirm(page, 'Approve').click();
    await expect(status(page, 'Approved')).toBeVisible();
  });
});

test.describe('yearly interest: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'deposit-interest-posted');
      await applyA11yCase(page, a11yCase);
      await enterAdmin(page, LIST, HEADING);
      await expect(table(page, 'Yearly interest')).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(CURRENT);
      await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(`${CURRENT}/members`);
      await expect(table(page, 'Interest by member')).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(`${LIST}/new`);
      await expect(page.getByRole('heading', { level: 1, name: 'Declare interest' })).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
