import { expect, test, type Page } from '@playwright/test';
import { LOAN_ACCOUNT_IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import { enterAdmin, expectNoSeriousOrCriticalViolations, mainText } from './support/admin';
import { authenticate } from './support/auth';

const take = (memberId: string, amount: string) =>
  `/payments/till/take?member=${memberId}&amount=${amount}`;
const RUNNING = `/loans/accounts/${LOAN_ACCOUNT_IDS.running}`;
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name });
const field = (page: Page, name: string | RegExp) => main(page).getByRole('textbox', { name });

/** `enterAdmin` keeps the path alone, so who pays and how much is opened after it. */
async function openTake(page: Page, memberId: string, amount: string) {
  await enterAdmin(page, '/home', { heading: /./ });
  await page.goto(take(memberId, amount));
  await expect(page.getByRole('heading', { level: 1, name: 'Take cash' })).toBeVisible();
}

test.describe('taking cash for a loan', () => {
  test('repays it early with what is left over, and says what that changes', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-till');
    await openTake(page, MEMBER_IDS.recorded, '30000');
    await button(page, 'Repay Loan L-000001 early with what is left over').click();
    await expect(field(page, 'This payment, Loan L-000001')).toHaveValue('30000.00');
    await expect(
      mainText(page, /^Loan L-000001: The loan ends on .* sooner\. Each payment stays KES\s5,642/),
    ).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
    await button(page, /^Take KES/).click();
    await expect(page.getByRole('heading', { level: 1, name: /30,000\.00/ })).toBeVisible();
    await expect(main(page).getByRole('row', { name: /^Loan .*KES\s30,000\.00/ })).toBeVisible();

    await page.goto(`${RUNNING}/history`);
    await expect(
      main(page).getByRole('row', { name: /7 Sep 2026 Repayment.*30,000\.00 A receipt/ }),
    ).toBeVisible();
  });

  test('clears it from the page that says what would', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-till');
    await enterAdmin(page, `${RUNNING}/clearance`, {
      heading: 'What would clear it',
    });
    await main(page).getByRole('link', { name: 'Take cash for it' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Take cash' })).toBeVisible();
    await expect(mainText(page, /^Loan L-000001: This clears the loan\./)).toBeVisible();
    await button(page, /^Take KES/).click();
    await expect(main(page).getByRole('row', { name: /^Loan / })).toBeVisible();

    await page.goto(RUNNING);
    await expect(page.getByRole('heading', { level: 1, name: 'L-000001' })).toBeVisible();
    await expect(mainText(page, /^Repaid/).first()).toBeVisible();
  });

  test('pays what is late first, and asks nothing of a teller who may not view loans', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-till-blind');
    await openTake(page, MEMBER_IDS.daudi, '40000');
    await expect(
      main(page).getByRole('row', { name: /Loan L-000002.*KES\s15,124\.00.*KES\s15,124\.00/ }),
    ).toBeVisible();
    await button(page, /^Repay Loan L-000002 early/).click();
    await expect(field(page, 'This payment, Loan L-000002')).not.toHaveValue('15124.00');
    await expect(page.getByText(/The loan ends/)).toHaveCount(0);
  });
});
