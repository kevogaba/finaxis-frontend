import { expect, test, type Page } from '@playwright/test';
import { CHEQUE_IDS, WRITTEN_CHEQUE_IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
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

const LIST = '/payments/cheques';
const NEW = `${LIST}/new`;
const TITLE = 'Record a cheque';
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name });
const field = (page: Page, name: string | RegExp) => main(page).getByLabel(name);
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });

async function fillCheque(page: Page, number: string) {
  await field(page, /^Amount \(KES\)/).fill('4000');
  await field(page, /^Cheque number/).fill(number);
  await field(page, /^Bank code/).fill('01');
  await field(page, /^Date on the cheque/).fill('2026-09-03');
}

test.describe('cheques received', () => {
  test('lists them beside the receipts, and filters them', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'cheques');
    await enterAdmin(page, '/payments/receipts', { heading: 'Receipts' });
    await main(page).getByRole('tab', { name: 'Cheques received' }).click();
    // Four and the header: the institution's own cheque isn't here.
    await expect(rowsOf(page, 'Cheques received')).toHaveCount(5);
    await expect(main(page).getByRole('link', { name: TITLE })).toBeVisible();
    await selectMuiOption(page, 'Status', /^Bounced$/);
    await expect(rowsOf(page, 'Cheques received')).toHaveCount(2);
    await expect(page).toHaveURL(/status=BOUNCED/);
  });

  test('records one for a member and opens it', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'cheques');
    await enterAdmin(page, NEW, { heading: TITLE });
    await field(page, /^Member number/).fill('GF-999999');
    await button(page, 'Continue').click();
    await expect(mainText(page, 'No member you can view has this number.')).toBeVisible();
    await field(page, /^Member number/).fill('GF-000004');
    await button(page, 'Continue').click();
    await expect(field(page, /^Cheque number/)).toBeVisible();
    // No name or number in the address.
    expect(page.url()).not.toContain('GF-');
    await expect(main(page).getByRole('combobox', { name: 'Paid into' })).toHaveValue(
      'Main collection account (MAIN_BANK)',
    );
    await fillCheque(page, '000 184');
    await button(page, 'Record the cheque').click();
    // The same number, with another amount.
    await expect(mainText(page, 'Recorded for this member already.')).toBeVisible();
    await field(page, /^Cheque number/).fill('000185');
    await button(page, 'Record the cheque').click();
    await expect(heading(page, /4,000\.00/)).toBeVisible();
    await expect(mainText(page, 'Not cleared yet')).toBeVisible();
    await main(page)
      .getByRole('link', { name: /^R\d{8}$/ })
      .click();
    await expect(mainText(page, 'Cheque 000185').first()).toBeVisible();
  });

  test('says what is missing', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'cheques');
    await enterAdmin(page, NEW, { heading: TITLE });
    await page.goto(`${NEW}?member=${MEMBER_IDS.daudi}`);
    await button(page, 'Record the cheque').click();
    await expect(mainText(page, 'Enter the number printed on the cheque.')).toBeVisible();
    await expect(mainText(page, 'Enter the date on the cheque.')).toBeVisible();
    await fillCheque(page, '1');
    await field(page, /^Date on the cheque/).fill('2026-09-08');
    await button(page, 'Record the cheque').click();
    await expect(mainText(page, "This is after today's business date.")).toBeVisible();
  });

  test('clears one, which then pays', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'cheques');
    await enterAdmin(page, `${LIST}/${CHEQUE_IDS.waiting}`, { heading: /45,000\.00/ });
    await expect(mainText(page, 'Umoja Farm')).toBeVisible();
    await button(page, 'The bank has paid it').click();
    await page.getByRole('dialog').getByRole('button', { name: 'The bank has paid it' }).click();
    await expect(mainText(page, 'What the bank did')).toBeVisible();
    await expect(button(page, 'The bank has paid it')).toHaveCount(0);
    await main(page).getByRole('link', { name: 'R00000023' }).click();
    await expect(rowsOf(page, 'What it paid')).not.toHaveCount(0);
  });

  test('marks one that bounced, with the fee', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'cheques');
    await enterAdmin(page, `${LIST}/${CHEQUE_IDS.waiting}`, { heading: /45,000\.00/ });
    await button(page, 'It bounced').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText(/fee of KES\s500\.00/);
    await dialog.getByRole('combobox', { name: 'Why it bounced' }).click();
    await page.getByRole('option', { name: 'The account is closed' }).click();
    await dialog.getByRole('button', { name: 'It bounced' }).click();
    await expect(mainText(page, 'The account is closed')).toBeVisible();
    await expect(mainText(page, /^KES\s500\.00, of which KES\s0\.00 is paid$/)).toBeVisible();
  });

  test('leaves the bounce of your own to somebody else', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'cheques');
    await enterAdmin(page, `${LIST}/${CHEQUE_IDS.own}`, { heading: /2,500\.00/ });
    await expect(mainText(page, /someone else must say so/)).toBeVisible();
    await expect(button(page, 'The bank has paid it')).toBeVisible();
    await expect(button(page, 'It bounced')).toHaveCount(0);
  });

  test('has no page here for the institution’s own cheque', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'written-cheques');
    await enterAdmin(page, LIST, { heading: 'Receipts' });
    await page.goto(`${LIST}/${WRITTEN_CHEQUE_IDS.written}`);
    await expect(heading(page, /45,000|1,000/)).toHaveCount(0);
    await expect(page.getByText(/not found|doesn’t exist|doesn't exist/i).first()).toBeVisible();
  });

  test('says when there are none, and no accounts for them', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'cheques-no-accounts');
    await enterAdmin(page, LIST, { heading: 'Receipts' });
    await expect(mainText(page, 'No cheques')).toBeVisible();
    await page.goto(NEW);
    await expect(mainText(page, 'No account to pay a cheque into')).toBeVisible();
  });

  test('leaves the acts out for who may only look', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'cheques-view-only');
    await enterAdmin(page, `${LIST}/${CHEQUE_IDS.waiting}`, { heading: /45,000\.00/ });
    await expect(button(page, /bounced|has paid/)).toHaveCount(0);
    await page.goto(NEW);
    await expect(mainText(page, /^Your role doesn't let you record cheques/)).toBeVisible();
  });
});

test.describe('accessibility', () => {
  for (const { name, path, ready } of [
    { name: 'the list', path: LIST, ready: '000184' },
    { name: 'a cheque', path: `${LIST}/${CHEQUE_IDS.waiting}`, ready: 'Umoja Farm' },
    { name: 'a bounced cheque', path: `${LIST}/${CHEQUE_IDS.bounced}`, ready: 'Why it bounced' },
    { name: 'the form', path: `${NEW}?member=${MEMBER_IDS.daudi}`, ready: 'The cheque' },
  ]) {
    for (const a11yCase of A11Y_CASES) {
      test(`has no serious or critical violations: ${name} (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await applyA11yCase(page, a11yCase);
        await authenticate(context, testInfo, 'cheques');
        await enterAdmin(page, LIST, { heading: 'Receipts' });
        await page.goto(path);
        await expect(mainText(page, ready).first()).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      });
    }
  }
});
