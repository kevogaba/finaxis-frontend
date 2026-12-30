import { expect, test, type Page } from '@playwright/test';
import { TILL_IDS, TRANSFER_IDS } from './fake-api/scenarios.mts';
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

const PATH = '/payments/till';
const TRANSFERS = '/payments/cash-transfers';
const COMING = `${TRANSFERS}/${TRANSFER_IDS.coming}`;
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const link = (page: Page, name: string) => main(page).getByRole('link', { name, exact: true });
const field = (page: Page, name: string | RegExp) => main(page).getByRole('textbox', { name });
const figure = (page: Page, name: string) => main(page).getByRole('group', { name, exact: true });
const toast = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text });
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });

test.describe('my till', () => {
  test('opens a till nobody has, once', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'my-till-none');
    await enterAdmin(page, PATH, { heading: 'My till' });
    await button(page, 'Open till').click();
    await expect(mainText(page, 'Choose a till.')).toBeVisible();
    await main(page).getByRole('combobox', { name: 'Till' }).click();
    // The front counter and the second counter are in somebody's hands.
    await expect(page.getByRole('option')).toHaveCount(2);
    await page.getByRole('option', { name: /^Side window/ }).click();
    await button(page, 'Open till').click();
    await expect(heading(page, 'Side window')).toBeVisible();
    await expect(figure(page, 'Cash in the till')).toContainText(/KES\s0\.00/);
    await expect(mainText(page, 'No cash has moved')).toBeVisible();
    await expect(button(page, 'Send cash')).toHaveCount(0);
  });

  test('shows the day: the figures, what is on its way and each movement', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'my-till');
    await enterAdmin(page, PATH, { heading: 'Front counter' });
    await expect(figure(page, 'Cash in the till')).toContainText(/KES\s63,250\.50/);
    await expect(figure(page, 'Taken from members')).toContainText(/KES\s15,750\.50/);
    await expect(figure(page, 'Taken from members')).toContainText('3 receipts, 1 undone');
    await expect(figure(page, 'Paid to members')).toContainText(/KES\s2,500\.00/);
    await expect(rowsOf(page, 'Cash on its way')).toHaveCount(2);
    const moved = rowsOf(page, 'Cash in and out');
    await expect(moved).toHaveCount(7);
    // The newest first.
    await expect(moved.nth(1)).toContainText('Receipt R00000106');
    await expect(moved.last()).toContainText('Cash received');
  });

  test('receives cash, only as much as was sent', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'my-till');
    await enterAdmin(page, COMING, { heading: /30,000\.00/ });
    await button(page, 'Receive the cash').click();
    const dialog = page.getByRole('dialog', { name: 'Receive the cash?' });
    await dialog.getByRole('textbox', { name: 'Counted (KES)' }).fill('29000');
    await dialog.getByRole('button', { name: 'Receive the cash' }).click();
    await expect(dialog).toContainText('Not what was sent.');
    await dialog.getByRole('textbox', { name: 'Counted (KES)' }).fill('30000');
    await dialog.getByRole('button', { name: 'Receive the cash' }).click();
    await expect(toast(page, 'Cash received')).toBeVisible();
    await expect(main(page)).toContainText('Received by');
    await expect(button(page, 'Receive the cash')).toHaveCount(0);
    await link(page, 'Front counter').click();
    await expect(heading(page, 'Front counter')).toBeVisible();
    await expect(main(page)).toContainText(/KES\s93,250\.50/);
  });

  test('asks for the branch the cash arrives in', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'my-till');
    await enterAdmin(page, COMING, { heading: /30,000\.00/, branch: /Westlands/ });
    await expect(mainText(page, /^Select Head Office/)).toBeVisible();
    await expect(button(page, 'Receive the cash')).toHaveCount(0);
  });

  test('counts, waits on a difference, counts again and sends the cash', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'my-till');
    await enterAdmin(page, PATH, { heading: 'Front counter' });
    await link(page, 'Count and close').click();
    await expect(heading(page, 'Count and close')).toBeVisible();
    await field(page, /1,000\.00$/).fill('63');
    await field(page, /200\.00$/).fill('1');
    const totals = main(page).getByRole('status').filter({ hasText: 'Should be there' });
    await expect(totals).toContainText(/Short by KES\s50\.50/);
    await button(page, 'Save the count').click();
    await expect(mainText(page, 'Say why the count is different.')).toBeVisible();
    await field(page, 'Why is it different?').fill('Wrong change given.');
    await button(page, 'Save the count').click();
    await expect(heading(page, 'Front counter')).toBeVisible();
    await expect(mainText(page, /^A supervisor decides on the difference\./)).toBeVisible();
    await expect(link(page, 'Send cash')).toHaveCount(0);

    await button(page, 'Count again').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Count again' }).click();
    await expect(toast(page, 'The till is open again')).toBeVisible();
    await link(page, 'Count and close').click();
    await field(page, /1,000\.00$/).fill('63');
    await field(page, /200\.00$/).fill('1');
    await field(page, /\s50\.00$/).fill('1');
    await field(page, /0\.50$/).fill('1');
    await expect(totals).toContainText('None');
    await button(page, 'Save the count').click();

    // All of it, to the branch's own vault, unless they say otherwise.
    await expect(mainText(page, /^Next, send all the cash/)).toBeVisible();
    await link(page, 'Send cash').click();
    await expect(field(page, 'Amount (KES)')).toHaveValue('63250.5');
    await expect(main(page).getByRole('combobox', { name: 'Send it to' })).toHaveValue(
      /^Head Office vault/,
    );
    await button(page, 'Ask to send').click();
    await expect(heading(page, /63,250\.50/)).toBeVisible();
    await expect(mainText(page, /someone else must approve it/)).toBeVisible();
    await button(page, 'Withdraw').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Withdraw' }).click();
    await expect(toast(page, 'Request withdrawn')).toBeVisible();
  });

  test('closes an empty till, which ends the day', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'my-till-emptied');
    await enterAdmin(page, PATH, { heading: 'Front counter' });
    await button(page, 'Close the till').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Close the till' }).click();
    await expect(toast(page, 'Till closed')).toBeVisible();
    await expect(mainText(page, /^You closed your till for today/)).toBeVisible();
    await expect(button(page, 'Count again')).toHaveCount(0);
  });

  test('says when the till holds too much', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'my-till-over-limit');
    await enterAdmin(page, PATH, { heading: 'Front counter' });
    await expect(mainText(page, /^The till holds more than it may/)).toBeVisible();
  });

  test('asks for the total alone where no notes are listed', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'my-till-no-notes');
    await enterAdmin(page, `${PATH}/count`, { heading: 'Count and close' });
    await field(page, 'Counted (KES)').fill('63250.5');
    await button(page, 'Save the count').click();
    await expect(mainText(page, /^Next, send all the cash/)).toBeVisible();
  });

  test('opens the module on the till of a teller', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'my-till-teller');
    await enterAdmin(page, '/payments', { heading: 'Front counter' });
    await expect(page).toHaveURL((url) => url.pathname === PATH);
  });

  test('asks a teller of one branch to select it', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'my-till-one-branch');
    await enterAdmin(page, PATH, { heading: 'Front counter', branch: /All branches/ });
    await expect(mainText(page, /^Select Head Office at the top/)).toBeVisible();
    await expect(link(page, 'Count and close')).toHaveCount(0);
    await page.goto(`${PATH}/count`);
    await expect(mainText(page, /^Select Head Office at the top/)).toBeVisible();
  });

  test('refuses who holds no till', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'tills-reader');
    await enterAdmin(page, PATH, { heading: 'My till' });
    await expect(mainText(page, "Your role doesn't let you hold a till.")).toBeVisible();
  });
});

test.describe('cash between tills', () => {
  test('lists it beside the tills, filtered in the URL, and decides a request', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'my-till');
    await enterAdmin(page, '/payments/tills', { heading: 'Tills and cash' });
    await page.getByRole('tab', { name: 'Cash between tills' }).click();
    await expect(rowsOf(page, 'Cash between tills')).toHaveCount(4);
    await selectMuiOption(page, 'Status', /^To decide$/);
    await expect(page).toHaveURL(/status=PENDING/);
    await expect(rowsOf(page, 'Cash between tills')).toHaveCount(2);
    await rowsOf(page, 'Cash between tills').getByRole('link').click();
    await expect(heading(page, /20,000\.00/)).toBeVisible();
    await button(page, 'Approve').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
    await expect(toast(page, 'Transfer approved')).toBeVisible();
    await expect(mainText(page, /^Whoever has Head Office vault open today/)).toBeVisible();
    await button(page, 'Call off').click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('textbox').fill('The window needs it after all.');
    await dialog.getByRole('button', { name: 'Call off' }).click();
    await expect(toast(page, 'Transfer called off')).toBeVisible();
    await expect(main(page)).toContainText('The window needs it after all.');
  });

  test("leaves the holder's own request to somebody else", async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'my-till-asked');
    await enterAdmin(page, `${TRANSFERS}/${TRANSFER_IDS.own}`, { heading: /20,000\.00/ });
    await expect(button(page, 'Withdraw')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
  });

  test('lets the holder approve it with the second person switched off', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'my-till-self-approval');
    await enterAdmin(page, `${TRANSFERS}/${TRANSFER_IDS.own}`, { heading: /20,000\.00/ });
    await button(page, 'Approve').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
    await expect(main(page)).toContainText('(who asked for it)');
  });

  test('opens a day of a till with its movements', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'my-till');
    await enterAdmin(page, `/payments/tills/${TILL_IDS.open}`, { heading: 'Front counter' });
    await rowsOf(page, 'Days').getByRole('link').first().click();
    await expect(heading(page, /^Front counter, /)).toBeVisible();
    await expect(rowsOf(page, 'Cash in and out')).toHaveCount(7);
  });

  test.describe('accessibility', () => {
    const pages = [
      { name: 'opening a till', scenario: 'my-till-none', path: PATH, title: 'My till' },
      { name: 'my till', scenario: 'my-till', path: PATH, title: 'Front counter' },
      { name: 'the count', scenario: 'my-till', path: `${PATH}/count`, title: 'Count and close' },
      { name: 'sending cash', scenario: 'my-till', path: `${TRANSFERS}/new`, title: 'Send cash' },
      { name: 'the list', scenario: 'my-till', path: TRANSFERS, title: 'Tills and cash' },
      { name: 'a transfer', scenario: 'my-till', path: COMING, title: /30,000\.00/ },
    ] as const;
    for (const { name, scenario, path, title } of pages) {
      for (const a11yCase of A11Y_CASES) {
        test(`has no serious or critical violations: ${name} (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
          context,
          page,
        }, testInfo) => {
          await applyA11yCase(page, a11yCase);
          await authenticate(context, testInfo, scenario);
          await enterAdmin(page, path, { heading: title });
          await expectA11yCaseApplied(page, a11yCase);
          await expectNoSeriousOrCriticalViolations(page);
        });
      }
    }
  });
});
