import { expect, test, type Page } from '@playwright/test';
import { LOAN_ACCOUNT_IDS, WAIVER_IDS } from './fake-api/scenarios.mts';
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
const waiver = (id: string) => `/loans/waivers/${id}`;
const main = (page: Page) => page.getByRole('main');
const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const link = (page: Page, name: string | RegExp) => main(page).getByRole('link', { name });
const field = (page: Page, name: string | RegExp) => main(page).getByRole('textbox', { name });

test.describe('waivers and approvals of loans', () => {
  test('asks to waive a part, which then waits', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-waivers');
    await enterAdmin(page, loan(LOAN_ACCOUNT_IDS.late), { heading: /^L-/ });
    await main(page).getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Ask for a waiver' }).click();
    await expect(h1(page)).toHaveText('Ask for a waiver');
    // Somebody asked about the penalties already, so only the interest can be asked for.
    await expect(main(page).getByText('Penalties')).toHaveCount(0);
    await field(page, /^How much/).fill('9000000');
    await field(page, 'Why').fill('In hospital for the whole of July');
    await button(page, 'Ask for approval').click();
    await expect(field(page, /^How much/)).toHaveAttribute('aria-invalid', 'true');
    await field(page, /^How much/).fill('25');
    await button(page, 'Ask for approval').click();

    await expect(h1(page)).toHaveText(/^Interest, KES\s25\.00$/);
    await expect(button(page, 'Withdraw')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await link(page, 'Back to the loan').click();
    await expect(main(page).getByRole('tab', { name: 'Waivers' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(main(page).getByRole('row')).toHaveCount(4);
  });

  test('approves from the one list, and the member owes less', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-waivers');
    await enterAdmin(page, '/loans/approvals', { heading: 'Approvals' });
    await expect(mainText(page, 'New rules for a product').first()).toBeVisible();
    await main(page)
      .getByRole('link', { name: /^Waiver: penalties/ })
      .click();
    await expect(h1(page)).toHaveText(/^Penalties, KES\s400\.00$/);
    await expect(mainText(page, 'Penalties left to pay')).toBeVisible();
    await button(page, 'Approve').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
    await expect(mainText(page, 'Approved').first()).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await page.goto(`${loan(LOAN_ACCOUNT_IDS.late)}/history`);
    await expect(mainText(page, 'Waived').first()).toBeVisible();
  });

  test('says when the amount is above the limit of who approves', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-waivers-low-limit');
    await enterAdmin(page, waiver(WAIVER_IDS.penalties), { heading: /^Penalties/ });
    await button(page, 'Approve').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(dialog.getByRole('alert')).toContainText('above what you may waive');
  });

  test('asks for the branch of the loan before it is approved', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-waivers');
    await enterAdmin(page, waiver(WAIVER_IDS.westlands), { heading: /^Interest/ });
    await expect(mainText(page, /^To approve it, select Westlands/)).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);
    await expect(button(page, 'Reject')).toBeVisible();
  });

  test('offers no waiver to who may not ask for one', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-accounts');
    await enterAdmin(page, `${loan(LOAN_ACCOUNT_IDS.late)}/waivers`, { heading: /^L-/ });
    await expect(mainText(page, 'No waivers')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'More actions' })).toHaveCount(0);
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious accessibility problem (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'loan-waivers');
      await enterAdmin(page, waiver(WAIVER_IDS.penalties), { heading: /^Penalties/ });
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      for (const [path, heading] of [
        [`${loan(LOAN_ACCOUNT_IDS.late)}/waive`, 'Ask for a waiver'],
        [`${loan(LOAN_ACCOUNT_IDS.late)}/waivers`, /^L-/],
        ['/loans/approvals', 'Approvals'],
      ] as const) {
        await page.goto(path);
        await expect(h1(page)).toHaveText(heading);
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
