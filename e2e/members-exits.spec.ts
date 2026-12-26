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
import { authenticate, selectMuiOption } from './support/auth';

const DEAD = '1e000000-0000-4000-8000-000000000003';
const main = (page: Page) => page.getByRole('main');
const exitsOf = (memberId: string) => `/members/${memberId}/exits`;
const button = (page: Page, name: string) => main(page).getByRole('button', { name });

test.describe('a member who leaves', () => {
  test('by choice: the notice is counted, and can be withdrawn at once', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-exits');
    await enterAdmin(page, `/members/${MEMBER_IDS.recorded}`, { heading: 'Achieng Sample' });
    const menu = await openHeaderMenu(page, 'Achieng Sample');
    await menu.getByRole('menuitem', { name: 'Record an exit' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Record an exit' })).toBeVisible();
    await button(page, 'Record exit').click();
    await expect(mainText(page, 'Choose why they leave.')).toBeVisible();
    await selectMuiOption(page, 'Why they leave', /Leaving by choice/);
    await main(page).getByLabel('Notice given on').fill('2026-09-08');
    await button(page, 'Record exit').click();
    await expect(mainText(page, /Enter a day from when they became a member/)).toBeVisible();
    await main(page).getByLabel('Notice given on').fill('2026-09-01');
    await button(page, 'Record exit').click();

    await expect(page).toHaveURL(exitsOf(MEMBER_IDS.recorded));
    await expect(mainText(page, '31 Oct 2026 (in 54 days)')).toBeVisible();
    await expect(mainText(page, /This member is leaving. The exit takes effect/)).toBeVisible();
    await button(page, 'Withdraw exit').click();
    const dialog = page.getByRole('alertdialog', { name: 'Withdraw this exit?' });
    await expect(dialog.getByText(/active again at once/)).toBeVisible();
    await dialog.getByRole('textbox', { name: /Reason/ }).fill('They changed their mind.');
    await dialog.getByRole('button', { name: 'Withdraw exit' }).click();
    await expect(dialog).toBeHidden();
    await expect(mainText(page, 'They changed their mind.')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Record an exit' })).toBeVisible();
  });

  test('by death: takes the record of it', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-exits');
    await enterAdmin(page, exitsOf(DEAD), { heading: /./ });
    await expect(mainText(page, /somebody else has to decide/)).toBeVisible();
    await expect(mainText(page, /can’t be completed without it/)).toBeVisible();
    await main(page).getByRole('link', { name: 'Add record' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Record of the death' }),
    ).toBeVisible();
    await main(page)
      .locator('input[type="file"]')
      .setInputFiles({
        name: 'record.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4'),
      });
    await button(page, 'Save file').click();
    await expect(page).toHaveURL(exitsOf(DEAD));
    await expect(button(page, 'Download record of the death')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Replace record' })).toBeVisible();
  });

  test('by expulsion: a withdrawal is decided by somebody else', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-exits');
    await enterAdmin(page, exitsOf(MEMBER_IDS.dormant), { heading: 'Wanjiru Example' });
    const asked = main(page).getByRole('table', { name: 'Requests to withdraw it' });
    await expect(asked.getByRole('row')).toHaveCount(3);
    await button(page, 'Reject withdrawal').click();
    const reject = page.getByRole('alertdialog');
    await reject.getByRole('textbox', { name: /Reason/ }).fill('One loan is still open.');
    await reject.getByRole('button', { name: 'Reject withdrawal' }).click();
    await expect(reject).toBeHidden();
    await expect(asked.getByText('One loan is still open.')).toBeVisible();

    await main(page).getByRole('link', { name: 'Change reference' }).click();
    await main(page)
      .getByLabel(/Resolution reference/)
      .fill('BR/2026/14b');
    await button(page, 'Save reference').click();
    await expect(page).toHaveURL(exitsOf(MEMBER_IDS.dormant));
    await expect(
      main(page).getByRole('definition').filter({ hasText: 'BR/2026/14b' }),
    ).toBeVisible();
  });

  test('for good: found in the list, and completed by a second person', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-exits');
    await enterAdmin(page, '/members/exits', { heading: 'Exits' });
    await expect(mainText(page, '6 exits')).toBeVisible();
    const rows = main(page).getByRole('table', { name: 'Exits' }).getByRole('row');
    await expect(rows.nth(1)).toContainText('Wanjiru Example');
    await expect(rows.nth(1)).toContainText('Withdrawal waiting');
    await expect(rows.nth(6)).toContainText('in 32 days');
    await selectMuiOption(page, 'Why they leave', /^Died$/);
    await expect(mainText(page, '2 exits')).toBeVisible();
    await main(page).getByRole('link', { name: 'Farida Sample' }).click();

    await expect(mainText(page, /This exit can be completed/)).toBeVisible();
    await button(page, 'Complete exit').click();
    const dialog = page.getByRole('alertdialog', { name: 'Complete this exit?' });
    await dialog.getByRole('button', { name: 'Complete exit' }).click();
    await expect(dialog).toBeHidden();
    await expect(main(page).getByRole('heading', { name: 'Nominees to call' })).toBeVisible();
    await expect(mainText(page, 'P.O. Box 12, Kisumu')).toBeVisible();
    await expect(button(page, 'Complete exit')).toHaveCount(0);

    await page.goto('/members/exits?status=COMPLETED');
    await expect(main(page).getByRole('link', { name: 'Farida Sample' })).toBeVisible();
  });

  test('is not completed by who recorded it, or before the notice ends', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-exits');
    await enterAdmin(page, exitsOf(MEMBER_IDS.esther), { heading: 'Esther Sample' });
    await expect(
      mainText(page, 'You recorded this exit, so somebody else has to complete it.'),
    ).toBeVisible();
    await expect(button(page, 'Complete exit')).toHaveCount(0);
    await page.goto(exitsOf(MEMBER_IDS.exiting));
    await expect(mainText(page, /The notice has to end. It runs until 9 Oct 2026/)).toBeVisible();
    await expect(mainText(page, 'The signed exit form has to be added.')).toBeVisible();
    await expect(button(page, 'Complete exit')).toHaveCount(0);
  });

  test('is only read without the permissions', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-exits-reader');
    await enterAdmin(page, exitsOf(MEMBER_IDS.exiting), { heading: 'Nuru Example' });
    await expect(mainText(page, '9 Oct 2026 (in 32 days)')).toBeVisible();
    await expect(button(page, 'Withdraw exit')).toHaveCount(0);
    await expect(main(page).getByRole('link', { name: 'Add signed form' })).toHaveCount(0);
    await page.goto(`${exitsOf(MEMBER_IDS.recorded)}/new`);
    await expect(mainText(page, "An exit can't be recorded here")).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious violations and no sideways scroll (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members-exits');
      await enterAdmin(page, exitsOf(MEMBER_IDS.dormant), { heading: 'Wanjiru Example' });
      for (const [path, heading] of [
        [exitsOf(MEMBER_IDS.dormant), 'Wanjiru Example'],
        ['/members/exits', 'Exits'],
        [`${exitsOf(MEMBER_IDS.recorded)}/new`, 'Record an exit'],
        [`${exitsOf(DEAD)}/evidence/death-record`, 'Record of the death'],
      ] as const) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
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
