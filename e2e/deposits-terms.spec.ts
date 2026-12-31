import { expect, test, type Page } from '@playwright/test';
import { DEPOSIT_ACCOUNT_IDS, DEPOSIT_TERM_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const SCENARIO = 'deposit-terms';
const account = (id: string) => `/deposits/accounts/savings/${id}`;
const FIXED = account(DEPOSIT_ACCOUNT_IDS.fixed);
const CALL = account(DEPOSIT_TERM_IDS.call);
const EMPTY = account(DEPOSIT_TERM_IDS.empty);
const COMPANY = account(DEPOSIT_TERM_IDS.company);
const main = (page: Page) => page.getByRole('main');
const question = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });
const field = (page: Page, name: string) => main(page).getByRole('textbox', { name });
const choose = async (page: Page, name: string, option: string | RegExp) => {
  await main(page).getByRole('combobox', { name }).click();
  await page.getByRole('option', { name: option }).click();
};
const press = (page: Page, name: string) => main(page).getByRole('button', { name }).click();

test.describe('fixed deposits', () => {
  test('places one from the member’s other savings', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, EMPTY, { heading: 'S-GF-000001-FIXED-2' });
    await main(page).getByRole('link', { name: 'Place a fixed deposit' }).click();
    await expect(heading(page, 'Place a fixed deposit')).toBeVisible();
    await press(page, 'Place it');
    await expect(mainText(page, /Choose where the money comes from\.$/)).toBeVisible();

    // An empty account can't be placed with its own money, so that isn't offered.
    await main(page).getByRole('combobox', { name: 'Move the money from' }).click();
    await expect(page.getByRole('option', { name: /already in this account/ })).toHaveCount(0);
    await page.getByRole('option', { name: /S-GF-000001-ORDINARY/ }).click();
    await field(page, 'Amount (KES)').fill('20000');
    await field(page, 'For how many months').fill('2');
    await choose(page, 'At the end', 'Pay everything to the member');
    await press(page, 'Place it');
    await expect(mainText(page, 'Enter from 3 to 24 months.')).toBeVisible();
    await field(page, 'For how many months').fill('6');
    await expect(
      mainText(page, /^This places KES\s20,000\.00, at 7% a year, until /),
    ).toBeVisible();
    await press(page, 'Place it');
    await expect(question(page)).toContainText('No money goes in or out until');
    await question(page).getByRole('button', { name: 'Place it' }).click();

    await expect(heading(page, 'S-GF-000001-FIXED-2')).toBeVisible();
    await expect(mainText(page, 'Pay everything to the member')).toBeVisible();
    await expect(mainText(page, '7% a year, fixed when it was placed')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Place a fixed deposit' })).toHaveCount(0);
  });

  test('shows the running one, those before it, and changes its end', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, FIXED, { heading: 'S-GF-000001-FIXED' });
    await expect(mainText(page, /^Move everything to .*S-GF-000001-ORDINARY/)).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Take money out' })).toHaveCount(0);
    await main(page).getByRole('tab', { name: 'Terms' }).click();
    const terms = main(page).getByRole('table', { name: 'Terms' });
    await expect(terms.getByRole('row')).toHaveCount(3);
    await expect(terms).toContainText('Placed again');

    await main(page).getByRole('link', { name: 'Change what happens at the end' }).click();
    await expect(heading(page, 'What happens at the end')).toBeVisible();
    await choose(page, 'At the end', 'Place the money and the interest again');
    await press(page, 'Save');
    await expect(heading(page, 'S-GF-000001-FIXED')).toBeVisible();
    await expect(mainText(page, 'Place the money and the interest again')).toBeVisible();
  });

  test('asks to end one early after showing what it costs', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, FIXED, { heading: 'S-GF-000001-FIXED' });
    await main(page)
      .getByRole('button', { name: /More actions/ })
      .click();
    await page.getByRole('menuitem', { name: 'End it early' }).click();
    await expect(heading(page, 'End the deposit early')).toBeVisible();
    await expect(mainText(page, /^−\sKES\s623\.29$/)).toBeVisible();
    await expect(mainText(page, /^KES\s100,529\.80$/)).toBeVisible();
    await field(page, 'Why').fill('A hospital bill');
    await press(page, 'Ask for approval');
    await expect(heading(page, 'S-GF-000001-FIXED')).toBeVisible();
    await expect(mainText(page, /waits for/i).first()).toBeVisible();

    await page.goto(`${FIXED}/end-early`);
    await expect(mainText(page, 'A request already waits')).toBeVisible();
  });

  test('ends it once a second person approves', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-terms-ending');
    await enterAdmin(page, `/deposits/requests/savings/${DEPOSIT_TERM_IDS.ending}`, {
      heading: 'End the deposit early',
    });
    await expect(mainText(page, /^KES\s100,529\.80$/)).toBeVisible();
    await press(page, 'Approve');
    await question(page)
      .getByRole('button', { name: /Approve/ })
      .click();
    await expect(mainText(page, 'What the member would get today')).toHaveCount(0);
    await page.goto(`${FIXED}/terms`);
    await expect(main(page).getByRole('table', { name: 'Terms' })).toContainText('Ended early');
    await expect(mainText(page, /of interest lost/)).toBeVisible();
  });

  test('says when the law states no tax yet', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-terms-no-tax');
    await enterAdmin(page, `${FIXED}/end-early`, { heading: 'End the deposit early' });
    await expect(mainText(page, /what tax to take from interest/)).toBeVisible();
    await expect(field(page, 'Why')).toHaveCount(0);

    await page.goto(`${COMPANY}/place`);
    await field(page, 'For how many months').fill('12');
    await choose(page, 'At the end', 'Place the money and the interest again');
    await press(page, 'Place it');
    await question(page).getByRole('button', { name: 'Place it' }).click();
    await expect(mainText(page, /^Nothing was placed\./).first()).toBeVisible();
  });

  test('needs who signed to pay a company at the end', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, `${COMPANY}/place`, { heading: 'Place a fixed deposit' });
    await field(page, 'For how many months').fill('12');
    await choose(page, 'At the end', 'Pay everything to the member');
    await main(page).getByRole('checkbox', { name: 'Achieng Sample' }).check();
    await press(page, 'Place it');
    await expect(question(page)).toHaveCount(0);
    await main(page).getByRole('checkbox', { name: 'Daudi Sample' }).check();
    await press(page, 'Place it');
    await question(page).getByRole('button', { name: 'Place it' }).click();
    await expect(heading(page, 'S-GF-000009-FIXED')).toBeVisible();
    await expect(mainText(page, /^KES\s250,000\.00 on /)).toBeVisible();
  });
});

test.describe('call deposits', () => {
  test('are asked back with their notice', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, SCENARIO);
    await enterAdmin(page, CALL, { heading: 'S-GF-000001-CALL' });
    await expect(mainText(page, '7 days after the member asks for it')).toBeVisible();
    await main(page).getByRole('link', { name: 'Ask for the money back' }).click();
    await main(page).getByRole('combobox', { name: 'Then' }).click();
    await expect(page.getByRole('option')).toHaveCount(2);
    await page.getByRole('option', { name: 'Move everything to another savings account' }).click();
    await choose(page, 'Move it to', /S-GF-000001-ORDINARY/);
    await press(page, 'Ask for the money back');
    await expect(question(page)).toContainText('in 7 days');
    await question(page).getByRole('button', { name: 'Ask for it' }).click();
    await expect(heading(page, 'S-GF-000001-CALL')).toBeVisible();
    await expect(mainText(page, 'Asked back')).toBeVisible();
    await expect(
      main(page).getByRole('link', { name: 'Change what happens at the end' }),
    ).toBeVisible();
  });
});

test.describe('fixed deposits: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, SCENARIO);
      await applyA11yCase(page, a11yCase);
      await enterAdmin(page, `${FIXED}/terms`, { heading: 'S-GF-000001-FIXED' });
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      for (const [path, name] of [
        [`${COMPANY}/place`, 'Place a fixed deposit'],
        [`${CALL}/term-end`, 'Ask for the money back'],
        [`${FIXED}/end-early`, 'End the deposit early'],
      ] as const) {
        await page.goto(path);
        await expect(heading(page, name)).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
