import { expect, test, type Page } from '@playwright/test';
import { SHARE_IDS } from './fake-api/scenarios.mts';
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

const PATH = '/shares/products';
const ORDINARY = `${PATH}/${SHARE_IDS.ordinary}`;
const PENDING = `${ORDINARY}/terms/${SHARE_IDS.ordinaryPending}`;
const main = (page: Page) => page.getByRole('main');
const openDialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

async function choose(page: Page, field: RegExp, option: string) {
  await main(page).getByRole('combobox', { name: field }).click();
  await page.getByRole('option', { name: option }).click();
}

test.describe('share products', () => {
  test('lists the products with their newest terms, and opens one', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'shares-pending');
    await enterAdmin(page, PATH, { heading: 'Share products' });

    const rows = main(page).getByRole('row');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(1)).toContainText('KES 25,000.00');
    await expect(rows.nth(1)).toContainText('Pending approval');
    await expect(rows.nth(2)).toContainText('Voluntary');
    await expect(rows.nth(3)).toContainText('None yet');

    await main(page).getByRole('link', { name: 'Ordinary shares' }).click();
    await expect(heading(page, 'Ordinary shares')).toBeVisible();
    await expect(mainText(page, /Shares are never paid back/)).toBeVisible();
    await expect(mainText(page, 'Member shares (SHARES)')).toBeVisible();
    // Terms already wait, so they can't change again until those are decided.
    await expect(main(page).getByRole('link', { name: 'Change terms' })).toHaveCount(0);
    await expect(mainText(page, /Version 3 is waiting for approval/)).toBeVisible();
    await expect(main(page).getByRole('table', { name: 'Terms' }).getByRole('row')).toHaveCount(4);
  });

  test('creates a product and sets its first terms', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'shares-empty');
    await enterAdmin(page, '/shares', { heading: 'Share products' });
    await expect(mainText(page, 'No share products')).toBeVisible();

    await main(page).getByRole('link', { name: 'New product' }).click();
    await main(page).getByRole('textbox', { name: 'Name' }).fill('Ordinary shares');
    await main(page).getByRole('textbox', { name: 'Code' }).fill('ordinary');
    await choose(page, /Type/, 'Compulsory: every member must hold some');
    await main(page).getByRole('button', { name: 'Create product' }).click();
    await expect(heading(page, 'Ordinary shares')).toBeVisible();
    await expect(mainText(page, 'No approved terms')).toBeVisible();

    await main(page).getByRole('link', { name: 'Set terms' }).click();
    await main(page)
      .getByLabel(/Start date/)
      .fill('2027-01-01');
    await main(page)
      .getByLabel(/Price of one share/)
      .fill('100');
    await main(page)
      .getByLabel(/Least a member holds/)
      .fill('15000');
    await choose(page, /transfer these shares/, 'Yes');
    await choose(page, /pay an unpaid loan/, 'No');
    await choose(page, /Account mapping set/, 'Member shares (SHARES)');
    const send = main(page).getByRole('button', { name: 'Send for approval' });
    await send.click();
    // The by-laws ask for KES 20,000.
    await expect(
      mainText(page, 'Enter at least the minimum share capital in your by-laws.'),
    ).toBeVisible();

    await main(page)
      .getByLabel(/Least a member holds/)
      .fill('20000');
    await send.click();
    await expect(heading(page, 'Version 1')).toBeVisible();
    await expect(statusChip(page, 'Pending approval')).toBeVisible();
    await expect(mainText(page, /someone else must approve them/)).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await expect(main(page).getByRole('button', { name: 'Withdraw' })).toBeVisible();
  });

  test('changes one term from the approved ones, with the regulator’s reference', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'shares');
    await enterAdmin(page, ORDINARY, { heading: 'Ordinary shares' });
    await main(page).getByRole('link', { name: 'Change terms' }).click();
    await expect(main(page).getByLabel(/Price of one share/)).toHaveValue('100');
    await expect(main(page).getByLabel(/Regulator's approval reference/)).toHaveValue('');

    await main(page)
      .getByLabel(/Start date/)
      .fill('2027-01-01');
    await main(page)
      .getByLabel(/Price of one share/)
      .fill('120');
    const send = main(page).getByRole('button', { name: 'Send for approval' });
    await send.click();
    await expect(mainText(page, "Enter the reference of the regulator's approval.")).toBeVisible();
    await main(page)
      .getByLabel(/Regulator's approval reference/)
      .fill('REG/2026/050');
    await send.click();
    await expect(heading(page, 'Version 3')).toBeVisible();
    const changes = main(page).getByRole('table', { name: 'What changes' });
    await expect(changes.getByRole('row')).toHaveCount(2);
    await expect(changes).toContainText('KES 120.00');
  });

  test('says who can help when the regulatory pack does not cover a term', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'shares-pack-unset');
    await enterAdmin(page, `${ORDINARY}/terms/new`, { heading: 'Change terms' });
    await main(page)
      .getByLabel(/Start date/)
      .fill('2027-01-01');
    await main(page)
      .getByLabel(/Price of one share/)
      .fill('120');
    await main(page).getByRole('button', { name: 'Send for approval' }).click();
    await expect(mainText(page, /Ask your platform administrator/)).toBeVisible();
  });

  test('asks for a mapping set before the form', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'shares-no-mapping-sets');
    await enterAdmin(page, `${ORDINARY}/terms/new`, { heading: 'Change terms' });
    await expect(mainText(page, 'No approved mapping set')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Send for approval' })).toHaveCount(0);
  });

  test('approves what somebody else proposed, after what it changes', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'shares-pending');
    await enterAdmin(page, PENDING, { heading: 'Version 3' });
    const changes = main(page).getByRole('table', { name: 'What changes' });
    await expect(changes.getByRole('row')).toHaveCount(3);
    await expect(changes).toContainText('Can be transferred');

    await main(page).getByRole('button', { name: 'Approve' }).click();
    await openDialog(page).getByRole('button', { name: 'Approve' }).click();
    await expect(statusChip(page, 'Approved')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Reject' })).toHaveCount(0);
  });

  test('rejects with a reason, which the record keeps', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'shares-pending');
    await enterAdmin(page, PENDING, { heading: 'Version 3' });
    await main(page).getByRole('button', { name: 'Reject' }).click();
    await openDialog(page)
      .getByLabel(/Reason for rejecting/)
      .fill('The general meeting has not agreed to this.');
    await openDialog(page).getByRole('button', { name: 'Reject' }).click();
    await expect(statusChip(page, 'Rejected')).toBeVisible();
    await expect(mainText(page, 'The general meeting has not agreed to this.')).toBeVisible();
  });

  test('withdraws one’s own proposal', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'shares-own-pending');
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
    await authenticate(context, testInfo, 'shares-self-approval');
    await enterAdmin(page, PENDING, { heading: 'Version 3' });
    await expect(mainText(page, /records it as a high-severity event/)).toBeVisible();
    await main(page).getByRole('button', { name: 'Approve' }).click();
    await openDialog(page).getByRole('button', { name: 'Approve' }).click();
    await expect(statusChip(page, 'Approved')).toBeVisible();
  });

  test('shows a reader the terms and no action', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'shares-reader');
    await enterAdmin(page, PENDING, { heading: 'Version 3' });
    await expect(main(page).getByRole('button', { name: /Approve|Reject|Withdraw/ })).toHaveCount(
      0,
    );
    await page.goto(`${ORDINARY}/terms/new`);
    await expect(mainText(page, "Your role doesn't let you propose share terms.")).toBeVisible();
  });

  test('says there is no access without the permission', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'bylaws');
    await enterAdmin(page, PATH, { heading: 'Shares' });
    await expect(mainText(page, 'No shares access')).toBeVisible();
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`the share product pages have no serious accessibility violation (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'shares-pending');
    await enterAdmin(page, PATH, { heading: 'Share products' });
    for (const [path, title] of [
      [PATH, 'Share products'],
      [`${PATH}/new`, 'New share product'],
      [ORDINARY, 'Ordinary shares'],
      [`${PATH}/${SHARE_IDS.savers}/terms/new`, 'Change terms'],
      [PENDING, 'Version 3'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    }
  });
}
