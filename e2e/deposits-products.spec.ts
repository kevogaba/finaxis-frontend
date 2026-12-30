import { expect, test, type Page } from '@playwright/test';
import { DEPOSIT_IDS } from './fake-api/scenarios.mts';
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

const PATH = '/deposits/products';
const ORDINARY = `${PATH}/savings/${DEPOSIT_IDS.ordinary}`;
const PENDING = `${ORDINARY}/rules/${DEPOSIT_IDS.ordinaryPending}`;
const DEPOSITS = `${PATH}/member-deposits/${DEPOSIT_IDS.deposits}`;
const main = (page: Page) => page.getByRole('main');
const openDialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const next = (page: Page) => main(page).getByRole('button', { name: 'Continue' }).click();

async function choose(page: Page, field: RegExp, option: string) {
  await main(page).getByRole('combobox', { name: field }).click();
  await page.getByRole('option', { name: option }).click();
}

test.describe('deposit and savings products', () => {
  test('lists each family on its own tab, and opens a product', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposits-pending');
    await enterAdmin(page, PATH, { heading: 'Products' });
    const rows = main(page).getByRole('row');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(1)).toContainText('7% to 8.5%, by amount');
    await expect(rows.nth(2)).toContainText('Rules needed');
    await expect(rows.nth(3)).toContainText('New rules waiting');

    await main(page).getByRole('tab', { name: 'Member deposits' }).click();
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText('Declared each year');
    await main(page).getByRole('link', { name: 'Monthly deposits' }).click();
    await expect(heading(page, 'Monthly deposits')).toBeVisible();
    await expect(mainText(page, /can't be taken out/)).toBeVisible();

    await page.goto(ORDINARY);
    await expect(main(page).getByRole('table', { name: 'Rates' }).getByRole('row')).toHaveCount(3);
    await expect(mainText(page, 'Deposits and savings (DEPOSITS)')).toBeVisible();
    // Rules already wait, so no others can be proposed until those are decided.
    await expect(main(page).getByRole('link', { name: 'Propose new rules' })).toHaveCount(0);
    await expect(mainText(page, /Version 3 is waiting for approval/)).toBeVisible();
    await main(page).getByRole('tab', { name: 'Versions' }).click();
    await expect(main(page).getByRole('table', { name: 'Versions' }).getByRole('row')).toHaveCount(
      4,
    );
  });

  test('creates a savings product and sets its first rules', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposits-empty');
    await enterAdmin(page, '/deposits', { heading: 'Products' });
    await expect(mainText(page, 'No savings products')).toBeVisible();

    await main(page).getByRole('link', { name: 'New savings product' }).click();
    await main(page).getByRole('textbox', { name: 'Name' }).fill('Holiday savings');
    await main(page).getByRole('textbox', { name: 'Code' }).fill('holiday');
    await choose(page, /Kind of savings/, 'Holiday: taken out in some months only');
    await main(page).getByRole('button', { name: 'Create product' }).click();
    await expect(heading(page, 'Holiday savings')).toBeVisible();
    await expect(mainText(page, 'No rules in force')).toBeVisible();

    await main(page).getByRole('link', { name: 'Set rules' }).click();
    await main(page)
      .getByLabel(/Start date/)
      .fill('2027-01-01');
    await choose(page, /Account mapping set/, 'Deposits and savings (DEPOSITS)');
    await next(page);
    await choose(page, /Interest is paid/, 'Every year');
    await main(page)
      .getByLabel(/Rate a year/)
      .fill('3');
    await main(page)
      .getByRole('button', { name: /Add a higher rate/ })
      .click();
    await main(page)
      .getByLabel(/Step 2 starts at/)
      .fill('50000');
    await main(page)
      .getByLabel(/Step 2 rate a year/)
      .fill('4.5');
    await choose(page, /A higher rate applies to/, 'Only the part above that step');
    await next(page);
    await choose(page, /First month it can be taken out/, 'November');
    await next(page);
    await expect(mainText(page, 'Choose the last month too.')).toBeVisible();
    await choose(page, /Last month/, 'December');
    await main(page)
      .getByLabel(/Months without use/)
      .fill('12');
    await next(page);
    await expect(mainText(page, 'November to December')).toBeVisible();
    await main(page).getByRole('button', { name: 'Send for approval' }).click();

    await expect(heading(page, 'Version 1')).toBeVisible();
    await expect(statusChip(page, 'Pending approval')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await expect(main(page).getByRole('button', { name: 'Withdraw' })).toBeVisible();
  });

  test('changes one rule of member deposits', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposits');
    await enterAdmin(page, DEPOSITS, { heading: 'Monthly deposits' });
    await main(page).getByRole('link', { name: 'Propose new rules' }).click();
    await expect(main(page).getByLabel(/Lowest balance that earns/)).toHaveValue('1000');
    await main(page)
      .getByLabel(/Start date/)
      .fill('2027-01-01');
    await main(page)
      .getByLabel(/Lowest balance that earns/)
      .fill('5000');
    await main(page).getByRole('button', { name: 'Send for approval' }).click();
    await expect(heading(page, 'Version 2')).toBeVisible();
    const changes = main(page).getByRole('table', { name: 'What changes' });
    await expect(changes.getByRole('row')).toHaveCount(2);
    await expect(changes).toContainText('KES 5,000.00');
  });

  test('says who can help when the regulatory pack is silent', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposits-pack-unset');
    await enterAdmin(page, `${DEPOSITS}/rules/new`, { heading: 'Propose new rules' });
    await main(page)
      .getByLabel(/Start date/)
      .fill('2027-01-01');
    await main(page).getByRole('button', { name: 'Send for approval' }).click();
    await expect(mainText(page, /Ask your platform administrator/)).toBeVisible();
  });

  test('asks for receipts before the form', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposits-no-receipts');
    await enterAdmin(page, PATH, { heading: 'Products' });
    await expect(main(page).getByRole('link', { name: 'Open the payment settings' })).toBeVisible();
    await page.goto(`${ORDINARY}/rules/new`);
    await expect(main(page).getByRole('link', { name: 'Open the payment settings' })).toBeVisible();
    await expect(main(page).getByLabel(/Start date/)).toHaveCount(0);
  });

  test('asks for a mapping set before the form', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposits-no-mapping-sets');
    await enterAdmin(page, `${ORDINARY}/rules/new`, { heading: 'Propose new rules' });
    await expect(mainText(page, 'No approved mapping set')).toBeVisible();
  });

  test('approves what somebody else proposed, after what it changes', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposits-pending');
    await enterAdmin(page, PENDING, { heading: 'Version 3' });
    const changes = main(page).getByRole('table', { name: 'What changes' });
    await expect(changes.getByRole('row')).toHaveCount(3);
    await expect(changes).toContainText('Charge for each withdrawal');

    await main(page).getByRole('button', { name: 'Approve' }).click();
    await openDialog(page).getByRole('button', { name: 'Approve' }).click();
    await expect(statusChip(page, 'Approved')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Reject' })).toHaveCount(0);
    await page.goto(ORDINARY);
    await expect(mainText(page, /Approved rules start on 1 Oct 2026/)).toBeVisible();
  });

  test('says that running fixed deposits keep their rate', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposits-pending');
    const fixed = `${PATH}/savings/${DEPOSIT_IDS.fixed}/rules/${DEPOSIT_IDS.fixedPending}`;
    await enterAdmin(page, fixed, { heading: 'Version 2' });
    await expect(mainText(page, /keep the rate they started with/)).toBeVisible();
  });

  test('rejects with a reason, which the record keeps', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposits-pending');
    await enterAdmin(page, PENDING, { heading: 'Version 3' });
    await main(page).getByRole('button', { name: 'Reject' }).click();
    await openDialog(page)
      .getByLabel(/Reason for rejecting/)
      .fill('The board has not agreed to these rates.');
    await openDialog(page).getByRole('button', { name: 'Reject' }).click();
    await expect(statusChip(page, 'Rejected')).toBeVisible();
    await expect(mainText(page, 'The board has not agreed to these rates.')).toBeVisible();
  });

  test('withdraws one’s own proposal', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposits-own-pending');
    await enterAdmin(page, PENDING, { heading: 'Version 3' });
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Withdraw' }).click();
    await openDialog(page).getByRole('button', { name: 'Withdraw' }).click();
    await expect(statusChip(page, 'Withdrawn')).toBeVisible();
  });

  test('lets the proposer approve once the institution switched the second person off', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposits-self-approval');
    await enterAdmin(page, PENDING, { heading: 'Version 3' });
    await expect(mainText(page, /records it as a high-severity event/)).toBeVisible();
    await main(page).getByRole('button', { name: 'Approve' }).click();
    await openDialog(page).getByRole('button', { name: 'Approve' }).click();
    await expect(statusChip(page, 'Approved')).toBeVisible();
  });

  test('shows a reader the rules and no action', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposits-reader');
    await enterAdmin(page, PENDING, { heading: 'Version 3' });
    await expect(main(page).getByRole('button', { name: /Approve|Reject|Withdraw/ })).toHaveCount(
      0,
    );
    await page.goto(`${ORDINARY}/rules/new`);
    await expect(mainText(page, "Your role doesn't let you propose rules")).toBeVisible();
  });

  test('opens on the one family the reader may see', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposits-bosa-reader');
    await enterAdmin(page, PATH, { heading: 'Products' });
    await expect(page).toHaveURL(`${PATH}/member-deposits`);
    await expect(main(page).getByRole('tab')).toHaveCount(1);
    await expect(main(page).getByRole('table')).toBeVisible();
  });

  test('says there is no access without the permission', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'bylaws');
    await enterAdmin(page, PATH, { heading: 'Deposits and savings' });
    await expect(mainText(page, 'No deposits access')).toBeVisible();
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`the deposit product pages have no serious accessibility violation (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'deposits-pending');
    await enterAdmin(page, PATH, { heading: 'Products' });
    for (const [path, title] of [
      [PATH, 'Products'],
      [`${PATH}/savings/new`, 'New savings product'],
      [ORDINARY, 'Everyday savings'],
      [`${PATH}/savings/${DEPOSIT_IDS.holiday}/rules/new`, 'Set rules'],
      [`${DEPOSITS}/rules/new`, 'Propose new rules'],
      [PENDING, 'Version 3'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    }
  });
}
