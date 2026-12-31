import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS, PAYOUT_IDS, TELLER_APPROVAL_IDS } from './fake-api/scenarios.mts';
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

const PATH = '/payments/till/pay';
const LIST = 'To be paid in cash';
const SAVINGS = 'Savings to be paid in cash';
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name });
const link = (page: Page, name: string | RegExp) => main(page).getByRole('link', { name });
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });

test.describe('cash paid out at a till', () => {
  test('goes to a member once the teller saw who they are', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'cash-out');
    await enterAdmin(page, '/payments/till', { heading: 'Front counter' });
    await link(page, 'Pay cash out').click();
    await expect(heading(page, 'Pay cash out')).toBeVisible();
    await expect(rowsOf(page, LIST)).toHaveCount(4);
    await main(page).getByRole('textbox', { name: 'Member number' }).fill('no such number');
    await button(page, 'Show what they are owed').click();
    await expect(mainText(page, 'No member you can view has this number.')).toBeVisible();
    await page
      .getByRole('table', { name: LIST })
      .getByRole('row', { name: /1,250\.00/ })
      .getByRole('link')
      .click();
    await expect(button(page, /^Pay KES\s1,250\.00$/)).toBeVisible();
    await button(page, /^Pay KES\s1,250\.00$/).click();
    await expect(mainText(page, /^See a document that shows who they are/)).toBeVisible();
    await selectMuiOption(page, 'Identity seen', /^National ID$/);
    await button(page, /^Pay KES\s1,250\.00$/).click();
    await expect(heading(page, /^Give the member KES\s1,250\.00$/)).toBeVisible();
    await expect(mainText(page, 'Paid', { exact: true })).toBeVisible();
    await expect(link(page, 'Front counter')).toBeVisible();
    await link(page, 'Back to my till').click();
    await expect(mainText(page, /62,000\.50/).first()).toBeVisible();
    await expect(link(page, 'Payout P00000107')).toBeVisible();
    await page.goto(`${PATH}/${PAYOUT_IDS.ready}`);
    await expect(mainText(page, /^It was paid already/)).toBeVisible();
  });

  test('is shown for one member', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'cash-out');
    await enterAdmin(page, '/payments/till', { heading: 'Front counter' });
    await page.goto(`${PATH}?member=${MEMBER_IDS.daudi}`);
    await expect(mainText(page, /^To be paid to Daudi/)).toBeVisible();
    await expect(rowsOf(page, LIST)).toHaveCount(3);
    await page.goto(`${PATH}?member=${MEMBER_IDS.esther}`);
    await expect(mainText(page, 'Nothing to pay in cash')).toBeVisible();
    await link(page, 'Another member').click();
    await expect(rowsOf(page, LIST)).toHaveCount(4);
  });

  test('is never more than the till holds, and never one that waits', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'cash-out');
    await enterAdmin(page, '/payments/till', { heading: 'Front counter' });
    await page.goto(`${PATH}/${PAYOUT_IDS.large}`);
    await expect(mainText(page, /^Your till holds less than this/)).toBeVisible();
    // Savings that left the account just before still say so, and where the payout waits.
    await page.goto(`${PATH}/${PAYOUT_IDS.large}?taken=1`);
    await expect(mainText(page, /^The money left the savings account/)).toBeVisible();
    await expect(link(page, /^See payout/)).toHaveAttribute(
      'href',
      `/payments/payouts/${PAYOUT_IDS.large}`,
    );
    await page.goto(`${PATH}/${PAYOUT_IDS.cash}`);
    await expect(mainText(page, /^It waits for a second person/)).toBeVisible();
    // The payout’s own page offers it only when this till can pay it.
    await page.goto(`/payments/payouts/${PAYOUT_IDS.large}`);
    await expect(heading(page, /600,000\.00/)).toBeVisible();
    await expect(link(page, 'Pay it at my till')).toHaveCount(0);
    await page.goto(`/payments/payouts/${PAYOUT_IDS.ready}`);
    await link(page, 'Pay it at my till').click();
    await expect(button(page, /^Pay KES\s1,250\.00$/)).toBeVisible();
  });

  test('of another branch needs the right to post there', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'cash-out-one-branch');
    await enterAdmin(page, '/payments/till', { heading: 'Front counter' });
    await page.goto(`${PATH}/${PAYOUT_IDS.westlands}`);
    await expect(mainText(page, /^It belongs to another branch/)).toBeVisible();
  });

  test('above the teller’s limit is asked for', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'cash-out-above-limit');
    await enterAdmin(page, '/payments/till', { heading: 'Front counter' });
    await page.goto(`${PATH}/${PAYOUT_IDS.large}`);
    await selectMuiOption(page, 'Identity seen', /^Passport$/);
    await button(page, /^Pay KES\s600,000\.00$/).click();
    await expect(mainText(page, /^This is more than you may pay on your own/)).toBeVisible();
    await button(page, 'Ask for approval').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(/600,000\.00 to Daudi/);
    await expect(dialog).toContainText('Give no cash until then');
    await dialog.getByRole('button', { name: 'Ask for approval' }).click();
    await expect(mainText(page, /^Pay cash to Daudi/)).toBeVisible();
    await expect(link(page, 'Open the payout')).toBeVisible();
  });

  test('of savings needs no approval of the payout', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'cash-out-savings');
    await enterAdmin(page, '/payments/till', { heading: 'Front counter' });
    await page.goto(PATH);
    await expect(rowsOf(page, SAVINGS)).toHaveCount(3);
    const approved = page.getByRole('table', { name: LIST, exact: true });
    await expect(approved.getByRole('row')).toHaveCount(4);
    await page.goto(`${PATH}?member=${MEMBER_IDS.esther}`);
    await expect(rowsOf(page, SAVINGS)).toHaveCount(2);
    await expect(mainText(page, 'Nothing to pay in cash')).toHaveCount(0);
    // Its own page sends the teller to the till, and offers nobody an approval.
    await page.goto(`/payments/payouts/${PAYOUT_IDS.savings}`);
    await expect(mainText(page, /^A teller can pay it from their till/)).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await link(page, 'Pay it at my till').click();
    await selectMuiOption(page, 'Identity seen', /^National ID$/);
    await button(page, /^Pay KES\s2,000\.00$/).click();
    await expect(heading(page, /^Give the member KES\s2,000\.00$/)).toBeVisible();
    // Above the teller's limit a colleague is asked, as for other cash.
    await page.goto(`${PATH}/${PAYOUT_IDS.largeSavings}`);
    await selectMuiOption(page, 'Identity seen', /^Passport$/);
    await button(page, /^Pay KES\s550,000\.00$/).click();
    await button(page, 'Ask for approval').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Ask for approval' }).click();
    await expect(mainText(page, /^Pay cash to Daudi/)).toBeVisible();
  });

  test('is paid once with the approval', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'cash-out-approved');
    await enterAdmin(page, `/payments/teller-approvals/${TELLER_APPROVAL_IDS.own}`, {
      heading: /600,000\.00/,
    });
    await link(page, 'Pay the cash').click();
    await expect(mainText(page, /^A colleague approved this/)).toBeVisible();
    await selectMuiOption(page, 'Identity seen', /^National ID$/);
    await button(page, /^Pay KES\s600,000\.00$/).click();
    await expect(heading(page, /^Give the member/)).toBeVisible();
    await page.goto(`/payments/teller-approvals/${TELLER_APPROVAL_IDS.own}`);
    await expect(mainText(page, 'Used', { exact: true })).toBeVisible();
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`paying cash is accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'cash-out');
    await applyA11yCase(page, a11yCase);
    await enterAdmin(page, '/payments/till', { heading: 'Front counter' });
    for (const path of [PATH, `${PATH}/${PAYOUT_IDS.ready}`]) {
      await page.goto(path);
      await expect(heading(page, 'Pay cash out')).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    }
  });
}
