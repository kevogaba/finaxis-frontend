import { expect, test, type Page } from '@playwright/test';
import { APPLICATION_IDS, LOAN_ACCOUNT_IDS } from './fake-api/scenarios.mts';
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
const application = (id: string) => `/loans/applications/${id}`;
const main = (page: Page) => page.getByRole('main');
const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const link = (page: Page, name: string) => main(page).getByRole('link', { name, exact: true });
const field = (page: Page, name: string | RegExp) => main(page).getByRole('textbox', { name });
const choice = (page: Page, name: RegExp) => main(page).getByRole('radio', { name });

/** The income step and the last one, with the least that has to be said. */
async function finish(page: Page) {
  await button(page, 'Continue').click();
  await field(page, /^Income each month/).fill('78000');
  await button(page, 'Continue').click();
  await main(page).getByRole('combobox', { name: 'Do they owe money to anybody else?' }).click();
  await page.getByRole('option', { name: 'No', exact: true }).click();
  await button(page, 'Save application').click();
}

test.describe('changes to running loans', () => {
  test('asks for more money on a loan, once at a time', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-changes');
    await enterAdmin(page, loan(LOAN_ACCOUNT_IDS.running), { heading: /^L-/ });
    await main(page).getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Change this loan' }).click();
    await expect(h1(page)).toHaveText('Change this loan');
    await button(page, 'Continue').click();
    await expect(mainText(page, 'Choose what they need.')).toBeVisible();
    await choice(page, /^More money/).check();
    await button(page, 'Continue').click();

    await expect(h1(page)).toHaveText('Change a loan');
    await expect(mainText(page, /is owed on this loan today\. The new loan pays/)).toBeVisible();
    await field(page, /^Amount/).fill('90000');
    await field(page, 'Number of payments').fill('24');
    await field(page, 'What the loan is for').fill('School fees');
    await finish(page);
    await expect(h1(page)).toHaveText(/^Application \d+$/);
    await main(page).getByRole('tab', { name: 'Request' }).click();
    await expect(mainText(page, 'What changes')).toBeVisible();
    await expect(link(page, 'Open the loan')).toBeVisible();

    await page.goto(`/loans/applications/new?loan=${LOAN_ACCOUNT_IDS.running}&kind=RESCHEDULE`);
    await expect(mainText(page, 'A change of this loan is already asked for')).toBeVisible();
  });

  test('asks for other dates without asking for an amount', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-changes');
    await enterAdmin(page, loan(LOAN_ACCOUNT_IDS.running), { heading: /^L-/ });
    await page.goto(`/loans/applications/new?loan=${LOAN_ACCOUNT_IDS.running}&kind=RESCHEDULE`);
    await expect(h1(page)).toHaveText('Change a loan');
    await expect(mainText(page, /only the payments change/)).toBeVisible();
    await expect(field(page, /^Amount/)).toHaveCount(0);
    await field(page, 'Number of payments').fill('30');
    await field(page, 'What the loan is for').fill('Paid at another time of the month');
    await finish(page);
    await expect(h1(page)).toHaveText(/^Application \d+$/);
  });

  test('never offers a late loan another loan', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-changes');
    await enterAdmin(page, `${loan(LOAN_ACCOUNT_IDS.late)}/change`, {
      heading: 'Change this loan',
    });
    await expect(mainText(page, /can’t be paid off with another loan/)).toBeVisible();
    await expect(choice(page, /^Other payment dates/)).toBeVisible();
    await expect(choice(page, /^More money/)).toHaveCount(0);
  });

  test('starts the new payments after asking once more', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-changes');
    await enterAdmin(page, application(APPLICATION_IDS.toStart), { heading: 'Application 121' });
    await expect(mainText(page, /The new payments haven’t started yet/)).toBeVisible();
    await link(page, 'Start the new payments').click();
    await expect(h1(page)).toHaveText('Start the new payments');
    const payments = main(page).getByRole('table', { name: 'The payments' });
    await expect(payments.getByRole('row')).toHaveCount(6);
    await expect(payments.getByRole('row', { name: /^Next payment/ })).toContainText('Overdue');
    await button(page, 'Start the new payments').click();
    await page
      .getByRole('dialog', { name: 'Start the new payments today?' })
      .getByRole('button', { name: 'Start them', exact: true })
      .click();
    await expect(h1(page)).toHaveText(/^L-/);
    await expect(page).toHaveURL(/\/changes$/);
    await page.goto(`${application(APPLICATION_IDS.toStart)}/start`);
    await expect(mainText(page, /There is nothing for you to start here/)).toBeVisible();
  });

  test('says why somebody else has to start them', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-changes');
    await enterAdmin(page, `${application(APPLICATION_IDS.startByOther)}/start`, {
      heading: 'Start the new payments',
    });
    await button(page, 'Start the new payments').click();
    const asking = page.getByRole('dialog', { name: 'Start the new payments today?' });
    await asking.getByRole('button', { name: 'Start them', exact: true }).click();
    await expect(asking.getByRole('alert')).toContainText(
      'somebody else has to start the new payments',
    );
  });

  test('prints what changes, and no money to receive', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-changes');
    await enterAdmin(page, `${application(APPLICATION_IDS.toStart)}/offer`, {
      heading: 'Application 121',
    });
    await expect(mainText(page, 'Nothing. Only the payments change.')).toBeVisible();
    await expect(main(page).getByRole('table', { name: 'Payouts' })).toHaveCount(0);
  });

  test('decides on new payments without an amount to lower', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-changes');
    await enterAdmin(page, `${application(APPLICATION_IDS.changeToDecide)}/decide`, {
      heading: /./,
    });
    await expect(field(page, /amount/i)).toHaveCount(0);
  });

  test('a top-up is paid out less what clears the earlier loan', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-changes');
    await enterAdmin(page, `${application(APPLICATION_IDS.topUp)}/pay-out`, {
      heading: 'Pay out',
    });
    await expect(mainText(page, /earlier loan/).first()).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`changing and starting have no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'loan-changes');
      await enterAdmin(page, `${loan(LOAN_ACCOUNT_IDS.late)}/change`, {
        heading: 'Change this loan',
      });
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      for (const [path, heading] of [
        [`/loans/applications/new?loan=${LOAN_ACCOUNT_IDS.late}&kind=RESCHEDULE`, 'Change a loan'],
        [`${application(APPLICATION_IDS.startByOther)}/start`, 'Start the new payments'],
      ] as const) {
        await page.goto(path);
        await expect(h1(page)).toHaveText(heading);
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
