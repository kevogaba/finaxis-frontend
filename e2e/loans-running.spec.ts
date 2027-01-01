import { expect, test, type Page } from '@playwright/test';
import { LOAN_ACCOUNT_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const PATH = '/loans/accounts';
const RUNNING = `${PATH}/${LOAN_ACCOUNT_IDS.running}`;
const LATE = `${PATH}/${LOAN_ACCOUNT_IDS.late}`;
const CHANGED = `${PATH}/${LOAN_ACCOUNT_IDS.changed}`;
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const rowsOf = (page: Page, name: string) =>
  main(page).getByRole('table', { name, exact: true }).getByRole('row');

test.describe('running loans', () => {
  test('is where the module opens, with what is owed and due of each loan', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-accounts');
    await enterAdmin(page, '/loans', { heading: 'Loans' });
    await expect(page).toHaveURL(new RegExp(`${PATH}$`));
    const rows = rowsOf(page, 'Loans');
    await expect(rows).toHaveCount(9);
    await expect(rows.filter({ hasText: 'L-000001' })).toContainText(
      /Achieng Sample.*KES\s5,642\.00/,
    );
    await expect(rows.filter({ hasText: 'L-000002' })).toContainText('64 days late');

    await main(page).getByRole('combobox', { name: 'Status' }).click();
    await page.getByRole('option', { name: 'Repaid' }).click();
    await expect(rows).toHaveCount(2);
    await page.goto(`${PATH}?number=L-00`);
    await expect(mainText(page, /matched whole/)).toBeVisible();
  });

  test('shows where a loan stands and what an employer did not deduct', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-accounts');
    await enterAdmin(page, PATH, { heading: 'Loans' });
    await main(page).getByRole('link', { name: 'L-000001' }).click();
    await expect(heading(page, 'L-000001')).toBeVisible();
    // Neither the address nor the browser's history names the member or the loan.
    await expect(page).toHaveTitle(/^Loan\b/);
    await expect(mainText(page, '6 of 24')).toBeVisible();
    await expect(rowsOf(page, 'Deductions that differ').nth(1)).toContainText(
      /KES\s5,642\.00.*KES\s4,000\.00/,
    );
    await main(page).getByRole('link', { name: 'Open that loan' }).click();
    await expect(heading(page, 'L-000004')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'What would clear it' })).toHaveCount(0);
  });

  test('says how much is late, and marks the payment that is', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-accounts');
    await enterAdmin(page, LATE, { heading: 'L-000002' });
    await expect(mainText(page, /^KES\s15,124\.00 is overdue since/)).toBeVisible();
    await main(page).getByRole('tab', { name: 'Payments due' }).click();
    const rows = rowsOf(page, 'Payments due');
    await expect(rows.nth(4)).toContainText('Paid');
    await expect(rows.nth(5)).toContainText('Late');
    await main(page).getByRole('tab', { name: 'History' }).click();
    await expect(rowsOf(page, 'History').nth(1)).toContainText(/Penalty.*\+KES\s260\.00/);
    await main(page).getByRole('tab', { name: 'Payouts' }).click();
    await expect(rowsOf(page, 'Payouts').nth(1)).toContainText(/KES\s78,800\.00/);
  });

  test('keeps the plan a change replaced', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-accounts');
    await enterAdmin(page, `${CHANGED}/changes`, { heading: 'L-000006' });
    await expect(rowsOf(page, 'Changes').nth(1)).toContainText('Smaller payments');
    await main(page).getByRole('tab', { name: 'Payments due' }).click();
    await expect(mainText(page, /^The plan in use/)).toBeVisible();
    await main(page).getByRole('combobox', { name: 'Plan' }).click();
    await page.getByRole('option', { name: 'Plan 1' }).click();
    await expect(mainText(page, /^An earlier plan/)).toBeVisible();
    await expect(page).toHaveURL(/plan=1/);
  });

  test("prints the statement and what clears the loan, with the member's number only", async ({
    context,
    page,
  }, testInfo) => {
    await page.addInitScript(() => {
      window.print = () => {
        // The paper is on the page only while the browser takes its picture of it.
        document.body.dataset.printed =
          document.querySelector('[data-print-sheet]')?.textContent ?? '';
      };
    });
    await authenticate(context, testInfo, 'loan-accounts');
    await enterAdmin(page, RUNNING, { heading: 'L-000001' });
    await page.goto(`${RUNNING}/statement?from=2026-04-01&to=2026-06-30`);
    await expect(rowsOf(page, 'Statement').nth(2)).toContainText('Repayment');
    await main(page).getByRole('button', { name: 'Print' }).click();
    const body = page.locator('body');
    await expect(body).toHaveAttribute('data-printed', /GF-000001/);
    await expect(body).not.toHaveAttribute('data-printed', /Achieng/);

    await page.goto(`${RUNNING}/clearance`);
    await expect(main(page).getByText(/^KES\s92,579\.39 clears this loan$/)).toBeVisible();
    await main(page).getByRole('button', { name: 'Print' }).click();
    await expect(body).toHaveAttribute('data-printed', /In all\s*KES\s92,579\.39/);
  });

  test('says so to a reader of one branch, and keeps other loans from them', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-accounts-branch-scoped');
    await enterAdmin(page, PATH, { heading: 'Loans' });
    await expect(mainText(page, /^You see the loans of your own branches only/)).toBeVisible();
    await expect(rowsOf(page, 'Loans')).toHaveCount(8);
    await page.goto(`${PATH}/${LOAN_ACCOUNT_IDS.westlands}`);
    await expect(mainText(page, "You don't have access to this loan.")).toBeVisible();
  });

  test('says when there are no loans yet', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-accounts-empty');
    await enterAdmin(page, PATH, { heading: 'Loans' });
    await expect(mainText(page, /^A loan shows here once it is paid out/)).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious accessibility problem (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'loan-accounts');
      await applyA11yCase(page, a11yCase);
      await enterAdmin(page, PATH, { heading: 'Loans' });
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      for (const [path, name] of [
        [LATE, 'L-000002'],
        [`${LATE}/payments-due`, 'L-000002'],
        [`${LATE}/history`, 'L-000002'],
        [`${CHANGED}/changes`, 'L-000006'],
        [`${RUNNING}/clearance`, 'What would clear it'],
        [`${RUNNING}/statement`, 'Statement'],
      ] as const) {
        await page.goto(path);
        await expect(heading(page, name)).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
