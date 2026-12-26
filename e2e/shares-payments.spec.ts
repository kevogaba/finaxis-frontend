import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS, SHARE_ACCOUNT_IDS, SHARE_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  headerMenuItem,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const LIST = '/shares/accounts';
const PAY = `${LIST}/pay`;
const RECORDED = `${LIST}/${SHARE_ACCOUNT_IDS.recorded}`;
const NUMBER = 'GF-000001-ORDINARY';
const TITLE = 'Record a payment for shares';
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const field = (page: Page, name: string | RegExp) => main(page).getByRole('textbox', { name });
const record = (page: Page) =>
  main(page).getByRole('button', { name: 'Record payment', exact: true });

test.describe('payments for shares', () => {
  test('finds the member by number and posts their payment', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'share-payments');
    await enterAdmin(page, LIST, { heading: 'Share accounts' });
    await main(page).getByRole('link', { name: 'Record payment' }).click();
    await expect(heading(page, TITLE)).toBeVisible();

    await field(page, 'Member number').fill('GF-999999');
    await main(page).getByRole('button', { name: 'Continue' }).click();
    await expect(mainText(page, 'No member you can view has this number.')).toBeVisible();
    await field(page, 'Member number').fill('GF-000001');
    await main(page).getByRole('button', { name: 'Continue' }).click();
    await expect(mainText(page, /Achieng Sample/)).toBeVisible();
    // The address holds the member's id alone.
    await expect(page).toHaveURL(new RegExp(`${PAY}\\?member=${MEMBER_IDS.recorded}$`));

    await main(page).getByRole('combobox', { name: 'Share product' }).click();
    await expect(page.getByRole('option')).toHaveCount(2);
    await page.getByRole('option', { name: 'Ordinary shares' }).click();
    await field(page, /^Amount/).fill('1050');
    const after = main(page).getByRole('region', { name: 'After this payment' });
    await expect(after).toContainText(/KES\s25,050\.00/);
    await expect(after).toContainText('250');
    await expect(after).toContainText(/KES\s50\.00/);

    await field(page, 'Receipt number').fill('RCT-000131');
    await record(page).click();
    await expect(mainText(page, 'Enter another receipt number.')).toBeVisible();
    await field(page, 'Receipt number').fill('RCT-000200');
    await record(page).click();
    await expect(heading(page, NUMBER)).toBeVisible();
    await expect(mainText(page, /^KES\s25,050\.00$/)).toBeVisible();
    await expect(
      main(page).getByRole('table', { name: 'Movements' }).getByRole('row').nth(1),
    ).toContainText('RCT-000200');
  });

  test('opens on the account, and asks for its own branch', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'share-payments');
    await enterAdmin(page, RECORDED, { heading: NUMBER });
    await main(page).getByRole('link', { name: 'Record payment' }).click();
    await expect(main(page).getByRole('combobox', { name: 'Share product' })).toHaveValue(
      'Ordinary shares',
    );

    await page.goto(`${LIST}/${SHARE_ACCOUNT_IDS.westlands}`);
    await expect(mainText(page, /Select Westlands.* to record a payment/)).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Record payment' })).toHaveCount(0);
    await page.goto(`${PAY}?member=${MEMBER_IDS.westlands}`);
    await expect(mainText(page, 'Select another branch first')).toBeVisible();
    await page.goto(`${PAY}?member=${MEMBER_IDS.exited}`);
    await expect(mainText(page, 'This member can’t pay for shares')).toBeVisible();
  });

  test('starts from the member, whose first payment opens their account', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'share-payments');
    await enterAdmin(page, `/members/${MEMBER_IDS.daudi}/shares`, { heading: /Daudi/ });
    await main(page).getByRole('link', { name: 'Record payment' }).click();
    await main(page).getByRole('combobox', { name: 'Share product' }).click();
    await page.getByRole('option', { name: 'Savers shares' }).click();
    await field(page, /^Amount/).fill('500');
    await field(page, 'Receipt number').fill('RCT-000201');
    await record(page).click();
    await expect(heading(page, 'GF-000004-SAVERS')).toBeVisible();
  });

  test('never calls an account out of sight a first payment', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'share-payments-branch-scoped');
    await enterAdmin(page, PAY, { heading: TITLE });
    await page.goto(`${PAY}?member=${MEMBER_IDS.daudi}&product=${SHARE_IDS.ordinary}`);
    await field(page, /^Amount/).fill('10.12');
    await expect(mainText(page, /If the member already has one at another branch/)).toBeVisible();
    await expect(page.getByRole('region', { name: 'After this payment' })).toHaveCount(0);
    await field(page, 'Receipt number').fill('RCT-000202');
    await record(page).click();
    await expect(mainText(page, /permission|not permitted|not allowed/i)).toBeVisible();
    await expect(field(page, 'Receipt number')).toHaveValue('RCT-000202');
  });

  test('reverses a payment with a reason', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'share-payments');
    await enterAdmin(page, `${LIST}/${SHARE_ACCOUNT_IDS.daudi}`, {
      heading: 'GF-000004-ORDINARY',
    });
    await main(page).getByRole('button', { name: 'Reverse payment RCT-000012' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText(/goes back to KES\s0\.00/);
    await dialog.getByRole('textbox', { name: 'Reason' }).fill('Paid by another member');
    await dialog.getByRole('button', { name: 'Reverse payment' }).click();
    await expect(page.getByText('Payment reversed')).toBeVisible();
    await expect(
      main(page).getByRole('table', { name: 'Movements' }).getByRole('row').nth(1),
    ).toContainText('Paid by another member');
    await expect(main(page).getByRole('button', { name: /^Reverse payment/ })).toHaveCount(0);
  });

  test('sends a reversal to a second person where one is asked for', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'share-payments-second-person');
    await enterAdmin(page, `${LIST}/${SHARE_ACCOUNT_IDS.daudi}`, {
      heading: 'GF-000004-ORDINARY',
    });
    const reverse = async () => {
      await main(page).getByRole('button', { name: 'Reverse payment RCT-000012' }).click();
      const dialog = page.getByRole('alertdialog');
      await dialog.getByRole('textbox', { name: 'Reason' }).fill('Paid by another member');
      await dialog.getByRole('button', { name: 'Reverse payment' }).click();
      return dialog;
    };
    await reverse();
    await expect(page.getByText('Reversal sent for approval')).toBeVisible();
    await expect(await reverse()).toContainText('It waits for a second person.');
  });

  test('chooses where dividends go', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'share-payments');
    await enterAdmin(page, RECORDED, { heading: NUMBER });
    await headerMenuItem(page, `account ${NUMBER}`, 'Choose where dividends go');
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: 'Dividends go to' }).click();
    await page.getByRole('option', { name: 'More shares' }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Choice saved')).toBeVisible();
    await expect(mainText(page, 'More shares')).toBeVisible();
  });

  test('offers nothing to a reader', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'share-accounts');
    await enterAdmin(page, RECORDED, { heading: NUMBER });
    await expect(main(page).getByRole('table', { name: 'Movements' })).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Record payment' })).toHaveCount(0);
    await expect(main(page).getByRole('button', { name: /^Reverse payment/ })).toHaveCount(0);
    await page.goto(PAY);
    await expect(mainText(page, "You don't have permission")).toBeVisible();
  });
});

test.describe('payments for shares: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'share-payments');
      await applyA11yCase(page, a11yCase);
      await enterAdmin(page, PAY, { heading: TITLE });
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(`${PAY}?member=${MEMBER_IDS.recorded}&product=${SHARE_IDS.ordinary}`);
      await field(page, /^Amount/).fill('1050');
      await expect(main(page).getByRole('region', { name: 'After this payment' })).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(`${LIST}/${SHARE_ACCOUNT_IDS.daudi}`);
      await main(page).getByRole('button', { name: 'Reverse payment RCT-000012' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
