import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS, RECEIPT_IDS } from './fake-api/scenarios.mts';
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

const PATH = '/payments/receipts';
const TAKE = '/payments/till/take';
const daudiPays = (amount: string) => `${TAKE}?member=${MEMBER_IDS.daudi}&amount=${amount}`;
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name });
const link = (page: Page, name: string) => main(page).getByRole('link', { name, exact: true });
const field = (page: Page, name: string | RegExp) => main(page).getByRole('textbox', { name });
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });

test.describe('receipts', () => {
  test('lists the money that came in, and finds one by its number', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'receipts');
    await enterAdmin(page, PATH, { heading: 'Receipts' });
    await expect(rowsOf(page, 'Receipts')).toHaveCount(7);
    await expect(rowsOf(page, 'Receipts').nth(1)).toContainText('R00000106');
    await expect(mainText(page, 'Nobody known')).toBeVisible();
    await selectMuiOption(page, 'Came by', /^Bank$/);
    await expect(rowsOf(page, 'Receipts')).toHaveCount(3);
    await selectMuiOption(page, 'Came by', /^Every way$/);
    await expect(rowsOf(page, 'Receipts')).toHaveCount(7);
    const number = main(page).getByRole('searchbox', { name: 'Receipt number' });
    await number.fill('r00000102');
    await number.press('Enter');
    await expect(rowsOf(page, 'Receipts')).toHaveCount(2);
    await link(page, 'R00000102').click();
    await expect(heading(page, /12,500\.00/)).toBeVisible();
  });

  test('says when nothing was received', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'receipts-empty');
    await enterAdmin(page, PATH, { heading: 'Receipts' });
    await expect(mainText(page, 'Money shows here as soon as it is received.')).toBeVisible();
  });

  test('shows what a receipt paid, and prints its slip without the name', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'receipts');
    await page.addInitScript(() => {
      window.print = () => undefined;
    });
    await enterAdmin(page, `${PATH}/${RECEIPT_IDS.daudi}`, { heading: /12,500\.00/ });
    const paid = rowsOf(page, 'What it paid');
    await expect(paid).toHaveCount(5);
    await expect(paid.nth(1)).toContainText('Bounced cheque fee');
    await expect(paid.nth(3)).toContainText('Held for the member');
    await expect(main(page)).toContainText('Brought by a neighbour');
    await button(page, 'Print slip').click();
    await page.emulateMedia({ media: 'print' });
    const slip = page.locator('[data-print-slip]');
    await expect(slip).toBeVisible();
    await expect(slip).toContainText('R00000102');
    await expect(slip).toContainText('GF-000004');
    await expect(slip).not.toContainText('Daudi');
    // The slip alone is on the paper.
    await expect(main(page)).toBeHidden();
  });

  test('says that an undone receipt no longer counts', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'receipts');
    await enterAdmin(page, `${PATH}/${RECEIPT_IDS.undone}`, { heading: /1,000\.00/ });
    await expect(mainText(page, 'Undone').first()).toBeVisible();
    // The reference made for them is not one the member gave.
    await expect(main(page)).not.toContainText('COUNTER-');
  });

  test('says that nobody is known for money in suspense', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'receipts');
    await enterAdmin(page, `${PATH}/${RECEIPT_IDS.unknown}`, { heading: /7,500\.00/ });
    await expect(mainText(page, /^Nobody knows whose money/)).toBeVisible();
  });
});

test.describe('taking cash', () => {
  test('finds the member, shows what the cash pays and takes it once', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'receipts');
    await enterAdmin(page, '/payments/till', { heading: 'Front counter' });
    await link(page, 'Take cash').click();
    await field(page, 'Member number').fill('GF-999999');
    await field(page, 'Amount received (KES)').fill('4000');
    await button(page, 'Continue').click();
    await expect(mainText(page, 'No member you can view has this number.')).toBeVisible();
    await field(page, 'Member number').fill('GF-000004');
    await button(page, 'Continue').click();
    const pays = rowsOf(page, 'What it pays');
    // The fee, the shares that are due, what is left over and the total.
    await expect(pays).toHaveCount(5);
    await expect(pays.nth(2)).toContainText(/Ordinary shares.*3,000\.00.*3,000\.00/);
    await expect(pays.nth(3)).toContainText(/Left over.*500\.00/);
    // No name or number in the address.
    expect(page.url()).not.toContain('GF-');
    await button(page, /^Take KES\s4,000\.00$/).click();
    await expect(heading(page, /4,000\.00 received/)).toBeVisible();
    await expect(rowsOf(page, 'What it paid')).toHaveCount(5);
    await link(page, 'Next member').click();
    await expect(field(page, 'Member number')).toHaveValue('');
    await enterAdminTill(page);
    await expect(rowsOf(page, 'Cash in and out')).toHaveCount(8);
    await expect(main(page)).toContainText(/67,250\.50/);
  });

  test('changes the split, never above what was paid or what is taken', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'receipts');
    await enterAdmin(page, TAKE, { heading: 'Take cash' });
    await page.goto(daudiPays('4000'));
    await button(page, 'Change the split').click();
    const savers = field(page, 'This payment, Savers shares');
    await savers.fill('5000');
    await expect(mainText(page, 'Too much given')).toBeVisible();
    await button(page, /^Take KES/).click();
    await expect(mainText(page, 'This gives away more than the member paid.')).toBeVisible();
    await field(page, 'This payment, Bounced cheque fee').fill('');
    await field(page, 'This payment, Ordinary shares').fill('');
    await savers.fill('3500');
    await expect(rowsOf(page, 'What it pays').nth(4)).toContainText(/Left over.*500\.00/);
    await button(page, /^Take KES/).click();
    await expect(heading(page, /4,000\.00 received/)).toBeVisible();
    await expect(rowsOf(page, 'What it paid').nth(1)).toContainText(/3,500\.00/);
  });

  test('keeps what was typed when the deposit slip was used already', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'receipts');
    await enterAdmin(page, TAKE, { heading: 'Take cash' });
    await page.goto(daudiPays('100'));
    await field(page, 'Deposit slip number').fill('SLIP-4471');
    await button(page, /^Take KES/).click();
    await expect(mainText(page, 'Used at your till today already.')).toBeVisible();
    await expect(field(page, 'Deposit slip number')).toHaveValue('SLIP-4471');
  });

  test('explains an amount above the teller’s own limit', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'receipts');
    await enterAdmin(page, TAKE, { heading: 'Take cash' });
    await page.goto(daudiPays('600000'));
    await button(page, /^Take KES/).click();
    await expect(mainText(page, /^This is more than you may take/)).toBeVisible();
  });

  test('takes nothing once the till holds too much', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'receipts-over-limit');
    await enterAdmin(page, '/payments/till', { heading: 'Front counter' });
    await expect(link(page, 'Take cash')).toHaveCount(0);
    await page.goto(TAKE);
    await expect(mainText(page, /holds more than it may/)).toBeVisible();
  });

  test('leaves taking cash out for who may only look', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'receipts-view-only');
    await enterAdmin(page, '/payments/till', { heading: 'Front counter' });
    await expect(link(page, 'Take cash')).toHaveCount(0);
    await page.goto(TAKE);
    await expect(mainText(page, /^Your role doesn’t let you take cash/)).toBeVisible();
  });

  test('warns when part of it goes to a branch out of reach', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'receipts-own-branch');
    await enterAdmin(page, TAKE, { heading: 'Take cash' });
    await page.goto(`${TAKE}?member=${MEMBER_IDS.westlands}&amount=1000`);
    await expect(mainText(page, /^Part of this goes to another branch/)).toBeVisible();
    await expect(rowsOf(page, 'What it pays').nth(1)).toContainText('Kept at Westlands');
  });
});

/** Back to the till by its own page, once the context is chosen. */
async function enterAdminTill(page: Page) {
  await page.goto('/payments/till');
  await expect(heading(page, 'Front counter')).toBeVisible();
}

test.describe('accessibility', () => {
  const pages = [
    { name: 'the receipts', path: PATH, title: 'Receipts' },
    { name: 'a receipt', path: `${PATH}/${RECEIPT_IDS.daudi}`, title: /12,500\.00/ },
    { name: 'who pays', path: TAKE, title: 'Take cash' },
    { name: 'what it pays', path: daudiPays('4000'), title: 'Take cash' },
  ] as const;
  for (const { name, path, title } of pages) {
    for (const a11yCase of A11Y_CASES) {
      test(`has no serious or critical violations: ${name} (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await applyA11yCase(page, a11yCase);
        await authenticate(context, testInfo, 'receipts');
        await enterAdmin(page, path.replace(/\?.*/, ''), { heading: title });
        // Choosing the context drops the query of the address.
        if (path.includes('?')) {
          await page.goto(path);
          await expect(rowsOf(page, 'What it pays')).toHaveCount(5);
        }
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      });
    }
  }
});
