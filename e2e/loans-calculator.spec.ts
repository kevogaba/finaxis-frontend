import { expect, test, type Page } from '@playwright/test';
import { LOAN_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate, expectHydrated } from './support/auth';

const PATH = '/loans/calculator';
const main = (page: Page) => page.getByRole('main');
const ASKED = `${PATH}?product=${LOAN_IDS.normal}&amount=100000&instalments=12`;

/** Choosing an institution drops an address's question, so it is asked once inside. */
async function ask(page: Page, question: string) {
  await enterAdmin(page, PATH, { heading: 'Calculator' });
  await page.goto(question);
  await expectHydrated(main(page).getByRole('button', { name: 'Work it out' }));
}

test.describe('the loan calculator', () => {
  test('works a loan out, and keeps the question in the address', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loans');
    await enterAdmin(page, `/loans/products/${LOAN_IDS.normal}`, { heading: 'Normal loan' });
    await main(page).getByRole('link', { name: 'Calculator' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Calculator' })).toBeVisible();
    await expect(main(page).getByRole('combobox', { name: 'Product' })).toHaveValue(/Normal loan/);
    await expect(mainText(page, 'From 3 to 36.')).toBeVisible();

    await main(page)
      .getByRole('textbox', { name: /Amount/ })
      .fill('100000');
    await main(page).getByRole('textbox', { name: 'Instalments' }).fill('12');
    await main(page).getByRole('button', { name: 'Work it out' }).click();
    await expect(mainText(page, 'What it would cost')).toBeVisible();
    await expect(mainText(page, 'Each month')).toBeVisible();
    // 1% and 0.5% of 100,000 are kept back.
    await expect(mainText(page, /98,500\.00/)).toBeVisible();
    await expect(main(page).getByRole('table', { name: 'Payments' }).getByRole('row')).toHaveCount(
      13,
    );
    await expect(main(page).getByRole('table', { name: 'Charges' })).toContainText(
      'Kept back from the payout',
    );
    expect(new URL(page.url()).searchParams.get('amount')).toBe('100000');
  });

  test('says beside the field what the product doesn’t lend', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loans');
    await ask(page, ASKED.replace('100000', '600000'));
    await expect(mainText(page, /This amount can't be worked out/)).toBeVisible();
    await main(page)
      .getByRole('textbox', { name: /Amount/ })
      .fill('50000');
    await main(page).getByRole('textbox', { name: 'Instalments' }).fill('48');
    await main(page).getByRole('button', { name: 'Work it out' }).click();
    await expect(mainText(page, /This product has no such loan/)).toBeVisible();
    await expect(main(page).getByRole('table')).toHaveCount(0);
  });

  test('prints the figures alone, and names nobody', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loans');
    await page.addInitScript(() => {
      window.print = () => {
        document.body.dataset.printed =
          document.querySelector('[data-print-sheet]')?.textContent ?? '';
      };
    });
    await ask(page, ASKED);
    await main(page).getByRole('button', { name: 'Print' }).click();
    await expect(page.locator('body')).toHaveAttribute(
      'data-printed',
      /Greenfield SACCO.*Normal loan.*no promise to the member/,
    );
    // `print()` can return before the paper is made, so the sheet waits for the browser to say so.
    const sheet = page.locator('[data-print-sheet]');
    await expect(sheet).toHaveCount(1);
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await expect(sheet).toHaveCount(0);
  });

  test('shows an approver what the new rules come to', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loans-pending');
    await enterAdmin(page, `/loans/products/${LOAN_IDS.normal}/rules/${LOAN_IDS.normalPending}`, {
      heading: 'Version 3',
    });
    const example = main(page).getByRole('table', { name: 'An example' });
    await expect(example.getByRole('row')).toHaveCount(6);
    await expect(example).toContainText('Interest in all');
  });

  test('has nothing to work out before any rules are in force', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loans-empty');
    await enterAdmin(page, PATH, { heading: 'Calculator' });
    await expect(mainText(page, 'No loan to work out')).toBeVisible();
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`the calculator has no serious accessibility violation (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'loans');
    await ask(page, ASKED);
    await expect(mainText(page, 'What it would cost')).toBeVisible();
    await expectA11yCaseApplied(page, a11yCase);
    await expectNoSeriousOrCriticalViolations(page);
  });
}
