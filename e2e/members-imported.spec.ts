import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const IMPORTED = '/members/1e000000-0000-4000-8000-000000000002';
const main = (page: Page) => page.getByRole('main');
const rowOf = (page: Page, table: string, text: string) =>
  main(page).getByRole('table', { name: table }).getByRole('row').filter({ hasText: text });

test.describe('members an import brought in', () => {
  test('checks their number before their KYC review is approved', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-imported');
    await enterAdmin(page, `${IMPORTED}/kyc-reviews`, { heading: 'baraka Sample' });
    const dialog = page.getByRole('dialog');
    await main(page).getByRole('button', { name: 'Approve review' }).click();
    await dialog.getByRole('button', { name: 'Approve review' }).click();
    await expect(dialog.getByText(/The national ID is not verified yet/i)).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await page.getByRole('tab', { name: 'Identity and contacts' }).click();
    await expect(mainText(page, /This member was imported/)).toBeVisible();
    await main(page).getByRole('button', { name: 'Check National ID' }).click();
    await dialog.getByRole('textbox', { name: 'Number on the document' }).fill('11234562');
    await dialog.getByRole('button', { name: 'Record check' }).click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, 'Identity and contacts', 'National ID')).toContainText('Verified');
    await expect(mainText(page, /This member was imported/)).toHaveCount(0);

    await page.getByRole('tab', { name: 'KYC reviews' }).click();
    await main(page).getByRole('button', { name: 'Approve review' }).click();
    await dialog.getByRole('button', { name: 'Approve review' }).click();
    await expect(dialog).toHaveCount(0);

    await page.getByRole('tab', { name: 'History' }).click();
    await expect(rowOf(page, 'History', 'Imported')).toHaveCount(1);
    await page.getByRole('tab', { name: 'Consent' }).click();
    await expect(rowOf(page, 'Consent now', 'Given on 3 Feb 2019')).toHaveCount(1);
  });

  const own = `/members/${MEMBER_IDS.dormant}/identity`;

  test('leaves a member you imported to somebody else', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-imported');
    await enterAdmin(page, own, { heading: 'Wanjiru Example' });
    await expect(mainText(page, /You imported this member, so somebody else/)).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Check National ID' })).toHaveCount(0);
  });

  test('lets them check their own where the institution allows it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-imported-alone');
    await enterAdmin(page, own, { heading: 'Wanjiru Example' });
    await expect(main(page).getByRole('button', { name: 'Check National ID' })).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious violations and no sideways scroll (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members-imported');
      await enterAdmin(page, `${IMPORTED}/identity`, { heading: 'baraka Sample' });
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
