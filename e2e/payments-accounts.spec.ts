import { expect, test, type Page } from '@playwright/test';
import { SETTLEMENT_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  headerMenuItem,
  mainText,
  rowsOf,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const PATH = '/payments/accounts';
const TITLE = 'Accounts and layouts';
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => main(page).getByRole('textbox', { name, exact: true });
const section = (page: Page, name: string) => main(page).getByRole('region', { name });
const step = (page: Page, name: string) =>
  expect(main(page).getByRole('heading', { level: 2, name })).toBeVisible();

async function fillAccount(page: Page, set: RegExp) {
  await field(page, 'Name').fill('Cheques at Westlands');
  await field(page, 'Code').fill('cheques_west');
  await selectMuiOption(page, 'Kind', /^Cheque clearing/);
  await selectMuiOption(page, 'Branch', /^Westlands Branch$/);
  await field(page, 'Account number').fill('0099 1234');
  await selectMuiOption(page, 'Account mapping set', set);
}

test.describe('bank accounts and floats', () => {
  test('lists them by their status, in the URL, and opens one', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payments');
    await enterAdmin(page, '/payments', { heading: TITLE });
    await expect(page).toHaveURL((url) => url.pathname === PATH);
    await expect(mainText(page, '5 accounts')).toBeVisible();
    await selectMuiOption(page, 'Status', /^In use$/);
    await expect(page).toHaveURL(/status=APPROVED/);
    await expect(rowsOf(page, 'Bank accounts and floats')).toHaveCount(3);
    await main(page).getByRole('link', { name: 'Main collection account', exact: true }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Main collection account' }),
    ).toBeVisible();
    const account = section(page, 'The account');
    await expect(account).toContainText('********4821');
    await expect(account).toContainText('Head Office');
    await expect(account).toContainText('Main bank account (BANK-MAIN)');
    await expect(account).toContainText('1000-1.2');
    await expect(section(page, 'Statements, files and limits')).toContainText(
      'Sample Bank statement',
    );
  });

  test('moves between the accounts and the layouts', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payments');
    await enterAdmin(page, PATH, { heading: TITLE });
    await main(page).getByRole('tab', { name: 'File layouts' }).click();
    await expect(mainText(page, '6 layouts')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
  });

  test('proposes one, which waits for somebody else', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payments');
    await enterAdmin(page, `${PATH}/new`, { heading: 'New account' });
    await button(page, 'Continue').click();
    await expect(field(page, 'Name')).toHaveAccessibleDescription(/Enter the account's name\./);
    await fillAccount(page, /BANK-MAIN/);
    await button(page, 'Continue').click();

    await step(page, 'Statements and files');
    await selectMuiOption(page, 'A statement is expected every working day', /^Yes$/);
    await button(page, 'Continue').click();
    await expect(mainText(page, 'Choose the layout of the statements you expect.')).toBeVisible();
    await selectMuiOption(page, 'Statement layout', /SAMPLE_BANK_CSV/);
    // Half an amount says so on its field, and loses nothing that was typed.
    await field(page, 'Least to keep (KES)').fill('1,000');
    await button(page, 'Continue').click();
    await expect(mainText(page, 'Enter an amount, such as 50000.')).toBeVisible();
    await field(page, 'Least to keep (KES)').fill('1000');
    await button(page, 'Continue').click();

    await step(page, 'Check');
    await expect(main(page)).toContainText('CHEQUES_WEST');
    await expect(main(page)).toContainText('Sample Bank statement (SAMPLE_BANK_CSV)');
    await button(page, 'Send for approval').click();

    // The set's ledger account is another account's: the form goes back to it.
    await step(page, 'The account');
    await expect(mainText(page, /Choose a set with a ledger account of its own/)).toBeVisible();
    await selectMuiOption(page, 'Account mapping set', /CHEQUES/);
    await button(page, 'Continue').click();
    await button(page, 'Continue').click();
    await button(page, 'Send for approval').click();

    await expect(
      page.getByRole('heading', { level: 1, name: 'Cheques at Westlands' }),
    ).toBeVisible();
    await expect(main(page)).toContainText('Pending approval');
    await expect(
      mainText(page, 'You proposed this account, so someone else must approve it.'),
    ).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await expect(section(page, 'The account')).toContainText('*****1234');
    await button(page, 'Withdraw').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Withdraw' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Proposal withdrawn' })).toBeVisible();
  });

  test('approves what somebody else proposed', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payments');
    await enterAdmin(page, `${PATH}/${SETTLEMENT_IDS.pending}`, { heading: 'Second bank account' });
    await button(page, 'Approve').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Account approved' })).toBeVisible();
    await expect(main(page)).toContainText('In use');
    await expect(main(page).getByRole('link', { name: 'Edit settings' })).toBeVisible();
  });

  test('rejects one with a reason', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payments');
    await enterAdmin(page, `${PATH}/${SETTLEMENT_IDS.pending}`, { heading: 'Second bank account' });
    await button(page, 'Reject').click();
    const dialog = page.getByRole('alertdialog', { name: 'Reject this account?' });
    await dialog.getByRole('textbox', { name: 'Reason for rejecting' }).fill('Wrong branch.');
    await dialog.getByRole('button', { name: 'Reject' }).click();
    await expect(section(page, 'Details')).toContainText('Wrong branch.');
  });

  test('lets its proposer approve it only with the second person switched off', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payments-self-approval');
    await enterAdmin(page, `${PATH}/${SETTLEMENT_IDS.pending}`, { heading: 'Second bank account' });
    await expect(mainText(page, /Your institution lets you approve it yourself/)).toBeVisible();
    await button(page, 'Approve').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
    await expect(section(page, 'Details')).toContainText('None: approved by the person');
  });

  test('changes the settings of one in use, and closes it', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payments');
    await enterAdmin(page, `${PATH}/${SETTLEMENT_IDS.float}`, { heading: 'Mobile money float' });
    await main(page).getByRole('link', { name: 'Edit settings' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Edit account settings' }),
    ).toBeVisible();
    await expect(field(page, 'Least to keep (KES)')).toHaveValue('100000');
    await field(page, 'Most to keep (KES)').fill('90000');
    await button(page, 'Save').click();
    await expect(mainText(page, /can't be less than the least/)).toBeVisible();
    await field(page, 'Most to keep (KES)').fill('900000');
    await button(page, 'Save').click();
    await expect(section(page, 'Statements, files and limits')).toContainText(
      'KES 100,000.00 to KES 900,000.00',
    );
    await headerMenuItem(page, 'Mobile money float', 'Close account');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Close account' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Account closed' })).toBeVisible();
    await expect(section(page, 'Details')).toContainText('Closed by');
  });

  test('offers no change to a reader', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payments-reader');
    await enterAdmin(page, PATH, { heading: TITLE });
    await expect(main(page).getByRole('link', { name: 'New account' })).toHaveCount(0);
    await page.goto(`${PATH}/new`);
    await expect(mainText(page, "Your role doesn't let you add accounts.")).toBeVisible();
    await page.goto(`${PATH}/${SETTLEMENT_IDS.bank}`);
    await expect(section(page, 'The account')).toContainText('********4821');
    await expect(button(page, 'Close account')).toHaveCount(0);
    await expect(main(page).getByRole('link', { name: 'Edit settings' })).toHaveCount(0);
  });

  test('says what is missing before the first one', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payments-empty');
    await enterAdmin(page, PATH, { heading: TITLE });
    await expect(mainText(page, 'No accounts')).toBeVisible();
    await main(page).getByRole('link', { name: 'New account' }).click();
    await expect(mainText(page, 'No approved mapping set')).toBeVisible();
  });

  test.describe('accessibility', () => {
    const PAGES = [
      ['the list', PATH, TITLE],
      ['an account', `${PATH}/${SETTLEMENT_IDS.pending}`, 'Second bank account'],
      ['a new account', `${PATH}/new`, 'New account'],
      ['the settings', `${PATH}/${SETTLEMENT_IDS.bank}/edit`, 'Edit account settings'],
    ] as const;
    for (const a11yCase of A11Y_CASES) {
      for (const [name, path, heading] of PAGES) {
        test(`has no serious or critical violations: ${name} (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
          context,
          page,
        }, testInfo) => {
          await applyA11yCase(page, a11yCase);
          await authenticate(context, testInfo, 'payments');
          await enterAdmin(page, path, { heading });
          await expectA11yCaseApplied(page, a11yCase);
          await expectNoSeriousOrCriticalViolations(page);
        });
      }
    }
  });
});
