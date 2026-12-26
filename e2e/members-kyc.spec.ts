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
import { authenticate, selectMuiOption } from './support/auth';

const QUEUE = '/members/kyc-reviews';
const TAB = `/members/${MEMBER_IDS.recorded}/kyc-reviews`;
const main = (page: Page) => page.getByRole('main');
const table = (page: Page) => main(page).getByRole('table', { name: 'KYC reviews' });

test.describe('KYC reviews', () => {
  test('finds an overdue review, and submits it for somebody else to approve', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-kyc');
    await enterAdmin(page, QUEUE, { heading: 'KYC reviews' });
    await expect(mainText(page, '4 reviews')).toBeVisible();
    await selectMuiOption(page, 'Overdue', /^Overdue/);
    await expect(mainText(page, '1 review')).toBeVisible();
    await table(page).getByRole('link', { name: 'Achieng Sample' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Achieng Sample' })).toBeVisible();
    await expect(mainText(page, /The scan of the ID is blurred\./)).toBeVisible();
    await main(page).getByRole('button', { name: 'Submit review' }).click();
    const dialog = page.getByRole('dialog', { name: 'Submit this review?' });
    await dialog.getByRole('button', { name: 'Submit review' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(mainText(page, /somebody else has to approve it/)).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve review' })).toHaveCount(0);
    await expect(main(page).getByRole('button', { name: 'Withdraw review' })).toBeVisible();
    // The other tabs keep the record's own actions.
    await page.getByRole('tab', { name: 'Overview' }).click();
    await expect(main(page).getByRole('heading', { name: 'Standing' })).toBeVisible();
    await expect(
      main(page).getByRole('region', { name: 'Standing' }).getByText('Can guarantee a loan'),
    ).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Withdraw review' })).toHaveCount(0);
  });

  test('approves somebody else’s review, which dates the next one', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-kyc');
    await enterAdmin(page, QUEUE, { heading: 'KYC reviews' });
    await table(page).getByRole('link', { name: 'baraka Sample' }).click();
    await main(page).getByRole('button', { name: 'Approve review' }).click();
    const dialog = page.getByRole('dialog', { name: 'Approve this review?' });
    await dialog.getByRole('button', { name: 'Approve review' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(table(page).getByRole('row').nth(1)).toContainText('7 Sep 2028');
    await expect(table(page).getByRole('row').nth(2)).toContainText('Nothing had changed');
  });

  test('returns a review with what has to be corrected', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-kyc');
    await enterAdmin(page, QUEUE, { heading: 'KYC reviews' });
    await table(page).getByRole('link', { name: 'baraka Sample' }).click();
    await main(page).getByRole('button', { name: 'Return review' }).click();
    const dialog = page.getByRole('dialog', { name: 'Return this review?' });
    await dialog
      .getByRole('textbox', { name: /What has to be corrected/ })
      .fill('The photo is of somebody else.');
    await dialog.getByRole('button', { name: 'Return review' }).click();
    await expect(mainText(page, /The photo is of somebody else\./)).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Submit review' })).toBeVisible();
  });

  test('says what limits a member on their overview', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-kyc');
    await enterAdmin(page, `/members/${MEMBER_IDS.recorded}`, { heading: 'Achieng Sample' });
    await expect(mainText(page, /Their KYC is out of date/)).toBeVisible();
    await page.goto(`/members/${MEMBER_IDS.exited}`);
    await expect(mainText(page, 'The member is not active.')).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious violations and no sideways scroll (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members-kyc');
      await enterAdmin(page, QUEUE, { heading: 'KYC reviews' });
      for (const [path, heading] of [
        [QUEUE, 'KYC reviews'],
        [TAB, 'Achieng Sample'],
        [`/members/${MEMBER_IDS.recorded}`, 'Achieng Sample'],
      ] as const) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
