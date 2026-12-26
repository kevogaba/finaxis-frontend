import { expect, test, type Page } from '@playwright/test';
import { CHANGE_IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const QUEUE = '/members/changes';
const CHANGE = `/members/${MEMBER_IDS.recorded}/changes/${CHANGE_IDS.toDecide}`;
const main = (page: Page) => page.getByRole('main');
const table = (page: Page, name: string) => main(page).getByRole('table', { name });

test.describe('changes to a member', () => {
  test('approves a change from the queue, with its new number typed again', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-changes');
    await enterAdmin(page, QUEUE, { heading: 'Changes' });
    await expect(mainText(page, '3 changes')).toBeVisible();
    await expect(table(page, 'Changes').getByRole('row').nth(1)).toContainText('Achieng Sample');
    await main(page).getByRole('link', { name: 'Achieng Sample' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Achieng Sample' })).toBeVisible();
    await expect(table(page, 'Identity and contacts')).toContainText('****0199');
    await main(page).getByRole('button', { name: 'Approve' }).click();
    const dialog = page.getByRole('dialog', { name: 'Approve this change?' });
    const number = dialog.getByRole('textbox', { name: /Phone/ });
    await number.fill('0700000198');
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(dialog.getByText('This is not the number in the change.')).toBeVisible();
    await number.fill('0700000199');
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(dialog).toHaveCount(0);
    // The record has it at once.
    await expect(page.getByRole('heading', { level: 1, name: 'Achieng Otieno' })).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
  });

  test('keeps a member’s changes on their record, and points to the one that waits', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-changes');
    await enterAdmin(page, `/members/${MEMBER_IDS.recorded}`, { heading: 'Achieng Sample' });
    await expect(mainText(page, /waiting for a second person/)).toBeVisible();
    await page.getByRole('tab', { name: 'Changes 1 waiting' }).click();
    await expect(table(page, 'Changes').getByRole('row')).toHaveCount(4);
    await table(page, 'Changes')
      .getByRole('row', { name: /Rejected/ })
      .getByRole('link')
      .click();
    await expect(mainText(page, 'The member asked to keep Swahili.')).toBeVisible();
  });

  test('says which file is missing, and leaves approval out', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-changes');
    await enterAdmin(page, QUEUE, { heading: 'Changes' });
    await table(page, 'Changes').getByRole('row').nth(3).getByRole('link').click();
    await expect(mainText(page, /Needs a signing mandate/)).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Reject' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Reject this change?' });
    await dialog.getByRole('textbox', { name: /Reason/ }).fill('The mandate is not signed.');
    await dialog.getByRole('button', { name: 'Reject' }).click();
    await expect(mainText(page, 'The mandate is not signed.')).toBeVisible();
  });

  test('takes back one’s own change', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-changes');
    await enterAdmin(page, QUEUE, { heading: 'Changes' });
    await table(page, 'Changes').getByRole('row', { name: /You/ }).getByRole('link').click();
    await expect(table(page, 'Home branch')).toContainText('Westlands');
    await main(page).getByRole('button', { name: 'Withdraw change' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Withdraw this change?' });
    await dialog.getByRole('button', { name: 'Withdraw change' }).click();
    await expect(main(page).getByRole('button', { name: 'Withdraw change' })).toHaveCount(0);
    await page.goto(QUEUE);
    await selectMuiOption(page, 'Status', /Withdrawn/);
    await expect(mainText(page, '1 change')).toBeVisible();
  });

  test('names who proposed a change to somebody who can’t look people up', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-changes-names');
    await enterAdmin(page, QUEUE, { heading: 'Changes' });
    await expect(table(page, 'Changes').getByRole('row').nth(1)).toContainText('Second Checker');
    await page.goto(CHANGE);
    await expect(mainText(page, 'Second Checker')).toBeVisible();
  });

  test('downloads a file proposed with a change', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-changes');
    await enterAdmin(page, CHANGE, { heading: 'Achieng Sample' });
    const saved = page.waitForEvent('download');
    await table(page, 'Documents')
      .getByRole('button', { name: /^Download/ })
      .click();
    expect((await saved).suggestedFilename()).toBe('signed-form.png');
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious violations and no sideways scroll (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members-changes');
      await enterAdmin(page, QUEUE, { heading: 'Changes' });
      for (const [path, heading] of [
        [QUEUE, 'Changes'],
        [CHANGE, 'Achieng Sample'],
        [`/members/${MEMBER_IDS.recorded}/changes`, 'Achieng Sample'],
      ] as const) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
