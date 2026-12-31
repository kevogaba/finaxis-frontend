import { expect, test, type Page } from '@playwright/test';
import { DEPOSIT_ACCOUNT_IDS, DEPOSIT_REQUEST_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const SCENARIO = 'deposit-requests';
const APPROVALS = '/deposits/approvals';
const account = (slug: 'savings' | 'member-deposits', id: string) =>
  `/deposits/accounts/${slug}/${id}`;
const DEPOSITS = account('member-deposits', DEPOSIT_ACCOUNT_IDS.deposits);
const SCHOOL_FEES = account('savings', DEPOSIT_ACCOUNT_IDS.schoolFees);
const request = (slug: 'savings' | 'member-deposits', id: string) =>
  `/deposits/requests/${slug}/${id}`;
const main = (page: Page) => page.getByRole('main');
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const rows = (page: Page) =>
  main(page).getByRole('table', { name: 'Waiting for a decision' }).getByRole('row');
const more = async (page: Page, item: string) => {
  await main(page)
    .getByRole('button', { name: /^More actions/ })
    .click();
  await page.getByRole('menuitem', { name: item }).click();
};

test.describe('requests about accounts', () => {
  test('asks to freeze an account, once', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, SCHOOL_FEES, { heading: 'S-GF-000001-TARGET' });
    await more(page, 'Freeze the account');
    await expect(dialog(page)).toContainText('Money can still come in, and none can go out.');
    await dialog(page)
      .getByRole('textbox', { name: /^Why/ })
      .fill('The member reported a stolen card');
    await dialog(page).getByRole('button', { name: 'Ask for approval' }).click();

    const waiting = main(page).getByRole('note');
    await expect(waiting).toContainText('A request about this account waits for a second person');
    // Nothing else is offered beside one that waits.
    await expect(main(page).getByRole('link', { name: 'Change details' })).toBeVisible();
    await expect(main(page).getByRole('button', { name: /^More actions/ })).toHaveCount(0);

    await waiting.getByRole('link', { name: 'Freeze the account' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Freeze the account');
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Take back' }).click();
    await dialog(page).getByRole('button', { name: 'Take it back' }).click();
    await expect(mainText(page, 'Taken back', { exact: true })).toBeVisible();
  });

  test('says what is wrong with a legal hold, then asks for it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, DEPOSITS, { heading: 'D-GF-000001-DEPOSITS' });
    await more(page, 'Place a legal hold');
    const amount = main(page).getByRole('textbox', { name: 'Amount in the order (KES)' });
    await amount.fill('0');
    await main(page)
      .getByRole('textbox', { name: 'Number of the court order' })
      .fill('MCCC E90 of 2026');
    await main(page).getByRole('textbox', { name: 'Why' }).fill('Order received today');
    await main(page).getByRole('button', { name: 'Ask for approval' }).click();
    await expect(mainText(page, 'Enter an amount above zero.')).toBeVisible();
    await amount.fill('9000');
    await main(page).getByRole('button', { name: 'Ask for approval' }).click();
    // Back on the account, which says that a request waits.
    await expect(main(page).getByRole('link', { name: 'Place a legal hold' })).toBeVisible();
  });

  test('lists what is held, and lifts only a legal hold', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, DEPOSITS, { heading: 'D-GF-000001-DEPOSITS' });
    await main(page).getByRole('tab', { name: 'Pledges and holds' }).click();
    const held = main(page).getByRole('table', { name: 'Pledges and holds' }).getByRole('row');
    await expect(held).toHaveCount(4);
    await expect(held.filter({ hasText: 'Pledged as a guarantor' })).toContainText('Lifted');
    await expect(main(page).getByRole('button', { name: /^Lift legal hold/ })).toHaveCount(1);
    await main(page).getByRole('button', { name: 'Lift legal hold MCCC E77 of 2026' }).click();
    await expect(dialog(page)).toContainText(/KES\s10,000\.00 under MCCC E77 of 2026/);
    await dialog(page).getByRole('textbox', { name: /^Why/ }).fill('The court ended the order');
    await dialog(page).getByRole('button', { name: 'Ask for approval' }).click();
    await expect(main(page).getByRole('note')).toContainText('Lift a legal hold');
    await expect(main(page).getByRole('button', { name: /^Lift legal hold/ })).toHaveCount(0);
    // Whoever decides sees which order it is about.
    await main(page).getByRole('note').getByRole('link', { name: 'Lift a legal hold' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lift a legal hold');
    await expect(mainText(page, 'MCCC E77 of 2026')).toBeVisible();
    await expect(mainText(page, /KES\s10,000\.00/)).toBeVisible();
  });

  test('asks nothing for a reader', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-accounts');
    await enterAdmin(page, SCHOOL_FEES, { heading: 'S-GF-000001-TARGET' });
    await expect(main(page).getByRole('button', { name: /^More actions/ })).toHaveCount(0);
    await page.goto(`${DEPOSITS}/holds`);
    await expect(mainText(page, 'Nothing is held')).toBeVisible();
  });
});

test.describe('deciding', () => {
  test('approves from the list, and the account is frozen', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, APPROVALS, { heading: 'Approvals' });
    // The heading's row, two requests and the rules of a product; not the reader's own.
    await expect(rows(page)).toHaveCount(4);
    await rows(page).getByRole('link', { name: 'Freeze the account' }).click();
    await main(page).getByRole('button', { name: 'Approve' }).click();
    await expect(dialog(page)).toContainText('The account is frozen at once');
    await dialog(page).getByRole('button', { name: 'Approve' }).click();
    await expect(mainText(page, 'Approved', { exact: true })).toBeVisible();
    await main(page).getByRole('link', { name: 'S-GF-000001-ORDINARY' }).click();
    await expect(mainText(page, 'Frozen', { exact: true })).toBeVisible();
    await page.goto(APPROVALS);
    await expect(rows(page)).toHaveCount(3);
  });

  test('rejects a legal hold with a reason', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, request('member-deposits', DEPOSIT_REQUEST_IDS.legalHold), {
      heading: 'Place a legal hold',
    });
    await expect(mainText(page, 'HCCC E214 of 2026')).toBeVisible();
    await main(page).getByRole('button', { name: 'Reject' }).click();
    await dialog(page)
      .getByRole('textbox', { name: /^Reason/ })
      .fill('The order names somebody else');
    await dialog(page).getByRole('button', { name: 'Reject' }).click();
    await expect(mainText(page, 'The order names somebody else')).toBeVisible();
  });

  test('shows the reader their own, which someone else decides', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, APPROVALS, { heading: 'Approvals' });
    await page.goto(`${APPROVALS}?own=true`);
    await expect(rows(page)).toHaveCount(2);
    await rows(page).getByRole('link', { name: 'Unfreeze the account' }).click();
    await expect(mainText(page, /someone else must approve it/)).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
  });

  test('lets the asker approve where the institution allows it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-requests-self-approval');
    await enterAdmin(page, request('savings', DEPOSIT_REQUEST_IDS.own), {
      heading: 'Unfreeze the account',
    });
    await main(page).getByRole('button', { name: 'Approve' }).click();
    await dialog(page).getByRole('button', { name: 'Approve' }).click();
    await expect(mainText(page, /approved their own request/)).toBeVisible();
  });

  test('has no approvals page for who decides nothing', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-accounts');
    await enterAdmin(page, '/deposits/accounts', { heading: 'Accounts' });
    await expect(page.getByRole('link', { name: 'Approvals' })).toHaveCount(0);
    await page.goto(APPROVALS);
    await expect(rows(page)).toHaveCount(0);
  });
});

test.describe('requests: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`has no serious violations and no overflow (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, SCENARIO);
      await enterAdmin(page, APPROVALS, { heading: 'Approvals' });
      for (const path of [
        APPROVALS,
        request('member-deposits', DEPOSIT_REQUEST_IDS.legalHold),
        `${DEPOSITS}/holds`,
        `${DEPOSITS}/holds/new`,
      ]) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
