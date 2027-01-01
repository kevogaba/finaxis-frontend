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

// The Loans tab of an opening balance batch. The seed's draft opens with 180,000.00 of loans at Head
// Office, where the loans listed add up to 155,000.00; the interest owed on them agrees.

const LOANS = `/accounting/opening-balances/${openingBatchSeedId(1)}/loans`;
const HEADER =
  'member_number,product_code,old_loan_number,paid_out_on,original_principal,principal,accrued_interest,fees,penalties,principal_overdue,interest_overdue,overdue_since,annual_rate,instalments_left,next_due_on,times_restructured,pledged_amount';

const main = (page: Page) => page.getByRole('main');
const enter = (page: Page, path = LOANS, heading: string | RegExp = /^Opening balances as of/) =>
  enterAdmin(page, path, { heading, branch: null });
const table = (page: Page, name: string) => main(page).getByRole('table', { name, exact: true });
const field = (page: Page, name: string) => main(page).getByRole('textbox', { name });
const day = (page: Page, name: RegExp) => main(page).getByLabel(name);
const press = (page: Page, name: string) => main(page).getByRole('button', { name }).click();
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const headOffice = (page: Page, name: string) =>
  table(page, name).getByRole('row', { name: /Head Office/ });

async function pickProduct(page: Page, option: RegExp) {
  await main(page)
    .getByRole('combobox', { name: /Product/ })
    .click();
  await page.getByRole('option', { name: option }).click();
}

async function choose(page: Page, ...rows: string[]) {
  await main(page)
    .getByLabel('CSV file')
    .setInputFiles({
      name: 'loans.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from([HEADER, ...rows].join('\n')),
    });
}

async function fillLoan(page: Page, member: string, principal: string) {
  await field(page, 'Member number').fill(member);
  await field(page, 'Old loan number').fill('LN 9');
  await day(page, /^Paid out on/).fill('2026-02-05');
  await field(page, 'Amount lent (KES)').fill('40000');
  await press(page, 'Continue');
  await field(page, 'Still owed of the loan (KES)').fill(principal);
  await press(page, 'Continue');
  await field(page, 'Yearly interest rate (%)').fill('12');
  await field(page, 'Payments left').fill('6');
  await day(page, /^Next payment due on/).fill('2026-09-05');
}

test('adds the loan that is missing, and then submits the batch', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-loans-as-preparer');
  await enter(page);
  await expect(headOffice(page, 'Loans by branch')).toContainText(/KES\s25,000\.00 missing/);
  await expect(mainText(page, /^Every branch agrees with its interest owed/)).toBeVisible();
  await expect(headOffice(page, 'Charges and penalties by branch')).toContainText(/KES\s500\.00/);

  await main(page).getByRole('link', { name: 'Add loan' }).click();
  await pickProduct(page, /NORMAL/);
  await fillLoan(page, 'GF-999999', '25000');
  await press(page, 'Save');
  await expect(mainText(page, /No admitted member who is staying has this number/)).toBeVisible();
  await field(page, 'Member number').fill('GF-000005');
  await press(page, 'Continue');
  await press(page, 'Continue');
  await press(page, 'Save');

  await expect(table(page, 'Loans').getByRole('row')).toHaveCount(5);
  await expect(mainText(page, /^Every branch agrees with its loans/)).toBeVisible();
  await press(page, 'Submit for approval');
  await dialog(page).getByRole('button', { name: 'Submit for approval' }).click();
  await expect(statusChip(page, 'Pending approval')).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'Add loan' })).toHaveCount(0);
});

test('says at each step what does not fit', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'opening-loans-as-preparer');
  await enter(page, `${LOANS}/new`, 'Add loan');
  await pickProduct(page, /NORMAL/);
  await field(page, 'Member number').fill('GF-000005');
  await field(page, 'Old loan number').fill('LN 9');
  await day(page, /^Paid out on/).fill('2026-08-31');
  await field(page, 'Amount lent (KES)').fill('40000');
  await press(page, 'Continue');
  await expect(mainText(page, 'Choose a day before the opening date.')).toBeVisible();
  await day(page, /^Paid out on/).fill('2026-02-05');
  await press(page, 'Continue');
  await field(page, 'Still owed of the loan (KES)').fill('50000');
  await press(page, 'Continue');
  await expect(mainText(page, "This can't be more than what was lent.")).toBeVisible();
  await field(page, 'Still owed of the loan (KES)').fill('30000');
  await field(page, 'Late part of the loan (KES)').fill('30000');
  await press(page, 'Continue');
  await expect(mainText(page, 'Enter since when it is late.')).toBeVisible();
  await day(page, /^Late since/).fill('2026-07-05');
  await press(page, 'Continue');
  await field(page, 'Yearly interest rate (%)').fill('12');
  await field(page, 'Payments left').fill('3');
  await press(page, 'Save');
  await expect(mainText(page, /^All that is still owed is late/)).toBeVisible();
  await field(page, 'Payments left').fill('0');
  await press(page, 'Save');
  await expect(table(page, 'Loans').getByRole('row', { name: /LN 9/ })).toContainText(
    /KES\s30,000\.00/,
  );
});

test('changes a loan on a page of its own, and removes one', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-loans-as-preparer');
  await enter(page);
  const list = table(page, 'Loans');
  await list.getByRole('link', { name: /^Edit .*LN\/0051/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Edit loan' })).toBeVisible();
  await expect(field(page, 'Amount lent (KES)')).toHaveValue('100000.00');
  await press(page, 'Continue');
  await expect(day(page, /^Late since/)).toHaveValue('2026-07-05');
  await field(page, 'Still owed of the loan (KES)').fill('100000');
  await press(page, 'Continue');
  await press(page, 'Save');
  await expect(mainText(page, /^Every branch agrees with its loans/)).toBeVisible();

  await list.getByRole('button', { name: /^Remove .*EM 7/ }).click();
  await dialog(page).getByRole('button', { name: 'Remove' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(list.getByRole('row')).toHaveCount(3);

  await page.goto(`${LOANS}/edit?loan=GONE`);
  await expect(mainText(page, /^This loan is no longer where it was/)).toBeVisible();
});

test('checks a file of loans before it loads it', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'opening-loans-as-preparer');
  await enter(page, `${LOANS}/import`, 'Load loans');
  const good = 'GF-000005,NORMAL,LN 9,05-02-2026,40000,25000,150,,,,,,12,6,05-09-2026,,';
  await choose(page, good.replace(',6,', ',six,'), good.replace('25000', '45000'));
  await press(page, 'Check file');
  const problems = main(page).getByRole('table', { name: 'Rows to correct' }).getByRole('row');
  await expect(problems).toHaveCount(3);
  await expect(problems.nth(1)).toContainText('as whole numbers');

  await choose(page, good);
  await press(page, 'Check file');
  await expect(mainText(page, /^Head Office: KES\s25,000\.00 for 1 loan/)).toBeVisible();
  await press(page, 'Load loans');
  await expect(table(page, 'Loans').getByRole('row')).toHaveCount(5);
});

test('lets someone who reads neither members nor products add a loan by number and code', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-loans-as-plain-preparer');
  await enter(page);
  await expect(mainText(page, /^Members' names need access/)).toBeVisible();
  await main(page).getByRole('link', { name: 'Add loan' }).click();
  await field(page, 'Product').fill('NORMAL');
  await fillLoan(page, 'GF-000005', '10000');
  await press(page, 'Save');
  await expect(table(page, 'Loans').getByRole('row', { name: / LN 9 NORMAL/ })).toBeVisible();
});

for (const a11yCase of A11Y_CASES) {
  test(`has no serious accessibility problem (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    page,
    context,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'opening-loans-as-preparer');
    const scan = async () => {
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    };
    await enter(page);
    await expect(table(page, 'Loans').getByRole('row')).toHaveCount(4);
    await scan();
    // Leaving the chosen file for the next page asks first.
    page.on('dialog', (asked) => void asked.accept());
    await page.goto(`${LOANS}/import`);
    await choose(page, 'GF-9');
    await press(page, 'Check file');
    await expect(main(page).getByRole('table', { name: 'Rows to correct' })).toBeVisible();
    await scan();
    await page.goto(`${LOANS}/new`);
    await pickProduct(page, /NORMAL/);
    await fillLoan(page, 'GF-000005', '10000');
    await field(page, 'Payments left').fill('0');
    await press(page, 'Save');
    await expect(mainText(page, /^Check the highlighted fields/)).toBeVisible();
    await scan();
  });
}
