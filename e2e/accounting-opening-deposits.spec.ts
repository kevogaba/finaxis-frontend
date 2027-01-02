import { expect, test, type Page } from '@playwright/test';
import { openingBatchSeedId } from './fake-api/routes/opening-balances.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  statusChip,
} from './support/admin';
import { authenticate } from './support/auth';

// Members' deposits and savings, two tabs of an opening balance batch. The seed's draft opens with
// 52,000.00 of member deposits at Head Office, where members add up to 40,000.00; the savings, and
// the interest owed on them, agree.

const RECORD = `/accounting/opening-balances/${openingBatchSeedId(1)}`;
const DEPOSITS = `${RECORD}/member-deposits`;
const SAVINGS = `${RECORD}/savings`;
const SAVINGS_HEADER =
  'member_number,product_code,old_account_number,amount,last_activity_on,accrued_interest,rate_percent,placed_on,matures_on,instruction';

const main = (page: Page) => page.getByRole('main');
const enter = (page: Page, path: string, heading: string | RegExp = /^Opening balances as of/) =>
  enterAdmin(page, path, { heading, branch: null });
const table = (page: Page, name: string) => main(page).getByRole('table', { name, exact: true });
const field = (page: Page, name: string) => main(page).getByRole('textbox', { name });
const press = (page: Page, name: string) => main(page).getByRole('button', { name }).click();
const openDialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

async function pick(page: Page, name: RegExp, option: RegExp) {
  await main(page).getByRole('combobox', { name }).click();
  await page.getByRole('option', { name: option }).click();
}

async function choose(page: Page, csv: string) {
  await main(page)
    .getByLabel('CSV file')
    .setInputFiles({ name: 'savings.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
}

test('compares the deposits of each branch, and adding the missing ones lets the batch be submitted', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-deposits-as-preparer');
  await enter(page, RECORD);
  await press(page, 'Submit for approval');
  await openDialog(page).getByRole('button', { name: 'Submit for approval' }).click();
  await expect(openDialog(page)).toContainText('Member deposits, Savings and Loans tabs');
  await openDialog(page).getByRole('button', { name: 'Cancel' }).click();

  await main(page).getByRole('tab', { name: 'Member deposits' }).click();
  const branches = table(page, 'Member deposits by branch');
  await expect(branches.getByRole('row', { name: /Head Office/ })).toContainText(
    /KES\s12,000\.00 missing/,
  );
  await main(page).getByRole('link', { name: 'Add member' }).click();
  await field(page, 'Member number').fill('GF-999999');
  await pick(page, /Product/, /DEPOSITS/);
  await field(page, 'Balance (KES)').fill('12000');
  await field(page, 'Monthly amount (KES)').fill('1500');
  await press(page, 'Save');
  await expect(mainText(page, /No admitted member who is staying has this number/)).toBeVisible();
  await field(page, 'Member number').fill('GF-000004');
  await press(page, 'Save');

  await expect(mainText(page, /^Every branch agrees with its members' deposits\./)).toBeVisible();
  await expect(table(page, 'Member deposits').getByRole('row')).toHaveCount(4);
  await press(page, 'Submit for approval');
  await openDialog(page).getByRole('button', { name: 'Submit for approval' }).click();
  await expect(statusChip(page, 'Pending approval')).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'Add member' })).toHaveCount(0);
});

test("changes and removes a member's deposits", async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'opening-deposits-as-preparer');
  await enter(page, DEPOSITS);
  const list = table(page, 'Member deposits');
  await list
    .getByRole('button', { name: /^Edit / })
    .first()
    .click();
  await openDialog(page).getByLabel('Balance (KES)').fill('52000');
  await openDialog(page).getByLabel('Monthly amount (KES)').fill('');
  await openDialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(openDialog(page)).toHaveCount(0);
  await expect(mainText(page, /^Every branch agrees/)).toBeVisible();

  await list
    .getByRole('button', { name: /^Remove / })
    .last()
    .click();
  await openDialog(page).getByRole('button', { name: 'Remove' }).click();
  await expect(openDialog(page)).toHaveCount(0);
  await expect(list.getByRole('row')).toHaveCount(2);
});

test('adds a fixed deposit in two steps, and what it asks follows the product', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-deposits-as-preparer');
  await enter(page, SAVINGS);
  await expect(mainText(page, /^Every branch agrees with its members' savings\./)).toBeVisible();
  await expect(mainText(page, /^Every branch agrees with its interest owed/)).toBeVisible();
  await main(page).getByRole('link', { name: 'Add account' }).click();

  await field(page, 'Member number').fill('GF-000005');
  await pick(page, /Product/, /ORDINARY/);
  await field(page, 'Old account number').fill('FD 9');
  await field(page, 'Balance (KES)').fill('5000');
  await press(page, 'Continue');
  await expect(main(page).getByLabel('Interest owed')).toBeVisible();
  await expect(main(page).getByLabel(/^Yearly interest rate/)).toHaveCount(0);
  await press(page, 'Back');
  await pick(page, /Product/, /FIXED/);
  await press(page, 'Continue');
  await main(page).getByLabel('Interest owed').fill('40');
  await press(page, 'Save');
  await expect(mainText(page, /^Check the highlighted fields: /)).toContainText('When it ends');
  await main(page)
    .getByLabel(/^Yearly interest rate/)
    .fill('9.5');
  await main(page)
    .getByLabel(/^Started on/)
    .fill('2026-05-01');
  await main(page)
    .getByLabel(/^Ends on/)
    .fill('2026-08-31');
  await pick(page, /When it ends/, /and its interest/);
  await press(page, 'Save');
  await expect(mainText(page, 'Choose a day after the opening date.')).toBeVisible();
  await main(page)
    .getByLabel(/^Ends on/)
    .fill('2026-11-01');
  await press(page, 'Save');

  const added = table(page, 'Savings').getByRole('row', { name: /FD 9/ });
  await expect(added).toContainText('9.5% from');
  await expect(added).toContainText(/KES\s5,000\.00/);
  await expect(
    table(page, 'Interest owed on savings by branch').getByRole('row', { name: /Head Office/ }),
  ).toContainText(/KES\s40\.00 too much/);
});

test('changes a savings account on a page of its own', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'opening-deposits-as-preparer');
  await enter(page, SAVINGS);
  await table(page, 'Savings')
    .getByRole('link', { name: /^Edit .*FD 7$/ })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Edit savings account' })).toBeVisible();
  await expect(field(page, 'Balance (KES)')).toHaveValue('100000.00');
  await expect(main(page).getByLabel(/^Ends on/)).toHaveValue('2027-03-01');
  await field(page, 'Balance (KES)').fill('90000');
  await press(page, 'Save');
  await expect(
    table(page, 'Savings by branch').getByRole('row', { name: /Head Office/ }),
  ).toContainText(/KES\s10,000\.00 missing/);
  await expect(table(page, 'Savings').getByRole('row', { name: /FD 7/ })).toContainText('10.5%');

  await page.goto(`${SAVINGS}/edit?product=60000000-0000-4000-8000-000000000002&account=GONE`);
  await expect(mainText(page, /^This account is no longer where it was/)).toBeVisible();
});

test('checks a file of savings before it loads it', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'opening-deposits-as-preparer');
  await enter(page, `${SAVINGS}/import`, 'Load savings');
  await choose(
    page,
    `${SAVINGS_HEADER}\nGF-000005,FIXED,FD 9,5000,,,,,,\nGF-000005,ORDINARY,S 1,x,,,,,,\n`,
  );
  await press(page, 'Check file');
  const problems = main(page).getByRole('table', { name: 'Rows to correct' }).getByRole('row');
  await expect(problems.nth(1)).toContainText('A fixed deposit needs its rate');
  await expect(problems).toHaveCount(3);

  await choose(
    page,
    `${SAVINGS_HEADER}\nGF-000005,FIXED,FD 9,5000,,40,9.5,01-05-2026,01-11-2026,ROLL_ALL\nGF-000005,ORDINARY,S 1,250.50,14-02-2026,,,,,\n`,
  );
  await press(page, 'Check file');
  await expect(
    mainText(page, /^Head Office: KES\s5,250\.50 for 2 accounts, and KES\s40\.00 of interest owed/),
  ).toBeVisible();
  await press(page, 'Load savings');
  await expect(table(page, 'Savings').getByRole('row')).toHaveCount(6);
});

test('lets someone who reads neither members nor products add an account by number and code', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-deposits-as-plain-preparer');
  await enter(page, SAVINGS);
  await expect(mainText(page, /^Members' names need access/)).toBeVisible();
  await main(page).getByRole('link', { name: 'Add account' }).click();
  await field(page, 'Member number').fill('GF-000005');
  await field(page, 'Product').fill('ORDINARY');
  await field(page, 'Old account number').fill('S 1');
  await field(page, 'Balance (KES)').fill('10');
  await press(page, 'Continue');
  await expect(mainText(page, 'Only for a fixed deposit.').first()).toBeVisible();
  await press(page, 'Save');
  await expect(table(page, 'Savings').getByText('S 1', { exact: true })).toBeVisible();
});

for (const a11yCase of A11Y_CASES) {
  test(`has no serious accessibility problem (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    page,
    context,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'opening-deposits-as-preparer');
    const scan = async () => {
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    };
    await enter(page, DEPOSITS);
    await expect(table(page, 'Member deposits').getByRole('row')).toHaveCount(3);
    await scan();
    await page.goto(SAVINGS);
    await expect(table(page, 'Savings').getByRole('row')).toHaveCount(4);
    await scan();
    // Leaving the chosen file for the next page asks first.
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(`${DEPOSITS}/import`);
    await choose(page, 'member_number,product_code,amount,monthly_amount\nGF-9,DEPOSITS,1,\n');
    await press(page, 'Check file');
    await expect(main(page).getByRole('table', { name: 'Rows to correct' })).toBeVisible();
    await scan();
    await page.goto(`${SAVINGS}/new`);
    await field(page, 'Member number').fill('GF-000005');
    await pick(page, /Product/, /FIXED/);
    await field(page, 'Old account number').fill('FD 9');
    await field(page, 'Balance (KES)').fill('5000');
    await scan();
    await press(page, 'Continue');
    await press(page, 'Save');
    await expect(mainText(page, /^Check the highlighted fields/)).toBeVisible();
    await scan();
  });
}
