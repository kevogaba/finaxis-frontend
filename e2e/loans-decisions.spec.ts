import { expect, test, type Page } from '@playwright/test';
import { APPLICATION_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const record = (id: string) => `/loans/applications/${id}`;
const main = (page: Page) => page.getByRole('main');
const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
const answer = (page: Page, name: string | RegExp) => main(page).getByRole('radio', { name });
const note = (page: Page) => main(page).getByRole('textbox', { name: 'Note for the staff' });
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const noInterest = (page: Page) =>
  main(page).getByRole('checkbox', { name: /^I have no interest in this loan/ });

test.describe('decisions on loans', () => {
  test('approves less than was asked for, with the checks worked out for it', async ({
    context,
    page,
  }, testInfo) => {
    const id = APPLICATION_IDS.toApprove;
    await authenticate(context, testInfo, 'loan-decisions');
    await enterAdmin(page, record(id), { heading: 'Application 109' });
    await main(page).getByRole('link', { name: 'Approve or refuse', exact: true }).click();
    await expect(h1(page)).toHaveText('Approve this loan?');
    await expect(mainText(page, /^Checks for KES.48,000\.00$/)).toBeVisible();

    const amount = main(page).getByRole('textbox', { name: 'Amount to check (KES)' });
    await amount.fill('50000');
    await button(page, 'Check again').click();
    await expect(mainText(page, /more than was asked for/)).toBeVisible();
    await amount.fill('40000');
    await button(page, 'Check again').click();
    await expect(mainText(page, /^Checks for KES.40,000\.00$/)).toBeVisible();

    await button(page, 'Save my decision').click();
    await expect(mainText(page, 'Choose what you decide.')).toBeVisible();
    await expect(mainText(page, 'You can decide only when this is true.')).toBeVisible();
    await answer(page, /^Approve it, for KES.40,000\.00/).check();
    await noInterest(page).check();
    await button(page, 'Save my decision').click();
    await expect(mainText(page, 'Say why it is less than was asked for.')).toBeVisible();
    await note(page).fill('Enough for the tank.');
    await button(page, 'Save my decision').click();
    await expect(h1(page)).toHaveText('Application 109');
    await expect(mainText(page, 'Enough for the tank.')).toBeVisible();
    await expect(
      main(page).getByRole('link', { name: 'Approve or refuse', exact: true }),
    ).toHaveCount(0);
  });

  test('refuses with a reason from the list, and shows what the member reads', async ({
    context,
    page,
  }, testInfo) => {
    const id = APPLICATION_IDS.toApprove;
    await authenticate(context, testInfo, 'loan-decisions');
    await enterAdmin(page, `${record(id)}/decide`, { heading: 'Approve this loan?' });
    await answer(page, 'Refuse it').check();
    await main(page).getByRole('combobox', { name: 'Reason the member is told' }).click();
    await page
      .getByRole('option', { name: 'Income too low for the payments', exact: true })
      .click();
    await expect(mainText(page, /your income does not cover the instalments/)).toBeVisible();
    await note(page).fill('The pay is already stretched.');
    await noInterest(page).check();
    await button(page, 'Refuse this loan').click();
    await expect(h1(page)).toHaveText('Application 109');
    await expect(mainText(page, 'The pay is already stretched.').first()).toBeVisible();
  });

  test('lets a committee set a failed check aside, and keeps the vote open', async ({
    context,
    page,
  }, testInfo) => {
    const id = APPLICATION_IDS.westlands;
    await authenticate(context, testInfo, 'loan-applications');
    await enterAdmin(page, `${record(id)}/decide`, { heading: 'Credit committee vote' });
    await expect(mainText(page, /This step takes 3 votes/)).toBeVisible();
    await answer(page, /^Yes, for/).check();
    await noInterest(page).check();
    await button(page, 'Save my decision').click();
    await expect(
      main(page)
        .getByRole('alert')
        .filter({ hasText: /Tick every check that isn’t passed/ }),
    ).toBeVisible();
    for (const check of ['Member deposits held', 'Take-home pay left']) {
      await main(page)
        .getByRole('checkbox', { name: `Approve although this isn’t passed: ${check}` })
        .check();
    }
    await note(page).fill('The van earns from the first day.');
    await button(page, 'Save my decision').click();
    await expect(h1(page)).toHaveText('Application 105');
    await expect(mainText(page, '1 of 3')).toBeVisible();
  });

  test('says how many voted, and what they wrote', async ({ context, page }, testInfo) => {
    const id = APPLICATION_IDS.westlands;
    await authenticate(context, testInfo, 'loan-decisions');
    await enterAdmin(page, `${record(id)}/decide`, { heading: 'Credit committee vote' });
    await expect(mainText(page, '1 of 3 votes at this step.')).toBeVisible();
    await expect(mainText(page, 'The van earns from the first day.')).toBeVisible();
    await answer(page, /^Yes, for/).check();
    await expect(
      main(page).getByRole('checkbox', { name: /^Approve although this isn’t passed/ }),
    ).toHaveCount(0); // set aside already
  });

  test('offers no yes while the security can’t be confirmed, and sends it back', async ({
    context,
    page,
  }, testInfo) => {
    const id = APPLICATION_IDS.unsecured;
    await authenticate(context, testInfo, 'loan-decisions');
    await enterAdmin(page, `${record(id)}/decide`, { heading: 'Confirm the security' });
    await expect(mainText(page, /The security isn’t enough yet/)).toBeVisible();
    await expect(main(page).getByRole('radio')).toHaveCount(2);
    await answer(page, 'Send it back to be corrected').check();
    await note(page).fill('Choose a loan that deposits cover.');
    await noInterest(page).check();
    await button(page, 'Send it back').click();
    await expect(mainText(page, /^Sent back: Choose a loan that deposits cover\.$/)).toBeVisible();
  });

  test('offers nothing to who wrote it down, and says why on the page itself', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-decisions');
    await enterAdmin(page, record(APPLICATION_IDS.own), { heading: 'Application 104' });
    await expect(
      main(page).getByRole('link', { name: 'Approve or refuse', exact: true }),
    ).toHaveCount(0);
    await page.goto(`${record(APPLICATION_IDS.own)}/decide`);
    await expect(mainText(page, /There is nothing here for you to decide/)).toBeVisible();
  });

  test('explains a limit that is too low, and keeps what was typed', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-decisions-no-limit');
    await enterAdmin(page, `${record(APPLICATION_IDS.toApprove)}/decide`, {
      heading: 'Approve this loan?',
    });
    await answer(page, /^Approve it/).check();
    await note(page).fill('Good payer.');
    await noInterest(page).check();
    await button(page, 'Save my decision').click();
    await expect(
      main(page)
        .getByRole('alert')
        .filter({ hasText: /above what you may approve/ }),
    ).toBeVisible();
    await expect(note(page)).toHaveValue('Good payer.');
  });

  test('lets somebody decide who may not see what people earn', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-decisions-blind');
    await enterAdmin(page, `${record(APPLICATION_IDS.toApprove)}/decide`, {
      heading: 'Approve this loan?',
    });
    await expect(mainText(page, /you don’t have permission to see/)).toBeVisible();
    await expect(main(page).getByRole('table', { name: 'Checks' })).toHaveCount(0);
    await expect(answer(page, /^Approve it/)).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious accessibility problem (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'loan-decisions');
      await enterAdmin(page, `${record(APPLICATION_IDS.westlands)}/decide`, {
        heading: 'Credit committee vote',
      });
      await expectA11yCaseApplied(page, a11yCase);
      await answer(page, 'No, refuse it').check();
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
