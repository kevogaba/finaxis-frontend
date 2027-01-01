import { expect, test, type Page } from '@playwright/test';
import { APPLICATION_IDS, APPLICATION_PAPER_ID, MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const PATH = '/loans/applications';
const main = (page: Page) => page.getByRole('main');
const rowsOf = (page: Page, name: string) =>
  main(page).getByRole('table', { name, exact: true }).getByRole('row');
const record = (id: string) => `${PATH}/${id}`;
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const link = (page: Page, name: string) => main(page).getByRole('link', { name, exact: true });
const field = (page: Page, name: string | RegExp) => main(page).getByRole('textbox', { name });
async function choose(page: Page, label: string, option: string) {
  await main(page).getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test.describe('loan applications', () => {
  test('lists them with the step each is at, and narrows them', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-applications');
    await enterAdmin(page, PATH, { heading: 'Applications' });
    const rows = rowsOf(page, 'Applications');
    await expect(rows).toHaveCount(9);
    await expect(rows.filter({ hasText: 'Dairy' })).toHaveCount(0);
    await expect(rows.nth(6)).toContainText(/2 days over/);
    await expect(rows.nth(5)).toContainText('Tomorrow');
    await page.goto(`${PATH}?stage=COMMITTEE`);
    await expect(rows).toHaveCount(2);
    await main(page).getByRole('tab', { name: 'Waiting for me' }).click();
    await expect(page).toHaveURL(/\/waiting$/);
    await expect(rows).toHaveCount(3);
    await main(page).getByRole('tab', { name: 'To agree and pay out' }).click();
    await expect(page).toHaveURL(/\/to-pay$/);
    await expect(rows).toHaveCount(2);
  });

  test('writes an application down in three steps and sends it for review', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-applications-empty');
    await enterAdmin(page, `/members/${MEMBER_IDS.recorded}`, { heading: /Achieng/ });
    await main(page).getByRole('tab', { name: 'Loans' }).click();
    await link(page, 'New application').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('New application');

    await choose(page, 'Loan', 'Emergency loan');
    await expect(mainText(page, /^Guarantors and property can't be confirmed/)).toBeVisible();
    await choose(page, 'Loan', 'Normal loan');
    await expect(page.getByText(/^Guarantors and property can't be confirmed/)).toHaveCount(0);
    await field(page, /^Amount/).fill('9000000');
    await field(page, 'Number of payments').fill('12');
    await button(page, 'Continue').click();
    await expect(field(page, /^Amount/)).toHaveAttribute('aria-invalid', 'true');
    await field(page, /^Amount/).fill('50000');
    await expect(mainText(page, /Each payment would be about KES\s4,/)).toBeVisible();
    await field(page, 'What the loan is for').fill('School fees');
    await button(page, 'Continue').click();
    await field(page, /^Income each month/).fill('78000');
    await button(page, 'Continue').click();
    await choose(page, 'Do they owe money to anybody else?', 'No');
    await button(page, 'Save application').click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Application 1');
    await expect(mainText(page, 'Ask the member. This must be answered.')).toBeVisible();
    await button(page, 'Send for review').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Send for review' }).click();
    await expect(dialog.getByRole('alert')).toContainText(
      'Write down whether the member is on the board or staff',
    );
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await main(page)
      .getByRole('link', { name: /^Change/ })
      .first()
      .click();
    await choose(page, 'On the board or staff, or a relative of one', 'No');
    await main(page).getByRole('checkbox', { name: 'The member agrees to a credit check' }).check();
    await button(page, 'Save changes').click();
    await expect(mainText(page, 'Nothing that has to be there is missing.')).toBeVisible();
    await button(page, 'Send for review').click();
    await dialog.getByRole('button', { name: 'Send for review' }).click();
    await expect(dialog).toBeHidden();
    await expect(rowsOf(page, 'Steps')).toHaveCount(4);
    await expect(mainText(page, /Decide by 21 Sept? 2026/)).toBeVisible();
  });

  test('finds the member by number, and says why they can’t have a loan', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-applications');
    await enterAdmin(page, `${PATH}/new`, { heading: 'New application' });
    await field(page, 'Member number').fill('NOBODY');
    await button(page, 'Continue').click();
    await expect(field(page, 'Member number')).toHaveAttribute('aria-invalid', 'true');
    await page.goto(`${PATH}/new?member=${MEMBER_IDS.suspended}`);
    await expect(mainText(page, 'This member can’t have a loan now')).toBeVisible();
    await page.goto(`${PATH}/new?member=${MEMBER_IDS.recorded}`);
    await expect(mainText(page, /This member already has an application/)).toBeVisible();
  });

  test('shows the income to who may see it, changes it, and keeps the rest', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-applications');
    await enterAdmin(page, `${record(APPLICATION_IDS.draft)}/request`, {
      heading: 'Application 101',
    });
    await expect(mainText(page, /KES\s31,300\.00/)).toBeVisible();
    await link(page, 'Change the income').click();
    await field(page, /^Income each month/).fill('80000');
    await button(page, 'Save changes').click();
    await expect(mainText(page, /KES\s33,300\.00/)).toBeVisible();
    await expect(rowsOf(page, 'Other loans')).toHaveCount(2);
    await main(page).getByRole('tab', { name: 'Checks' }).click();
    await expect(rowsOf(page, 'Checks')).toHaveCount(6);
    await expect(rowsOf(page, 'Security')).toHaveCount(2);
  });

  test('attaches a paper, and takes one off', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-applications');
    await enterAdmin(page, `${record(APPLICATION_IDS.draft)}/papers`, {
      heading: 'Application 101',
    });
    const file = await page.request.get(
      `/api/tenant/loan-applications/${APPLICATION_IDS.draft}/documents/${APPLICATION_PAPER_ID}`,
    );
    expect(file.status()).toBe(200);
    expect(file.headers()['content-disposition']).toContain('attachment');
    await link(page, 'Add paper').click();
    await choose(page, 'Paper', 'Proof of income');
    await main(page)
      .locator('input[type="file"]')
      .setInputFiles({
        ...{ name: 'payslip.pdf', mimeType: 'application/pdf' },
        buffer: Buffer.from('%PDF-1.4 payslip'),
      });
    await button(page, 'Add paper').click();
    const rows = rowsOf(page, 'Papers');
    await expect(rows).toHaveCount(3);
    await rows
      .filter({ hasText: 'Signed application form' })
      .getByRole('button', { name: /Remove/ })
      .click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: /Remove/ })
      .click();
    await expect(rows).toHaveCount(2);
  });

  test('withdraws one with a reason', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-applications');
    await enterAdmin(page, record(APPLICATION_IDS.own), { heading: 'Application 104' });
    await button(page, 'Withdraw').click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('textbox').fill('The member found the money');
    await dialog.getByRole('button', { name: 'Withdraw' }).click();
    await expect(dialog).toBeHidden();
    await expect(mainText(page, 'The member found the money')).toBeVisible();
    await expect(button(page, 'Withdraw')).toHaveCount(0);
  });

  test('a reader sees neither the income nor anything to do', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-applications-reader');
    await enterAdmin(page, PATH, { heading: 'Applications' });
    await expect(page.getByRole('link', { name: 'New application' })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Waiting for me' })).toHaveCount(0);
    await page.goto(`${record(APPLICATION_IDS.overdue)}/request`);
    await expect(mainText(page, 'Kept private')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Checks' })).toHaveCount(0);
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious accessibility problem (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'loan-applications');
      await enterAdmin(page, PATH, { heading: 'Applications' });
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      for (const [path, heading] of [
        [record(APPLICATION_IDS.draft), 'Application 101'],
        [`${record(APPLICATION_IDS.draft)}/request`, 'Application 101'],
        [`${record(APPLICATION_IDS.overdue)}/checks`, 'Application 103'],
        [`${record(APPLICATION_IDS.draft)}/papers`, 'Application 101'],
        [`${PATH}/new?member=${MEMBER_IDS.farida}`, 'New application'],
      ] as const) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
