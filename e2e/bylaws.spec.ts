import { expect, test, type Page } from '@playwright/test';
import { BYLAW_IDS } from './fake-api/scenarios.mts';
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

const PATH = '/admin/bylaws';
const main = (page: Page) => page.getByRole('main');
/** From the membership step to the review: the steps between them are already answered. */
async function toReview(page: Page) {
  await main(page).getByRole('button', { name: 'Continue' }).click();
  await expect(main(page).getByRole('heading', { name: 'Shares and dividends' })).toBeVisible();
  await main(page).getByRole('button', { name: 'Continue' }).click();
  await expect(main(page).getByRole('heading', { name: 'Payments' })).toBeVisible();
  await main(page).getByRole('button', { name: 'Continue' }).click();
  await expect(main(page).getByRole('heading', { name: 'Deposits and savings' })).toBeVisible();
  await main(page).getByRole('button', { name: 'Continue' }).click();
  await expect(main(page).getByRole('heading', { name: 'Loans' })).toBeVisible();
  await main(page).getByRole('button', { name: 'Continue' }).click();
  await expect(main(page).getByRole('button', { name: 'Propose by-laws' })).toBeVisible();
}
const openDialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

test.describe('by-laws', () => {
  test('lists the versions with their values, reached from the menu', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'bylaws');
    await enterAdmin(page, PATH, { heading: 'By-laws' });

    const rows = main(page).getByRole('row');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(1)).toContainText('Version 3');
    await expect(rows.nth(2)).toContainText('KES 500.00');
    await expect(rows.nth(2)).toContainText('60 days');
    await expect(rows.nth(2)).toContainText('12 months');
    await expect(rows.nth(2)).toContainText('Individual, Group');
    await expect(rows.nth(3)).toContainText('31 Dec 2025');

    await main(page).getByRole('link', { name: 'Version 2' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Version 2' })).toBeVisible();
    await expect(statusChip(page, 'Approved')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await expect(mainText(page, /^KES\s20,000\.00$/)).toBeVisible();
    await expect(mainText(page, 'Average shares over the year')).toBeVisible();
    await expect(mainText(page, 'Not stated (no)')).toBeVisible();
    await expect(mainText(page, 'Fees, Shares, Loans, Savings and deposits')).toBeVisible();
    await expect(mainText(page, 'Not stated (held for the member)')).toBeVisible();
  });

  test('says so when no by-laws are recorded, and offers the first version', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'bylaws-empty');
    await enterAdmin(page, PATH, { heading: 'By-laws' });
    await expect(mainText(page, /No by-laws are recorded yet/)).toBeVisible();

    await main(page).getByRole('link', { name: 'New version' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'New by-laws' })).toBeVisible();
    await expect(main(page).getByLabel(/Entrance fee/)).toHaveValue('');
  });

  test('proposes a version from the approved one, then lands on the pending record', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'bylaws');
    await enterAdmin(page, `${PATH}/new`, { heading: 'New by-laws' });

    await expect(main(page).getByLabel(/Entrance fee/)).toHaveValue('500');
    await main(page)
      .getByLabel(/In force from/)
      .fill('2027-01-01');
    await main(page)
      .getByLabel(/Exit notice/)
      .fill('90');
    await main(page).getByRole('checkbox', { name: 'Joint' }).check();
    await main(page).getByRole('button', { name: 'Continue' }).click();

    // What the approved version states about shares is carried, and can be changed or taken back.
    await expect(main(page).getByLabel(/Minimum share capital/)).toHaveValue('20000');
    await main(page)
      .getByLabel(/Time to pay it in full/)
      .fill('');
    await main(page)
      .getByRole('combobox', { name: /Dividend pays unpaid shares first/ })
      .click();
    await page.getByRole('option', { name: 'Yes' }).click();
    await main(page).getByRole('button', { name: 'Continue' }).click();

    // So is what it states about payments.
    await expect(main(page).getByRole('combobox', { name: 'A payment pays second' })).toHaveText(
      'Shares',
    );
    await main(page)
      .getByRole('combobox', { name: /Money left over/ })
      .click();
    await page.getByRole('option', { name: "The member's savings" }).click();
    await main(page)
      .getByLabel(/Fee for a cheque that bounces/)
      .fill('750');
    await main(page).getByRole('button', { name: 'Continue' }).click();

    // And what it states about deposits and savings.
    await expect(main(page).getByLabel(/Least monthly deposit/)).toHaveValue('2000');
    await main(page)
      .getByLabel(/Notice of a withdrawal above/)
      .fill('200000');
    await main(page).getByRole('button', { name: 'Continue' }).click();
    await expect(mainText(page, /Enter how many days of notice/)).toBeVisible();
    await main(page)
      .getByLabel(/Days of notice/)
      .fill('7');
    await main(page).getByRole('button', { name: 'Continue' }).click();

    // And about loans.
    await expect(main(page).getByLabel(/Loans up to how many times the deposits/)).toHaveValue('3');
    await main(page)
      .getByLabel(/Take-home pay that must be left/)
      .fill('33.33');
    await main(page).getByRole('button', { name: 'Continue' }).click();
    await expect(mainText(page, '1 Jan 2027')).toBeVisible();
    await main(page).getByRole('button', { name: 'Propose by-laws' }).click();

    await expect(page).toHaveURL(/\/admin\/bylaws\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Version 4' })).toBeVisible();
    await expect(statusChip(page, 'Pending approval')).toBeVisible();
    await expect(mainText(page, '90 days')).toBeVisible();
    await expect(mainText(page, 'Individual, Joint, Group')).toBeVisible();
    await expect(mainText(page, /^KES\s20,000\.00$/)).toBeVisible();
    await expect(mainText(page, 'Average shares over the year')).toBeVisible();
    await expect(mainText(page, 'Yes', { exact: true })).toBeVisible();
    await expect(mainText(page, '12 months')).toHaveCount(1);
    await expect(mainText(page, 'Fees, Shares, Loans, Savings and deposits')).toBeVisible();
    await expect(mainText(page, "The member's savings")).toBeVisible();
    await expect(mainText(page, /^KES\s750\.00$/)).toBeVisible();
    await expect(mainText(page, /^KES\s2,000\.00$/)).toBeVisible();
    await expect(mainText(page, /^7 days, above KES\s200,000\.00$/)).toBeVisible();
    await expect(mainText(page, '3 times')).toBeVisible();
    await expect(mainText(page, '33.33%')).toBeVisible();
    await expect(
      mainText(page, 'You proposed these by-laws, so someone else must decide them.'),
    ).toBeVisible();
  });

  test('names a start the platform refuses, and keeps what was typed', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'bylaws');
    await enterAdmin(page, `${PATH}/new`, { heading: 'New by-laws' });
    await main(page)
      .getByLabel(/In force from/)
      .fill('2026-01-02');
    await main(page)
      .getByLabel(/Exit notice/)
      .fill('90');
    await toReview(page);
    await main(page).getByRole('button', { name: 'Propose by-laws' }).click();

    await expect(mainText(page, /can't be before the business date/)).toBeVisible();
    await main(page).getByRole('button', { name: 'Edit membership' }).click();
    await expect(main(page).getByLabel(/Exit notice/)).toHaveValue('90');
  });

  test('points to the pending version instead of a form that would be refused', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'bylaws-pending');
    await enterAdmin(page, `${PATH}/new`, { heading: 'New by-laws' });
    await expect(main(page).getByRole('button', { name: 'Propose by-laws' })).toHaveCount(0);
    await main(page).getByRole('link', { name: 'Version 4' }).click();
    await expect(page).toHaveURL(new RegExp(`${PATH}/${BYLAW_IDS.pending}$`));
  });

  test('approves another person’s version, which ends the one before it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'bylaws-pending');
    await enterAdmin(page, `${PATH}/${BYLAW_IDS.pending}`, { heading: 'Version 4' });
    await main(page).getByRole('button', { name: 'Approve', exact: true }).click();
    await openDialog(page).getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(statusChip(page, 'Approved')).toBeVisible();

    await page.goto(`${PATH}/${BYLAW_IDS.approved}`);
    await expect(statusChip(page, 'Superseded')).toBeVisible();
    await expect(mainText(page, '31 Dec 2026', { exact: true })).toBeVisible();
  });

  test('rejects with a reason, which the record keeps', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'bylaws-pending');
    await enterAdmin(page, `${PATH}/${BYLAW_IDS.pending}`, { heading: 'Version 4' });
    await main(page).getByRole('button', { name: 'Reject', exact: true }).click();
    const dialog = openDialog(page);
    await dialog.getByRole('textbox', { name: 'Reason for rejecting' }).fill('Not as adopted.');
    await dialog.getByRole('button', { name: 'Reject', exact: true }).click();
    await expect(statusChip(page, 'Rejected')).toBeVisible();
    await expect(mainText(page, 'Not as adopted.')).toBeVisible();
  });

  test('leaves the proposer the withdrawal only', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'bylaws-own-pending');
    await enterAdmin(page, `${PATH}/${BYLAW_IDS.pending}`, { heading: 'Version 4' });
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Withdraw', exact: true }).click();
    await openDialog(page).getByRole('button', { name: 'Withdraw', exact: true }).click();
    await expect(statusChip(page, 'Withdrawn')).toBeVisible();
  });

  test('says which by-laws go beyond the law, and offers no approval of them', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'bylaws-beyond-law');
    await enterAdmin(page, PATH, { heading: 'By-laws' });
    const rows = main(page).getByRole('row');
    await expect(rows.nth(3)).toContainText('Version 2');
    await expect(rows.nth(3)).toContainText('Beyond the law');
    await expect(rows.nth(2)).not.toContainText('Beyond the law');

    await main(page).getByRole('link', { name: 'Version 2' }).click();
    const notice = main(page).getByRole('note');
    await expect(notice).toContainText('Exit notice: 60 days. The law allows at most 45 days.');
    await expect(notice).toContainText(
      'Dormant after: 12 months. The law allows at least 18 months.',
    );
    await expect(notice).toContainText('The legal limit applies instead');
    await expectNoSeriousOrCriticalViolations(page);

    await page.goto(`${PATH}/${BYLAW_IDS.pending}`);
    await expect(main(page).getByRole('note')).toContainText("It can't be approved.");
    await expect(main(page).getByRole('button', { name: 'Reject', exact: true })).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
  });

  test('explains a proposal the law does not allow, and takes one it does', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'bylaws-law');
    await enterAdmin(page, `${PATH}/new`, { heading: 'New by-laws' });
    await expect(main(page).getByRole('note')).toContainText('The law allows at most 45 days.');
    await main(page)
      .getByLabel(/In force from/)
      .fill('2027-01-01');
    await toReview(page);
    await main(page).getByRole('button', { name: 'Propose by-laws' }).click();
    await expect(mainText(page, /than the law allows on the start date/)).toBeVisible();

    await main(page).getByRole('button', { name: 'Edit membership' }).click();
    await main(page)
      .getByLabel(/Exit notice/)
      .fill('45');
    await toReview(page);
    await main(page).getByRole('button', { name: 'Propose by-laws' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Version 4' })).toBeVisible();
    await expect(main(page).getByRole('note')).toHaveCount(0);
  });

  test.describe('accessibility', () => {
    for (const a11yCase of A11Y_CASES) {
      test(`has no serious violation (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await applyA11yCase(page, a11yCase);
        await authenticate(context, testInfo, 'bylaws');
        await enterAdmin(page, PATH, { heading: 'By-laws' });
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);

        await page.goto(`${PATH}/new`);
        await main(page).getByRole('button', { name: 'Continue' }).click();
        await expect(mainText(page, 'Choose the start date.')).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
        await main(page)
          .getByLabel(/In force from/)
          .fill('2027-01-01');
        await main(page).getByRole('button', { name: 'Continue' }).click();
        await expect(main(page).getByLabel(/Minimum share capital/)).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
        await main(page).getByRole('button', { name: 'Continue' }).click();
        await expect(
          main(page).getByRole('combobox', { name: 'A payment pays second' }),
        ).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
        await main(page).getByRole('button', { name: 'Continue' }).click();
        await expect(
          main(page).getByRole('heading', { name: 'Deposits and savings' }),
        ).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
        await main(page).getByRole('button', { name: 'Continue' }).click();
        await expect(main(page).getByRole('heading', { name: 'Loans' })).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
        await main(page).getByRole('button', { name: 'Continue' }).click();
        await expect(main(page).getByRole('button', { name: 'Propose by-laws' })).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);

        await page.goto(`${PATH}/${BYLAW_IDS.rejected}`);
        await expect(statusChip(page, 'Rejected')).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
      });
    }
  });
});
