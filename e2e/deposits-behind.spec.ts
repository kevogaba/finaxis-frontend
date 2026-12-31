import { expect, test, type Page } from '@playwright/test';
import { DEPOSIT_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const LIST = '/deposits/behind';
const HEADING = { heading: 'Behind on deposits' };
const PRODUCT = `/deposits/products/savings/${DEPOSIT_IDS.ordinary}/daily-interest`;
const main = (page: Page) => page.getByRole('main');
const table = (page: Page, name: string) => main(page).getByRole('table', { name, exact: true });
const behind = (page: Page) => table(page, 'Members behind on deposits');

test.describe('members behind on deposits', () => {
  test('lists who is behind, since when, and narrows to a branch', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'deposits-behind');
    await enterAdmin(page, LIST, HEADING);
    await expect(behind(page).getByRole('row')).toHaveCount(4);
    const first = behind(page).getByRole('row').nth(1);
    await expect(first).toContainText(/Esther Sample.*July 2026.*KES\s6,000\.00.*KES\s9,000\.00/);

    await main(page).getByRole('combobox', { name: 'Branch' }).click();
    await page.getByRole('option', { name: 'Westlands Branch' }).click();
    await expect(behind(page).getByRole('row')).toHaveCount(2);
    await expect(behind(page)).toContainText('Pendo Sample');
  });

  test('goes on where the last page ended', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposits-behind');
    await enterAdmin(page, LIST, HEADING);
    await page.goto(`${LIST}?cursor=nonsense`);
    await expect(mainText(page, /no longer valid, so the first page is shown/)).toBeVisible();
  });

  test('says when nobody is behind', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'deposit-instructions');
    await enterAdmin(page, LIST, HEADING);
    await expect(mainText(page, 'Nobody is behind')).toBeVisible();
  });
});

test('a savings product shows what it earned each day', async ({ context, page }, testInfo) => {
  await authenticate(context, testInfo, 'deposits-behind');
  await enterAdmin(page, PRODUCT, { heading: 'Everyday savings' });
  const days = table(page, 'Daily interest');
  await expect(days.getByRole('row')).toHaveCount(4);
  await expect(days.getByRole('row').nth(1)).toContainText(/962.*KES\s4,118\.20.*Recorded/);
  await expect(days.getByRole('row').nth(3)).toContainText('Waiting to be paid');
  await expect(days.getByRole('link')).toHaveCount(2);
});

test.describe('behind on deposits: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'deposits-behind');
      await applyA11yCase(page, a11yCase);
      await enterAdmin(page, LIST, HEADING);
      await expect(behind(page)).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(PRODUCT);
      await expect(table(page, 'Daily interest')).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
