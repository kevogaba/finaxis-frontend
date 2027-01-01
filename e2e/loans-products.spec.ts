import { expect, test, type Page } from '@playwright/test';
import { LOAN_IDS } from './fake-api/scenarios.mts';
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

const PATH = '/loans/products';
const NORMAL = `${PATH}/${LOAN_IDS.normal}`;
const PENDING = `${NORMAL}/rules/${LOAN_IDS.normalPending}`;
const main = (page: Page) => page.getByRole('main');
const openDialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const next = (page: Page) => main(page).getByRole('button', { name: 'Continue' }).click();
const fill = (page: Page, field: string | RegExp, value: string) =>
  main(page).getByRole('textbox', { name: field }).fill(value);

async function choose(page: Page, field: RegExp, option: string) {
  await main(page).getByRole('combobox', { name: field }).click();
  await page.getByRole('option', { name: option }).click();
}

test.describe('loan products', () => {
  test('lists what the institution lends, and opens a product', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loans-pending');
    await enterAdmin(page, '/loans', { heading: 'Products' });
    const rows = main(page).getByRole('row');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(1)).toContainText('Stops at security');
    await expect(rows.nth(2)).toContainText('36, every month');
    await expect(rows.nth(2)).toContainText('New rules waiting');
    await expect(rows.nth(3)).toContainText('Rules needed');
    await expect(mainText(page, /can't be confirmed in Finaxis yet/)).toBeVisible();

    await main(page).getByRole('link', { name: 'Normal loan' }).click();
    await expect(heading(page, 'Normal loan')).toBeVisible();
    await expect(mainText(page, 'Standard loans (STANDARD)')).toBeVisible();
    await expect(mainText(page, 'Member loans (LOANS)')).toBeVisible();
    // Rules already wait, so no others can be proposed until those are decided.
    await expect(main(page).getByRole('link', { name: 'Propose new rules' })).toHaveCount(0);
    await main(page).getByRole('tab', { name: 'Versions' }).click();
    await expect(main(page).getByRole('table', { name: 'Versions' }).getByRole('row')).toHaveCount(
      4,
    );
  });

  test('creates a product and sets its first rules', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loans-empty');
    await enterAdmin(page, PATH, { heading: 'Products' });
    await expect(mainText(page, 'No loan products')).toBeVisible();
    await main(page).getByRole('link', { name: 'New product' }).first().click();
    await fill(page, 'Name', 'Development loan');
    await fill(page, 'Code', 'development');
    await main(page).getByRole('button', { name: 'Create product' }).click();
    await expect(heading(page, 'Development loan')).toBeVisible();
    await expect(mainText(page, 'No rules in force')).toBeVisible();

    await main(page).getByRole('link', { name: 'Set rules' }).click();
    await main(page)
      .getByLabel(/Start date/)
      .fill('2027-01-01');
    await fill(page, /Smallest loan/, '10000');
    await fill(page, /Largest loan/, '1000000');
    await fill(page, /Interest a year/, '12');
    await choose(page, /Interest is worked out/, 'On what is still owed, in equal instalments');
    await choose(page, /When a member pays late/, 'Interest is on what is really owed');
    await next(page);

    await fill(page, /Fewest instalments/, '6');
    await fill(page, /Most instalments/, '48');
    await choose(page, /early/, 'Same instalment, ends sooner');
    await next(page);

    await expect(mainText(page, 'Your by-laws: at most 3.')).toBeVisible();
    await fill(page, /times the member deposits/, '3');
    await next(page);

    await fill(page, /Guarantors cover/, '70');
    await expect(mainText(page, /can't be confirmed in Finaxis yet/)).toBeVisible();
    await next(page);

    await main(page).getByRole('button', { name: 'Add charge' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Name' }).fill('Processing fee');
    await dialog.getByRole('textbox', { name: 'Code' }).fill('processing');
    await dialog.getByRole('textbox', { name: /Percentage of the loan/ }).fill('1');
    await dialog.getByRole('button', { name: 'Add charge' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(main(page).getByRole('group', { name: 'Processing fee' })).toContainText(
      '1% of the loan. Kept back from the payout',
    );
    await next(page);

    await choose(page, /Approval rules|Decided by/, 'Standard loans (STANDARD)');
    await choose(page, /mapping set/i, 'Member loans (LOANS)');
    await next(page);

    await expect(mainText(page, 'Loans up to 3 times the deposits')).toBeVisible();
    await main(page).getByRole('button', { name: 'Send for approval' }).click();
    await expect(heading(page, 'Version 1')).toBeVisible();
    await expect(statusChip(page, 'Pending approval')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await expect(main(page).getByRole('button', { name: 'Withdraw' })).toBeVisible();
  });

  test('changes one rule, and says when it is easier than the by-laws', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loans');
    await enterAdmin(page, NORMAL, { heading: 'Normal loan' });
    await main(page).getByRole('link', { name: 'Propose new rules' }).click();
    await main(page)
      .getByLabel(/Start date/)
      .fill('2027-01-01');
    await next(page);
    await next(page);
    await fill(page, /times the member deposits/, '4');
    for (let step = 0; step < 4; step += 1) await next(page);
    await main(page).getByRole('button', { name: 'Send for approval' }).click();
    // The refusal opens the step of the rule it is about.
    await expect(mainText(page, /easier than your by-laws allow/).first()).toBeVisible();
    await fill(page, /times the member deposits/, '2.5');
    for (let step = 0; step < 4; step += 1) await next(page);
    await main(page).getByRole('button', { name: 'Send for approval' }).click();
    await expect(heading(page, 'Version 3')).toBeVisible();
    const changes = main(page).getByRole('table', { name: 'What changes' });
    await expect(changes.getByRole('row')).toHaveCount(2);
    await expect(changes).toContainText('Loans up to 2.5 times the deposits');
  });

  test('asks for what the rules need before the form', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loans-no-receipts');
    await enterAdmin(page, PATH, { heading: 'Products' });
    await expect(main(page).getByRole('link', { name: 'Open the payment settings' })).toBeVisible();
    await page.goto(`${NORMAL}/rules/new`);
    await expect(main(page).getByRole('link', { name: 'Open the payment settings' })).toBeVisible();
    await expect(main(page).getByLabel(/Start date/)).toHaveCount(0);
  });

  for (const [scenario, title] of [
    ['loans-no-mapping-sets', 'No approved mapping set'],
    ['loans-no-policies', 'No approved approval rules'],
  ] as const) {
    test(`says "${title}" before the form`, async ({ context, page }, testInfo) => {
      await authenticate(context, testInfo, scenario);
      await enterAdmin(page, `${NORMAL}/rules/new`, { heading: 'Propose new rules' });
      await expect(mainText(page, title)).toBeVisible();
    });
  }

  test('approves what somebody else proposed, after what it changes', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loans-pending');
    await enterAdmin(page, PENDING, { heading: 'Version 3' });
    const changes = main(page).getByRole('table', { name: 'What changes' });
    await expect(changes.getByRole('row')).toHaveCount(5);
    await expect(changes).toContainText('3 to 48');
    await expect(mainText(page, /keep today's rules/)).toBeVisible();

    await main(page).getByRole('button', { name: 'Approve' }).click();
    await openDialog(page).getByRole('button', { name: 'Approve' }).click();
    await expect(statusChip(page, 'Approved')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Reject' })).toHaveCount(0);
    await page.goto(NORMAL);
    await expect(mainText(page, /Approved rules start on 1 Oct 2026/)).toBeVisible();
  });

  test('rejects with a reason, which the record keeps', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loans-pending');
    await enterAdmin(page, PENDING, { heading: 'Version 3' });
    await main(page).getByRole('button', { name: 'Reject' }).click();
    await openDialog(page)
      .getByLabel(/Reason for rejecting/)
      .fill('The board has not agreed to this rate.');
    await openDialog(page).getByRole('button', { name: 'Reject' }).click();
    await expect(statusChip(page, 'Rejected')).toBeVisible();
    await expect(mainText(page, 'The board has not agreed to this rate.')).toBeVisible();
  });

  test('withdraws one’s own proposal', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loans-own-pending');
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
    await authenticate(context, testInfo, 'loans-self-approval');
    await enterAdmin(page, PENDING, { heading: 'Version 3' });
    await expect(mainText(page, /records it as a high-severity event/)).toBeVisible();
    await main(page).getByRole('button', { name: 'Approve' }).click();
    await openDialog(page).getByRole('button', { name: 'Approve' }).click();
    await expect(statusChip(page, 'Approved')).toBeVisible();
  });

  test('shows a reader the rules and no action', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loans-reader');
    await enterAdmin(page, PENDING, { heading: 'Version 3' });
    await expect(main(page).getByRole('button', { name: /Approve|Reject|Withdraw/ })).toHaveCount(
      0,
    );
    await page.goto(`${NORMAL}/rules/new`);
    await expect(mainText(page, "Your role doesn't let you propose rules")).toBeVisible();
  });

  test('says there is no access without the permission', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'bylaws');
    await enterAdmin(page, PATH, { heading: 'Loans' });
    await expect(mainText(page, 'No loans access')).toBeVisible();
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`the loan product pages have no serious accessibility violation (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'loans-pending');
    await enterAdmin(page, PATH, { heading: 'Products' });
    for (const [path, title] of [
      [PATH, 'Products'],
      [`${PATH}/new`, 'New loan product'],
      [NORMAL, 'Normal loan'],
      [`${PATH}/${LOAN_IDS.school}/rules/new`, 'Set rules'],
      [PENDING, 'Version 3'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    }
  });
}
