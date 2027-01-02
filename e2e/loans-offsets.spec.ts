import { expect, test, type Page } from '@playwright/test';
import {
  LEAVING_IDS,
  LOAN_ACCOUNT_IDS,
  MEMBER_IDS,
  SHARE_REQUEST_IDS,
} from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const loan = (id: string) => `/loans/accounts/${id}`;
const ask = (id: string) => `${loan(id)}/offset`;
const deposits = (id: string, family = 'member-deposits') =>
  `/deposits/refunds/offsets/${family}/${id}`;
const SHARES = `/shares/requests/offsets/${SHARE_REQUEST_IDS.offset}`;
const ASK = 'Pay from deposits or shares';
const main = (page: Page) => page.getByRole('main');
const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const field = (page: Page, name: string | RegExp) => main(page).getByRole('textbox', { name });
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

test.describe('loans paid from deposits or shares', () => {
  test('asks that savings pay a loan, which then waits', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-offsets');
    await enterAdmin(page, loan(LOAN_ACCOUNT_IDS.running), { heading: /^L-/ });
    await main(page).getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: ASK }).click();
    await expect(h1(page)).toHaveText(ASK);
    // On time and staying, so no shares; a fixed deposit that runs can't pay either.
    await expect(main(page).getByRole('radio', { name: /shares/i })).toHaveCount(0);
    await expect(main(page).getByRole('radio', { name: /fixed/i })).toHaveCount(0);
    await expect(mainText(page, /20,000\.00 kept for this loan/)).toBeVisible();

    await main(page)
      .getByRole('radio', { name: /School fees|Saving for a goal/ })
      .check();
    await field(page, /^How much/).fill('90000000');
    await button(page, 'Ask for approval').click();
    await expect(field(page, /^How much/)).toHaveAttribute('aria-invalid', 'true');
    await field(page, /^How much/).fill('1500');
    await main(page)
      .getByLabel(/^The member was told on/)
      .fill('2026-08-10');
    await field(page, 'Why').fill('The member asked us to');
    await button(page, 'Ask for approval').click();

    await expect(h1(page)).toHaveText(/1,500\.00/);
    await expect(main(page).getByRole('link', { name: 'L-000001' })).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await expect(button(page, 'Take back')).toBeVisible();
  });

  test('approves what somebody else asked, and the loan is paid', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-offsets');
    await enterAdmin(page, deposits(LEAVING_IDS.toDecide), { heading: /12,000\.00/ });
    await button(page, 'Approve').click();
    await expect(dialog(page)).toContainText('pays loan L-000001');
    await dialog(page).getByRole('button', { name: 'Approve and pay' }).click();
    await expect(mainText(page, 'Paid from deposits').first()).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await main(page).getByRole('link', { name: 'L-000001' }).click();
    await main(page).getByRole('tab', { name: 'History' }).click();
    await expect(mainText(page, /deposits/i).first()).toBeVisible();
  });

  test('asks for shares of a late loan, with who decided', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-offsets');
    await enterAdmin(page, ask(LOAN_ACCOUNT_IDS.late), { heading: ASK });
    await main(page)
      .getByRole('radio', { name: /Ordinary/ })
      .check();
    await field(page, /^How much/).fill('2000');
    await main(page)
      .getByLabel(/^The member was told on/)
      .fill('2026-07-01');
    await field(page, 'Why').fill('Two months without a payment');
    await button(page, 'Ask for approval').click();
    await expect(mainText(page, 'Name at least one officer.')).toBeVisible();
    await expect(mainText(page, 'Choose why shares can be used.')).toBeVisible();
    await main(page).getByRole('combobox', { name: 'Why shares can be used' }).click();
    await page.getByRole('option').first().click();
    await main(page).getByRole('combobox', { name: 'Officers who decided on it' }).fill('checker');
    await page.getByRole('option').first().click();
    await expect(main(page).getByRole('combobox', { name: 'Add another officer' })).toBeVisible();
    await button(page, 'Ask for approval').click();
    await expect(h1(page)).toHaveText(/2,000\.00/);
    await expect(page).toHaveURL(/\/shares\/requests\/offsets\//);
  });

  test('approves shares that pay a loan', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-offsets');
    await enterAdmin(page, SHARES, { heading: /20,000\.00/ });
    await button(page, 'Approve').click();
    await dialog(page).getByRole('button', { name: 'Approve and pay' }).click();
    await expect(page.getByText('Loan paid with shares')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
  });

  test('lets one person do both once the check is off', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-offsets-self-approval');
    await enterAdmin(page, deposits(LEAVING_IDS.own, 'savings'), { heading: /4,000\.00/ });
    await expect(mainText(page, /high-severity event/)).toBeVisible();
    await expect(button(page, 'Approve')).toBeVisible();
  });

  test('says who approves it to somebody who may not', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-offsets-reader');
    await enterAdmin(page, deposits(LEAVING_IDS.toDecide), { heading: /12,000\.00/ });
    await expect(mainText(page, /may also pay loans this way/)).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await expect(button(page, 'Reject')).toBeVisible();
    await page.goto(ask(LOAN_ACCOUNT_IDS.running));
    await expect(mainText(page, /asked for while a loan runs/)).toBeVisible();
  });

  test('leads from an exit to the loans that hold it', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-offsets');
    await enterAdmin(page, `/members/${MEMBER_IDS.daudi}/exits`, { heading: /Daudi/ });
    await expect(mainText(page, /still owes on a loan/)).toBeVisible();
    await main(page).getByRole('link', { name: 'Open the member’s loans' }).click();
    await expect(main(page).getByRole('link', { name: 'L-000002' })).toBeVisible();
  });

  for (const variant of A11Y_CASES) {
    test(`has no serious accessibility problem (${variant.colorScheme}, ${variant.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, variant);
      await authenticate(context, testInfo, 'loan-offsets');
      await enterAdmin(page, ask(LOAN_ACCOUNT_IDS.late), { heading: ASK });
      await expectA11yCaseApplied(page, variant);
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(deposits(LEAVING_IDS.toDecide));
      await expect(h1(page)).toHaveText(/12,000\.00/);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
