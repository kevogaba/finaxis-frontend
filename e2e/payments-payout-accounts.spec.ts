import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS, PAYOUT_ACCOUNT_IDS } from './fake-api/scenarios.mts';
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

const PATH = '/payments/payout-accounts';
const LIST = 'Where members are paid';
const TAB = `/members/${MEMBER_IDS.daudi}/payments`;
const OF_MEMBER = 'Where the member is paid';
const account = (key: 'daudi' | 'asked') =>
  `/members/${MEMBER_IDS.daudi}/payout-accounts/${PAYOUT_ACCOUNT_IDS[key]}`;
const ASKED = 'Bank account ending 1122';
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name });
const field = (page: Page, name: string) => main(page).getByRole('textbox', { name });

test.describe('where members are paid', () => {
  test('is decided by a second person, who opens the whole account first', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payout-accounts');
    await enterAdmin(page, PATH, { heading: 'Paying members' });
    await expect(rowsOf(page, LIST)).toHaveCount(5);
    await selectMuiOption(page, 'Status', /^To decide$/);
    await expect(rowsOf(page, LIST)).toHaveCount(2);
    await main(page).getByRole('link', { name: ASKED }).click();
    await expect(page.getByRole('heading', { level: 1, name: ASKED })).toBeVisible();
    await expect(mainText(page, 'The account ending 4567')).toBeVisible();
    await expect(mainText(page, '0550001122')).toHaveCount(0);
    await button(page, 'Show the whole account').click();
    await expect(mainText(page, '0550001122')).toBeVisible();
    await expect(mainText(page, 'Daudi Sample', { exact: true })).toBeVisible();
    await button(page, 'Approve').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('It replaces the account ending 4567.');
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(mainText(page, 'In use')).toBeVisible();
    await expect(button(page, 'Show the whole account')).toHaveCount(0);
    await page.goto(account('daudi'));
    await expect(mainText(page, 'No longer used', { exact: true })).toBeVisible();
  });

  test('is rejected with a reason', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payout-accounts');
    await enterAdmin(page, account('asked'), { heading: ASKED });
    await button(page, 'Reject').click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('textbox').fill('The name is different');
    await dialog.getByRole('button', { name: 'Reject' }).click();
    await expect(mainText(page, 'The name is different')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
  });

  test('is proposed on the member’s record, and withdrawn by who proposed it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payout-accounts');
    await enterAdmin(page, TAB, { heading: /Daudi/ });
    await expect(rowsOf(page, OF_MEMBER)).toHaveCount(3);
    await main(page).getByRole('link', { name: 'Add an account' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Add a payout account' }),
    ).toBeVisible();
    // A bank account already waits for him.
    await selectMuiOption(page, 'How the member is paid', /^Bank account$/);
    await button(page, 'Propose account').click();
    await expect(mainText(page, 'Enter the account number.')).toBeVisible();
    await field(page, 'Name on the account').fill('Daudi Sample');
    await field(page, 'Account number').fill('0110999888');
    await field(page, 'Bank code').fill('01');
    await button(page, 'Propose account').click();
    await expect(mainText(page, /^An account of this kind already waits/)).toBeVisible();
    await selectMuiOption(page, 'How the member is paid', /^Mobile money$/);
    await expect(field(page, 'Account number')).toHaveCount(0);
    await field(page, 'Phone number').fill('0712000199');
    await button(page, 'Propose account').click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Mobile money ending 0199' }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/payout-accounts\/[0-9a-f-]{36}$/);
    await expect(button(page, 'Approve')).toHaveCount(0);
    await expect(button(page, 'Show the whole account')).toHaveCount(0);
    await button(page, 'Withdraw').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Withdraw' }).click();
    await expect(mainText(page, 'Withdrawn', { exact: true })).toBeVisible();
  });

  test('stops being used when somebody says so', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payout-accounts');
    await enterAdmin(page, account('daudi'), { heading: 'Bank account ending 4567' });
    await button(page, 'Stop using it').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Stop using it' }).click();
    await expect(mainText(page, 'No longer used', { exact: true })).toBeVisible();
    await page.goto(TAB);
    await expect(rowsOf(page, OF_MEMBER)).toHaveCount(2);
  });

  test('is approved by who proposed it only where the institution allows it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payout-accounts-self-approval');
    await enterAdmin(page, account('asked'), { heading: ASKED });
    await expect(mainText(page, /high-severity event/)).toBeVisible();
    await button(page, 'Approve').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
    await expect(mainText(page, 'None: approved by the person who proposed it')).toBeVisible();
  });

  test('is not decided by who proposed it otherwise', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payout-accounts-own');
    await enterAdmin(page, account('asked'), { heading: ASKED });
    await expect(button(page, 'Withdraw')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await expect(button(page, 'Reject')).toHaveCount(0);
  });

  test('is only read without the permissions', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payout-accounts-view-only');
    await enterAdmin(page, account('asked'), { heading: ASKED });
    await expect(button(page, 'Approve')).toHaveCount(0);
    await expect(button(page, 'Show the whole account')).toHaveCount(0);
    await page.goto(TAB);
    await expect(rowsOf(page, OF_MEMBER)).toHaveCount(3);
    await expect(main(page).getByRole('link', { name: 'Add an account' })).toHaveCount(0);
    await page.goto(`/members/${MEMBER_IDS.daudi}/payout-accounts/new`);
    await expect(mainText(page, 'No account can be added here')).toBeVisible();
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`payout accounts are accessible (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'payout-accounts');
    await enterAdmin(page, PATH, { heading: 'Paying members' });
    await expectA11yCaseApplied(page, a11yCase);
    await expect(rowsOf(page, LIST)).toHaveCount(5);
    await expectNoSeriousOrCriticalViolations(page);
    await page.goto(account('asked'));
    await button(page, 'Show the whole account').click();
    await expect(mainText(page, '0550001122')).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
    await page.goto(`/members/${MEMBER_IDS.daudi}/payout-accounts/new`);
    await selectMuiOption(page, 'How the member is paid', /^Bank account$/);
    await expect(field(page, 'Bank code')).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
  });
}
