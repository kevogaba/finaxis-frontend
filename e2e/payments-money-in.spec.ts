import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS, SETTLEMENT_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  rowsOf,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const PATH = '/payments/receipts/new';
const TITLE = 'Record money received';
const daudiPaid = `${PATH}?account=${SETTLEMENT_IDS.bank}&amount=4000&from=member&id=${MEMBER_IDS.daudi}`;
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name });
const field = (page: Page, name: string | RegExp) => main(page).getByLabel(name);
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });

async function pick(page: Page, label: string, option: string) {
  const picker = main(page).getByRole('combobox', { name: label });
  await picker.fill(option);
  await page.getByRole('option', { name: option }).click();
}

/** Says where the money is and how much, once the context is chosen. */
async function startWith(page: Page, account: string, amount: string) {
  await enterAdmin(page, PATH, { heading: TITLE });
  await pick(page, 'Received in', account);
  await field(page, /^Amount \(KES\)/).fill(amount);
}

async function arrived(page: Page, reference: string, day = '2026-09-04') {
  await field(page, /^Bank or provider’s reference/).fill(reference);
  await field(page, /^Date it arrived/).fill(day);
}

test.describe('recording money already in an account', () => {
  test('shows what a member’s money pays, and records it once', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'money-in');
    await enterAdmin(page, '/payments/receipts', { heading: 'Receipts' });
    await main(page).getByRole('link', { name: TITLE }).click();
    await expect(heading(page, TITLE)).toBeVisible();
    await pick(page, 'Received in', 'Main collection account');
    await field(page, /^Amount \(KES\)/).fill('4000');
    await field(page, /^Member number/).fill('GF-000004');
    await button(page, 'Continue').click();
    await expect(rowsOf(page, 'What it pays')).toHaveCount(5);
    // No name or number in the address.
    expect(page.url()).not.toContain('GF-');
    await arrived(page, 'FT26247XK1');
    await button(page, /^Record KES\s4,000\.00$/).click();
    await expect(mainText(page, 'Recorded for this account already.')).toBeVisible();
    await field(page, /^Bank or provider’s reference/).fill('FT26250QQ7');
    await button(page, /^Record KES/).click();
    await expect(heading(page, /4,000\.00/)).toBeVisible();
    await expect(rowsOf(page, 'What it paid')).toHaveCount(5);
    await expect(main(page)).toContainText('FT26250QQ7');
  });

  test('refuses a day that has not come', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'money-in');
    await enterAdmin(page, PATH, { heading: TITLE });
    await page.goto(daudiPaid);
    await arrived(page, 'FT1', '2026-09-08');
    await button(page, /^Record KES/).click();
    await expect(mainText(page, "This is after today's business date.")).toBeVisible();
  });

  test('keeps an employer’s money for its list', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'money-in');
    await startWith(page, 'Mobile money float', '250000');
    await selectMuiOption(page, 'Who is it from', /^An employer/);
    await pick(page, 'Employer', 'Sample Tea Factory');
    await button(page, 'Continue').click();
    await expect(mainText(page, /^It waits for the employer’s list/)).toBeVisible();
    await arrived(page, 'QK81');
    await button(page, /^Record KES/).click();
    await expect(heading(page, /250,000\.00/)).toBeVisible();
    await expect(mainText(page, 'Shared out').first()).toBeVisible();
  });

  test('lets money wait while nobody is known', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'money-in');
    await startWith(page, 'Main collection account', '700');
    await selectMuiOption(page, 'Who is it from', /^Not known yet$/);
    await button(page, 'Continue').click();
    await arrived(page, 'FT9');
    await button(page, /^Record KES/).click();
    await expect(mainText(page, /^Nobody knows whose money/)).toBeVisible();
  });

  test('says what to fill in, and that nobody has the number', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'money-in');
    await enterAdmin(page, PATH, { heading: TITLE });
    await button(page, 'Continue').click();
    await expect(mainText(page, 'Choose where the money is.')).toBeVisible();
    await expect(mainText(page, "Enter the member's number.")).toBeVisible();
    await pick(page, 'Received in', 'Main collection account');
    await field(page, /^Amount \(KES\)/).fill('10');
    await field(page, /^Member number/).fill('GF-999999');
    await button(page, 'Continue').click();
    await expect(mainText(page, 'No member you can view has this number.')).toBeVisible();
  });

  test('says when there is no account to record into', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'money-in-no-accounts');
    await enterAdmin(page, PATH, { heading: TITLE });
    await expect(mainText(page, 'No account to record money into')).toBeVisible();
  });

  test('leaves it out for who may only look', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'receipts-view-only');
    await enterAdmin(page, '/payments/receipts', { heading: 'Receipts' });
    await expect(main(page).getByRole('link', { name: TITLE })).toHaveCount(0);
    await page.goto(PATH);
    await expect(mainText(page, /^Your role doesn't let you record money/)).toBeVisible();
  });
});

test.describe('accessibility', () => {
  for (const { name, path, ready } of [
    { name: 'the money', path: PATH, ready: 'Received in' },
    { name: 'its details', path: daudiPaid, ready: 'Date it arrived' },
  ]) {
    for (const a11yCase of A11Y_CASES) {
      test(`has no serious or critical violations: ${name} (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await applyA11yCase(page, a11yCase);
        await authenticate(context, testInfo, 'money-in');
        await enterAdmin(page, PATH, { heading: TITLE });
        await page.goto(path);
        await expect(field(page, new RegExp(`^${ready}`)).first()).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      });
    }
  }
});
