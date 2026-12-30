import { expect, test, type Page } from '@playwright/test';
import { DEPOSIT_ACCOUNT_IDS, UNCLAIMED_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const LIST = '/deposits/unclaimed';
const CURRENT = `${LIST}/${UNCLAIMED_IDS.current}`;
const RESERVED = `${LIST}/${UNCLAIMED_IDS.reserved}`;
const HEADING = { heading: 'Unclaimed savings' };
const AMOUNT = /^KES\s4,300\.00$/;
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const link = (page: Page, name: string) => main(page).getByRole('link', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const confirm = (page: Page, name: string) =>
  dialog(page).getByRole('button', { name, exact: true });
const status = (page: Page, value: string) => main(page).getByText(value, { exact: true }).first();
const more = (page: Page) => main(page).getByRole('button', { name: /^More actions/ });
const step = (page: Page, name: RegExp) =>
  main(page)
    .getByRole('list', { name: 'Steps the law asks for' })
    .getByRole('listitem')
    .filter({ hasText: name });

test.describe('unclaimed savings', () => {
  test('lists the savings nobody used, and what each waits for', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-unclaimed-ready');
    await enterAdmin(page, LIST, HEADING);
    const rows = main(page).getByRole('table', { name: 'Unclaimed savings' }).getByRole('row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toContainText(/Wanjiru Example.*4,300\.00.*reserve.*Notice given/);
    await expect(rows.nth(1)).toContainText('The days are over');
    await expect(rows.nth(2)).toContainText(/2,150\.00.*In the reserve/);
    await main(page)
      .getByRole('combobox', { name: /^Status/ })
      .click();
    await page.getByRole('option', { name: 'Nobody told yet' }).click();
    await expect(mainText(page, 'No savings match this status.')).toBeVisible();
  });

  test('records who was told, and says how long to wait', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-unclaimed');
    await enterAdmin(page, CURRENT, { heading: AMOUNT });
    await button(page, 'Record the notice').click();
    await confirm(page, 'Record it').click();
    await expect(dialog(page)).toContainText('Enter the day the member or their next of kin');
    await dialog(page).getByLabel('Member told on').fill('2026-08-20');
    await confirm(page, 'Record it').click();
    await expect(status(page, 'Notice given')).toBeVisible();
    await expect(step(page, /^Tell the member/)).toContainText('Told on 20 Aug 2026.');
    await expect(step(page, /^Wait 60 days/)).toContainText('Until 19 Oct 2026.');
    await expect(button(page, 'Propose it for approval')).toHaveCount(0);
  });

  test('attaches the minute and proposes it', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-unclaimed-ready');
    await enterAdmin(page, CURRENT, { heading: AMOUNT });
    await link(page, 'Attach the minute').click();
    await main(page)
      .locator('input[type=file]')
      .setInputFiles({
        name: 'minute.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4'),
      });
    await button(page, 'Attach minute').click();
    await expect(page.getByRole('heading', { level: 1, name: AMOUNT })).toBeVisible();
    const download = page.waitForEvent('download');
    await step(page, /^Minute/)
      .getByRole('button', { name: /minute/ })
      .click();
    expect((await download).suggestedFilename()).toBe('general-meeting-minute.pdf');

    await button(page, 'Propose it for approval').click();
    await expect(dialog(page)).toContainText(/KES\s4,300\.00.*goes to the SACCO's reserve/);
    await confirm(page, 'Propose it').click();
    await expect(status(page, 'Pending approval')).toBeVisible();
    await button(page, 'Take back').click();
    await confirm(page, 'Take it back').click();
    await expect(status(page, 'Notice given')).toBeVisible();
  });

  test('approves it, which closes the account', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-unclaimed-pending');
    await enterAdmin(page, '/deposits/approvals', { heading: 'Approvals' });
    await main(page).getByRole('link', { name: 'Unclaimed savings' }).click();
    await expect(page.getByRole('heading', { level: 1, name: AMOUNT })).toBeVisible();
    await button(page, 'Approve').click();
    await confirm(page, 'Approve').click();
    await expect(status(page, 'In the reserve')).toBeVisible();
    await expect(main(page).getByRole('heading', { level: 1, name: AMOUNT })).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await page.goto(`/deposits/accounts/savings/${DEPOSIT_ACCOUNT_IDS.dormant}`);
    await expect(status(page, 'Closed')).toBeVisible();
  });

  test('asks for the branch of the account before approving', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-unclaimed-pending');
    await enterAdmin(page, CURRENT, { heading: AMOUNT, branch: /Westlands/ });
    await expect(mainText(page, /^Select Head Office.* to approve this/)).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
  });

  test('sends it back with a reason', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-unclaimed-pending');
    await enterAdmin(page, CURRENT, { heading: AMOUNT });
    await button(page, 'Reject').click();
    await dialog(page)
      .getByRole('textbox', { name: /^Reason/ })
      .fill('Try the new phone number');
    await confirm(page, 'Reject').click();
    await expect(mainText(page, 'Sent back: Try the new phone number')).toBeVisible();
    await expect(status(page, 'Notice given')).toBeVisible();
  });

  test('approves alone where the institution allows it, and records the claim', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-unclaimed-alone');
    await enterAdmin(page, CURRENT, { heading: AMOUNT });
    await button(page, 'Approve').click();
    await confirm(page, 'Approve').click();
    await expect(status(page, 'Sent to the authority')).toBeVisible();
    await expect(mainText(page, /approved their own proposal/)).toBeVisible();
    await button(page, 'Record the member’s claim').click();
    await dialog(page)
      .getByRole('textbox', { name: /reference/ })
      .fill('UFAA 2026/118');
    await confirm(page, 'Record it').click();
    await expect(status(page, 'Claimed from the authority')).toBeVisible();
    await expect(mainText(page, 'UFAA 2026/118')).toBeVisible();
  });

  test('keeps the money of a member who came back', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-unclaimed-used');
    await enterAdmin(page, CURRENT, { heading: AMOUNT });
    await expect(mainText(page, /^The member used the account on 20 Aug 2026/)).toBeVisible();
    await expect(button(page, 'Propose it for approval')).toHaveCount(0);
    await more(page).click();
    await page.getByRole('menuitem', { name: 'Bring back into use' }).click();
    await dialog(page)
      .getByRole('textbox', { name: /^(Why|Reason)/ })
      .fill('The member came in with their ID');
    await dialog(page).getByRole('button').last().click();
    await expect(dialog(page)).toHaveCount(0);
    await page.goto(CURRENT);
    await expect(more(page)).toHaveCount(0);
  });

  test('says nothing to a reader without the permission', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposits');
    await enterAdmin(page, LIST, HEADING);
    await expect(main(page).getByRole('table')).toHaveCount(0);
  });

  for (const testCase of A11Y_CASES) {
    test(`stays accessible: ${testCase.colorScheme}, ${testCase.label}`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'deposit-unclaimed-ready');
      await applyA11yCase(page, testCase);
      await enterAdmin(page, LIST, HEADING);
      await expectA11yCaseApplied(page, testCase);
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(RESERVED);
      await expect(status(page, 'In the reserve')).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(CURRENT);
      await button(page, 'Change the notice').click();
      await expect(dialog(page)).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
