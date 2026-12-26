import { expect, test, type Page } from '@playwright/test';
import { SWITCH_REQUEST_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  statusChip,
} from './support/admin';
import { authenticate } from './support/auth';

const IMPORT = 'Require a second person to decide on a member import';
const STATUS = "Require a second person to change a member's status";
const SWITCHES = '/admin/settings/approvals';
const REQUESTS = '/admin/settings/requests';
const main = (page: Page) => page.getByRole('main');
const rowOf = (page: Page, name: string) => main(page).getByRole('group', { name, exact: true });

test.describe('turning a second-person check off', () => {
  test('sends a request, and leaves the check on', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'switch-requests');
    await enterAdmin(page, SWITCHES, { heading: 'Settings' });
    await rowOf(page, IMPORT).getByRole('switch').click();
    const dialog = page.getByRole('dialog', { name: 'Ask to turn this check off?' });
    await dialog.getByRole('textbox', { name: /Reason/ }).fill('One officer does imports.');
    await dialog.getByRole('button', { name: 'Send request' }).click();
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, IMPORT).getByRole('switch')).toHaveCount(0);
    // The switch that opened the dialog is gone, so focus goes on to what replaced it.
    await expect(rowOf(page, IMPORT).getByRole('link')).toBeFocused();
    await expect(rowOf(page, IMPORT).getByText('On', { exact: true })).toBeVisible();

    await rowOf(page, IMPORT).getByRole('link').click();
    await expect(page.getByRole('heading', { level: 1, name: IMPORT })).toBeVisible();
    await expect(mainText(page, 'One officer does imports.')).toBeVisible();
    await expect(mainText(page, /somebody else has to decide/)).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);

    await main(page).getByRole('button', { name: 'Withdraw request' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Withdraw request' }).click();
    await expect(statusChip(page, 'Withdrawn')).toBeVisible();
  });

  test('is decided by somebody else, and undone at once', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'switch-requests');
    await enterAdmin(page, REQUESTS, { heading: 'Settings' });
    await main(page).getByRole('link', { name: STATUS }).click();
    await expect(page.getByRole('heading', { level: 1, name: STATUS })).toBeVisible();
    await main(page).getByRole('button', { name: 'Approve' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
    await expect(statusChip(page, 'Approved')).toBeVisible();

    await page.goto(SWITCHES);
    await expect(rowOf(page, STATUS).getByText('Off', { exact: true })).toBeVisible();
    await rowOf(page, STATUS).getByRole('switch').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Turn on' }).click();
    await expect(rowOf(page, STATUS).getByText('On', { exact: true })).toBeVisible();
  });

  test('is rejected with a reason, which the request keeps', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'switch-requests');
    await enterAdmin(page, `${REQUESTS}/${SWITCH_REQUEST_IDS.stale}`, {
      heading: "Require a second person to complete a member's exit",
    });
    const dialog = page.getByRole('dialog');
    await main(page).getByRole('button', { name: 'Approve' }).click();
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(dialog.getByText(/Reject it, and have it asked for again/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await main(page).getByRole('button', { name: 'Reject' }).click();
    const reject = page.getByRole('alertdialog');
    await reject.getByRole('textbox', { name: /Reason/ }).fill('They changed jobs.');
    await reject.getByRole('button', { name: 'Reject' }).click();
    await expect(statusChip(page, 'Rejected')).toBeVisible();
    await expect(mainText(page, 'They changed jobs.')).toBeVisible();
  });

  test('is only read without the permission', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'switch-requests-reader');
    await enterAdmin(page, SWITCHES, { heading: 'Settings' });
    await expect(rowOf(page, IMPORT).getByText('On', { exact: true })).toBeVisible();
    await expect(rowOf(page, IMPORT).getByRole('switch')).toHaveCount(0);
    await page.goto(`${REQUESTS}/${SWITCH_REQUEST_IDS.toDecide}`);
    await expect(page.getByRole('heading', { level: 1, name: STATUS })).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious violations and no sideways scroll (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'switch-requests');
      await enterAdmin(page, SWITCHES, { heading: 'Settings' });
      for (const path of [SWITCHES, REQUESTS, `${REQUESTS}/${SWITCH_REQUEST_IDS.own}`]) {
        await page.goto(path);
        await expect(
          path === REQUESTS
            ? main(page).getByRole('table', { name: 'Requests' })
            : main(page)
                .getByText(/second person/i)
                .first(),
        ).toBeVisible();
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
