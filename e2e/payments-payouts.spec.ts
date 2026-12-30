import { expect, test, type Page } from '@playwright/test';
import { IDS, MEMBER_IDS, PAYOUT_IDS } from './fake-api/scenarios.mts';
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

const PATH = '/payments/payouts';
const TITLE = { heading: 'Paying members' };
const payout = (key: keyof typeof PAYOUT_IDS) => `${PATH}/${PAYOUT_IDS[key]}`;
const DAUDI = `/members/${MEMBER_IDS.daudi}`;
const PAY_BACK = `${DAUDI}/held-money/${IDS.headOffice}/pay-back`;
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
/** An act that isn't one of the header's two buttons. */
async function openAct(page: Page, name: string) {
  await main(page)
    .getByRole('button', { name: /^More actions/ })
    .click();
  await page.getByRole('menuitem', { name }).click();
}

test.describe('payouts', () => {
  test('are found by number, by how they stand and by member', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payouts');
    await enterAdmin(page, PATH, TITLE);
    await expect(rowsOf(page, 'Payouts')).toHaveCount(7);
    await selectMuiOption(page, 'Status', /^Failed$/);
    await expect(rowsOf(page, 'Payouts')).toHaveCount(2);
    await expect(rowsOf(page, 'Payouts').nth(1)).toContainText('1,450.00');
    await page.goto(`${PATH}?payout_number=P00000103`);
    await expect(rowsOf(page, 'Payouts')).toHaveCount(2);
    await expect(rowsOf(page, 'Payouts').nth(1)).toContainText('Mobile money');
    await page.goto(`${PATH}?member_id=${MEMBER_IDS.daudi}`);
    await expect(rowsOf(page, 'Payouts')).toHaveCount(3);
    await main(page).getByRole('link', { name: 'Show everybody’s' }).click();
    await expect(rowsOf(page, 'Payouts')).toHaveCount(7);
  });

  test('in cash are approved by a second person', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payouts');
    await enterAdmin(page, payout('cash'), { heading: /800\.00/ });
    await expect(mainText(page, 'It is paid once a second person approves it.')).toBeVisible();
    await button(page, 'Approve').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
    await expect(mainText(page, 'A teller can now pay it to the member.')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
  });

  test('by bank go out in a file, or another way once somebody says so', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payouts');
    await enterAdmin(page, payout('noAccount'), { heading: /640\.00/ });
    await expect(mainText(page, /no approved mobile money number/)).toBeVisible();
    await page.goto(payout('bank'));
    await expect(mainText(page, 'It waits for the next payment file.')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'The account ending 4567' })).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await button(page, 'Choose how to pay').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: 'Paid by' }).click();
    await page.getByRole('option', { name: 'Cheque' }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(button(page, 'Approve')).toBeVisible();
  });

  test('are cancelled with a reason, and the member is owed the money again', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payouts');
    await enterAdmin(page, payout('cash'), { heading: /800\.00/ });
    await openAct(page, 'Cancel this payout');
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('textbox').fill('The member asked us to keep it');
    await dialog.getByRole('button', { name: 'Cancel this payout' }).click();
    await expect(mainText(page, 'The member asked us to keep it')).toBeVisible();
    await expect(mainText(page, /owed the money again/)).toBeVisible();
  });

  test('that were sent are confirmed with the reference', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payouts');
    await enterAdmin(page, payout('sent'), { heading: /2,310\.00/ });
    await button(page, 'It was paid').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox').fill('QK77ABC');
    await dialog.getByRole('button', { name: 'It was paid' }).click();
    await expect(mainText(page, 'QK77ABC')).toBeVisible();
    await expect(button(page, 'It failed')).toHaveCount(0);
  });

  test('that were sent may have failed', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payouts');
    await enterAdmin(page, payout('sent'), { heading: /2,310\.00/ });
    await button(page, 'It failed').click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('combobox').click();
    await page.getByRole('option', { name: 'The money came back' }).click();
    await dialog.getByRole('button', { name: 'It failed' }).click();
    await expect(mainText(page, /^The money came back\. The member is owed/)).toBeVisible();
  });

  test('are approved by who released the money only where the institution allows it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payouts-self-approval');
    await enterAdmin(page, payout('cash'), { heading: /800\.00/ });
    await expect(mainText(page, /high-severity event/)).toBeVisible();
    await button(page, 'Approve').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
    await expect(mainText(page, 'A teller can now pay it to the member.')).toBeVisible();
  });

  test('are not approved or cancelled by who released the money otherwise', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payouts-own');
    await enterAdmin(page, payout('cash'), { heading: /800\.00/ });
    await expect(mainText(page, /a colleague must approve it/)).toBeVisible();
    await expect(button(page, 'Choose how to pay')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await expect(main(page).getByRole('button', { name: /^More actions/ })).toHaveCount(0);
  });

  test('are only read without the permissions', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payouts-view-only');
    await enterAdmin(page, payout('cash'), { heading: /800\.00/ });
    await expect(button(page, 'Approve')).toHaveCount(0);
    await expect(button(page, 'Choose how to pay')).toHaveCount(0);
    await page.goto(PAY_BACK);
    await expect(mainText(page, "This money can't be paid back here")).toBeVisible();
  });
});

test('money held is paid back to the member', async ({ context, page }, testInfo) => {
  await authenticate(context, testInfo, 'payouts');
  await enterAdmin(page, `${DAUDI}/payments`, { heading: /Daudi/ });
  await expect(rowsOf(page, 'Payouts')).toHaveCount(3);
  await main(page)
    .getByRole('link', { name: /^Pay it back/ })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pay back money held' })).toBeVisible();
  const amount = main(page).getByRole('textbox', { name: 'Amount (KES)' });
  await expect(amount).toHaveValue('2000.00');
  await amount.fill('2500');
  await button(page, 'Ask for the payout').click();
  await expect(mainText(page, 'The branch holds less than this.')).toBeVisible();
  await amount.fill('1500');
  await button(page, 'Ask for the payout').click();
  await expect(page.getByRole('heading', { level: 1, name: /1,500\.00/ })).toBeVisible();
  // He prefers his bank account, so a file pays him.
  await expect(mainText(page, 'It waits for the next payment file.')).toBeVisible();
  await page.goto(`${DAUDI}/payments`);
  await expect(rowsOf(page, 'Money held').nth(1)).toContainText('500.00');
  await expect(rowsOf(page, 'Payouts')).toHaveCount(4);
});

for (const a11yCase of A11Y_CASES) {
  test(`payouts are accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'payouts');
    await enterAdmin(page, PATH, TITLE);
    await expectA11yCaseApplied(page, a11yCase);
    await expect(rowsOf(page, 'Payouts')).toHaveCount(7);
    await expectNoSeriousOrCriticalViolations(page);
    await page.goto(payout('sent'));
    await button(page, 'It was paid').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
    await page.goto(PAY_BACK);
    await expect(button(page, 'Ask for the payout')).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
  });
}
