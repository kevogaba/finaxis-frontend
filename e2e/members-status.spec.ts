import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  openHeaderMenu,
} from './support/admin';
import { authenticate } from './support/auth';

const QUEUE = '/members/changes/status';
const TABLE = 'Status changes';
const main = (page: Page) => page.getByRole('main');
const table = (page: Page) => main(page).getByRole('table', { name: TABLE });
const tabOf = (memberId: string) => `/members/${memberId}/status-changes`;

test.describe('suspending a member and bringing them back', () => {
  test('is decided from the queue by somebody else, then undone', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-status');
    await enterAdmin(page, '/members/changes', { heading: 'Changes' });
    await page.getByRole('tab', { name: TABLE }).click();
    await expect(mainText(page, '3 requests')).toBeVisible();
    await table(page).getByRole('link', { name: 'Achieng Sample' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Achieng Sample' })).toBeVisible();
    await expect(mainText(page, 'The credit committee found a forged payslip.')).toBeVisible();
    await main(page).getByRole('button', { name: 'Approve request' }).click();
    const dialog = page.getByRole('dialog', { name: 'Suspend this member?' });
    await dialog.getByRole('button', { name: 'Approve request' }).click();
    await expect(dialog).toBeHidden();
    await expect(main(page).getByText('Suspended', { exact: true })).toBeVisible();

    await main(page).getByRole('button', { name: 'Lift suspension' }).click();
    const ask = page.getByRole('dialog', { name: 'Ask to lift this suspension?' });
    await ask.getByRole('textbox', { name: /Reason/ }).fill('The payslip was real after all.');
    await ask.getByRole('button', { name: 'Send request' }).click();
    await expect(ask).toBeHidden();
    await expect(mainText(page, /You asked for this, so somebody else/)).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve request' })).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Withdraw request' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Withdraw request' }).click();
    await expect(main(page).getByRole('button', { name: 'Lift suspension' })).toBeVisible();
    await expect(table(page).getByRole('row')).toHaveCount(4);
  });

  test('is asked for from any tab of the record', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-status');
    await enterAdmin(page, `/members/${MEMBER_IDS.westlands}`, { heading: /./ });
    const name = await page.getByRole('heading', { level: 1 }).innerText();
    const menu = await openHeaderMenu(page, name);
    await menu.getByRole('menuitem', { name: 'Suspend member' }).click();
    const ask = page.getByRole('dialog', { name: 'Ask to suspend this member?' });
    await ask.getByRole('textbox', { name: /Reason/ }).fill('Fraud is suspected.');
    await ask.getByRole('button', { name: 'Send request' }).click();
    await expect(ask).toBeHidden();
    await expect(mainText(page, /A request to suspend this member is waiting/)).toBeVisible();
  });

  test('is refused with a reason, which is kept', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-status');
    await enterAdmin(page, tabOf(MEMBER_IDS.recorded), { heading: 'Achieng Sample' });
    await main(page).getByRole('button', { name: 'Reject request' }).click();
    const reject = page.getByRole('alertdialog');
    await reject.getByRole('textbox', { name: /Reason/ }).fill('The payslip was real.');
    await reject.getByRole('button', { name: 'Reject request' }).click();
    await expect(mainText(page, 'The payslip was real.')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Suspend member' })).toBeVisible();
  });

  test('is only read without the permissions', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-status-reader');
    await enterAdmin(page, tabOf(MEMBER_IDS.recorded), { heading: 'Achieng Sample' });
    await expect(table(page).getByRole('row')).toHaveCount(3);
    for (const name of ['Approve request', 'Reject request', 'Suspend member']) {
      await expect(main(page).getByRole('button', { name })).toHaveCount(0);
    }
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious violations and no sideways scroll (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members-status');
      await enterAdmin(page, QUEUE, { heading: 'Changes' });
      for (const path of [QUEUE, tabOf(MEMBER_IDS.recorded), tabOf(MEMBER_IDS.dormant)]) {
        await page.goto(path);
        await expect(table(page)).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          ),
          path,
        ).toBe(true);
      }
    });
  }
});
