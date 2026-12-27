import { expect, test, type Page } from '@playwright/test';
import { BYLAW_IDS, CHANGE_IDS, EMPLOYER_IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import { enterAdmin, mainText } from './support/admin';
import { authenticate } from './support/auth';

const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

/** The society turned the second person off, so who asked decides too (platform ADR 0066). */
test.describe('one person on both sides', () => {
  test('approves an employer they proposed, without access to settings', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'employers-alone');
    await enterAdmin(page, `/members/employers/${EMPLOYER_IDS.transport}`, {
      heading: 'Example Transport',
    });
    await expect(mainText(page, /someone else must approve/)).toHaveCount(0);
    // They can still take it back.
    await button(page, 'More actions for Example Transport').click();
    await expect(page.getByRole('menuitem', { name: 'Withdraw' })).toBeVisible();
    await page.keyboard.press('Escape');
    await button(page, 'Approve').click();
    await dialog(page).getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(button(page, 'Reactivate')).toBeVisible();
  });

  test('approves by-laws they proposed', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'bylaws-alone');
    await enterAdmin(page, `/admin/bylaws/${BYLAW_IDS.pending}`, { heading: 'Version 4' });
    await button(page, 'Approve').click();
    await dialog(page).getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(button(page, 'Approve')).toHaveCount(0);
  });

  test('checks an application they submitted, and may send it back', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-queue-alone');
    await enterAdmin(page, `/members/${MEMBER_IDS.ownSubmitted}`, { heading: 'Zawadi Applicant' });
    await main(page).getByRole('link', { name: 'Check identity numbers' }).click();
    await expect(page).toHaveURL(/\/identity$/);
    await expect(button(page, 'Check National ID')).toBeVisible();
  });

  test('approves a change they proposed', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-changes-alone');
    await enterAdmin(
      page,
      `/members/${MEMBER_IDS.recorded.replace(/1$/, '2')}/changes/${CHANGE_IDS.own}`,
      {
        heading: 'baraka Sample',
      },
    );
    await expect(mainText(page, /somebody else has to approve/)).toHaveCount(0);
    await button(page, 'Approve').click();
    await dialog(page).getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(button(page, 'Approve')).toHaveCount(0);
  });

  test('approves a KYC review they submitted', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-kyc-alone');
    await enterAdmin(page, `/members/${MEMBER_IDS.recorded}/kyc-reviews`, {
      heading: 'Achieng Sample',
    });
    await button(page, 'Submit review').click();
    await dialog(page).getByRole('button', { name: 'Submit review' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await button(page, 'Approve review').click();
    await dialog(page).getByRole('button', { name: 'Approve review' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(button(page, 'Approve review')).toHaveCount(0);
  });
});
