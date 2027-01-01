import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS, SHARE_ACCOUNT_IDS, SHARE_REQUEST_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const LIST = '/shares/requests';
const transfer = (id: string) => `${LIST}/transfers/${id}`;
const REVERSAL = `${LIST}/reversals/${SHARE_REQUEST_IDS.reversal}`;
const OFFSET = `${LIST}/offsets/${SHARE_REQUEST_IDS.offset}`;
const TRANSFER = `/shares/accounts/${SHARE_ACCOUNT_IDS.recorded}/transfer`;
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const table = (page: Page, name: string) => main(page).getByRole('table', { name, exact: true });

test.describe('requests about shares', () => {
  test('lists each kind, those to decide first', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'share-requests');
    await enterAdmin(page, LIST, { heading: 'Requests' });
    const transfers = table(page, 'Transfers');
    await expect(transfers.getByRole('row')).toHaveCount(5);
    await expect(transfers.getByRole('row').nth(1)).toContainText(/Achieng Sample/);
    await expect(transfers.getByRole('row').nth(1)).toContainText(/KES\s4,000\.00/);

    await main(page).getByRole('combobox', { name: 'Status' }).click();
    await page.getByRole('option', { name: 'Rejected' }).click();
    await expect(page).toHaveURL(/status=REJECTED/);
    await expect(transfers.getByRole('row')).toHaveCount(2);

    await main(page).getByRole('tab', { name: 'Reversals' }).click();
    await expect(table(page, 'Reversals')).toContainText('Posted to the wrong member');
    await main(page).getByRole('tab', { name: 'Loan offsets' }).click();
    await expect(table(page, 'Loan offsets')).toContainText(/Loan 64/);
  });

  test('approves a transfer with the committee’s minute', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'share-requests');
    await enterAdmin(page, transfer(SHARE_REQUEST_IDS.transfer), {
      heading: /^Transfer of KES\s4,000\.00$/,
    });
    const holdings = table(page, 'Holdings');
    await expect(holdings.getByRole('row').nth(1)).toContainText(
      /KES\s24,000\.00.*KES\s20,000\.00/,
    );
    await expect(holdings.getByRole('row').nth(2)).toContainText(
      /KES\s20,000\.00.*KES\s24,000\.00/,
    );

    await button(page, 'Approve').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Minute reference' }).fill('MC/2026/09-4');
    await dialog.getByLabel('Day the committee met').fill('2026-12-01');
    await dialog.getByRole('button', { name: 'Approve transfer' }).click();
    await expect(dialog).toContainText('Enter a day that is not after the business date.');
    await dialog.getByLabel('Day the committee met').fill('2026-09-04');
    await dialog.getByRole('button', { name: 'Approve transfer' }).click();
    await expect(page.getByText('Transfer approved')).toBeVisible();
    await expect(mainText(page, 'MC/2026/09-4')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);

    await page.goto(`/shares/accounts/${SHARE_ACCOUNT_IDS.recorded}`);
    await expect(table(page, 'Movements').getByRole('row').nth(1)).toContainText(
      'Transferred to another member',
    );
  });

  test('says why a transfer can’t be approved yet', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'share-requests');
    await enterAdmin(page, transfer(SHARE_REQUEST_IDS.toWestlands), { heading: /^Transfer of/ });
    await expect(mainText(page, /permission to post between branches/)).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await page.goto(transfer(SHARE_REQUEST_IDS.toApplicant));
    await expect(mainText(page, /has to be admitted as a member/)).toBeVisible();
    await page.goto(transfer(SHARE_REQUEST_IDS.ownTransfer));
    await expect(mainText(page, /someone else must approve it/)).toBeVisible();
    await button(page, 'Withdraw').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Withdraw' }).click();
    await expect(page.getByText('Request withdrawn')).toBeVisible();
    await expect(mainText(page, 'Withdrawn by')).toBeVisible();
  });

  test('never takes an account out of sight for none', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'share-requests-branch-scoped');
    await enterAdmin(page, transfer(SHARE_REQUEST_IDS.transfer), { heading: /^Transfer of/ });
    const rows = table(page, 'Holdings').getByRole('row');
    await expect(rows.nth(1)).toContainText(/KES\s24,000\.00.*KES\s20,000\.00/);
    await expect(rows.nth(2)).toContainText(/Not known.*Not known.*Not known/);
    await expect(mainText(page, /at a branch you can’t view/)).toBeVisible();
  });

  test('lets who asked approve where the second person is switched off', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'share-requests-self-approval');
    await enterAdmin(page, transfer(SHARE_REQUEST_IDS.ownTransfer), { heading: /^Transfer of/ });
    await expect(mainText(page, /high-severity event/)).toBeVisible();
    await expect(button(page, 'Approve')).toBeVisible();
  });

  test('approves a reversal, and rejects a loan offset', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'share-requests');
    await enterAdmin(page, REVERSAL, { heading: /^Reversal of KES\s500\.00$/ });
    await expect(mainText(page, 'RCT-05')).toBeVisible();
    await button(page, 'Approve').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Approve reversal' }).click();
    await expect(page.getByText('Payment reversed')).toBeVisible();

    await page.goto(OFFSET);
    await expect(mainText(page, /It pays a loan that you can’t open/)).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await button(page, 'Reject').click();
    const dialog = page.getByRole('alertdialog');
    await dialog
      .getByRole('textbox', { name: 'Reason for rejecting' })
      .fill('The arrears are paid');
    await dialog.getByRole('button', { name: 'Reject' }).click();
    await expect(page.getByText('Request rejected')).toBeVisible();
    await expect(mainText(page, 'The arrears are paid')).toBeVisible();
  });

  test('asks for a transfer to a member found by name', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'share-requests');
    await enterAdmin(page, `/shares/accounts/${SHARE_ACCOUNT_IDS.recorded}`, {
      heading: 'GF-000001-ORDINARY',
    });
    await main(page).getByRole('link', { name: 'Transfer shares' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Transfer shares' })).toBeVisible();
    await main(page).getByRole('textbox', { name: 'Name' }).fill('Daudi');
    await main(page).getByRole('button', { name: 'Search' }).click();
    await main(page).getByRole('link', { name: /Daudi/ }).click();
    // The address holds the member's id alone.
    await expect(page).toHaveURL(new RegExp(`\\?to=${MEMBER_IDS.daudi}$`));

    const amount = main(page).getByRole('textbox', { name: /^Amount/ });
    await amount.fill('90000');
    await main(page).getByRole('textbox', { name: 'Reason' }).fill('The member asked in writing');
    await button(page, 'Ask for this transfer').click();
    await expect(mainText(page, 'Enter no more than the account holds.')).toBeVisible();
    await amount.fill('1500');
    await expect(main(page).getByRole('region', { name: 'After this transfer' })).toContainText(
      /KES\s22,500\.00/,
    );
    await button(page, 'Ask for this transfer').click();
    await expect(
      page.getByRole('heading', { level: 1, name: /^Transfer of KES\s1,500\.00$/ }),
    ).toBeVisible();
    await expect(button(page, 'Withdraw')).toBeVisible();
  });

  test('refuses a receiver who can’t hold shares', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'share-requests');
    await enterAdmin(page, TRANSFER, { heading: 'Transfer shares' });
    await page.goto(`${TRANSFER}?to=${MEMBER_IDS.recorded}`);
    await expect(mainText(page, 'This account already belongs to that member.')).toBeVisible();
    await page.goto(`${TRANSFER}?to=${MEMBER_IDS.exited}`);
    await expect(mainText(page, /Only an active member, or an applicant/)).toBeVisible();
  });

  test('offers nothing to a reader', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'share-requests-reader');
    await enterAdmin(page, transfer(SHARE_REQUEST_IDS.transfer), { heading: /^Transfer of/ });
    await expect(button(page, 'Approve')).toHaveCount(0);
    await expect(button(page, 'Reject')).toHaveCount(0);
    await page.goto(TRANSFER);
    await expect(mainText(page, /can't ask for a transfer/)).toBeVisible();
  });
});

test.describe('requests about shares: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'share-requests');
      await applyA11yCase(page, a11yCase);
      await enterAdmin(page, LIST, { heading: 'Requests' });
      await expect(table(page, 'Transfers')).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(transfer(SHARE_REQUEST_IDS.transfer));
      await button(page, 'Approve').click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(`${TRANSFER}?to=${MEMBER_IDS.daudi}`);
      await expect(button(page, 'Ask for this transfer')).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
