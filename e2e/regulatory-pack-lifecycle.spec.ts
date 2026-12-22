import { expect, test, type Page } from '@playwright/test';
import { enterAdmin, expectNoSeriousOrCriticalViolations, mainText } from './support/admin';
import { authenticate } from './support/auth';

const PATH = '/platform-admin/regulatory-packs';
const TIER3B = '18000000-0000-4000-8000-000000000002';
const NWDT = '18000000-0000-4000-8000-000000000004';
const NWDT_PENDING = `${PATH}/${NWDT}/versions/18100000-0000-4000-8000-000000000403`;

const enter = (page: Page, path: string, heading: string) =>
  enterAdmin(page, path, { heading, organisation: /Platform/, branch: null });

/** Proposes a version from TIER3B's propose form and waits for its record. */
async function proposeOnTier3b(page: Page, summary: string) {
  await enter(page, `${PATH}/${TIER3B}/versions/new`, 'Propose a version');
  const main = page.getByRole('main');
  await main.getByLabel(/Takes effect on/).fill('2027-07-01');
  await main.getByLabel(/Change summary/).fill(summary);
  await main.getByRole('button', { name: 'Propose version' }).click();
  await expect(page).toHaveURL(/\/versions\/[0-9a-f-]{36}$/);
}

test.describe('platform regulatory pack lifecycle (#513, ADR 0060 W1)', () => {
  test('an author proposes a version from the pack, and it opens as a draft', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-pack-author');
    await enter(page, `${PATH}/${TIER3B}/versions/new`, 'Propose a version');

    const main = page.getByRole('main');
    await main.getByLabel(/Takes effect on/).fill('2027-07-01');
    await main.getByLabel(/Change summary/).fill('Liquidity ratio update for 2027');
    await main.getByRole('button', { name: 'Propose version' }).click();

    await expect(page).toHaveURL(/\/versions\/[0-9a-f-]{36}$/);
    await expect(
      main.getByRole('button', { name: /Submit for approval version \d+ of/ }),
    ).toBeVisible();
    await expect(mainText(page, 'Liquidity ratio update for 2027')).toBeVisible();
  });

  test('the propose form has no serious or critical accessibility violations', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-pack-author');
    await enter(page, `${PATH}/${TIER3B}/versions/new`, 'Propose a version');

    await expectNoSeriousOrCriticalViolations(page);
  });

  test('a checker approves a pending version, and it is shown as approved', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-pack-checker');
    await enter(page, NWDT_PENDING, 'Version 3');

    const main = page.getByRole('main');
    await main.getByRole('button', { name: /Approve version 3 of/ }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Approve version 3?')).toBeVisible();
    await dialog.getByRole('button', { name: 'Approve', exact: true }).click();

    // The outcome is a transient toast, outside `main`: found by its alert role and its text.
    await expect(page.getByRole('alert').filter({ hasText: 'Version approved' })).toBeVisible();
    await expect(main.getByRole('button', { name: /Approve version 3 of/ })).toHaveCount(0);
  });

  test('an author amends a draft, and the edited citation is shown on its record', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-pack-author');
    await proposeOnTier3b(page, 'Draft to amend');

    const main = page.getByRole('main');
    await main.getByRole('link', { name: /^Edit version \d+ of/ }).click();
    await expect(page).toHaveURL(/\/versions\/[0-9a-f-]{36}\/edit$/);

    await page
      .getByRole('main')
      .getByLabel(/Source citation, parameter 1/)
      .fill('GN 675 of 2019, reg 46(2)');
    await page.getByRole('main').getByRole('button', { name: 'Save changes' }).click();

    await expect(page).toHaveURL(/\/versions\/[0-9a-f-]{36}$/);
    // The Parameters table is the record's last table; the changes table also names the citation.
    await expect(
      page.getByRole('main').getByRole('table').last().getByText('GN 675 of 2019, reg 46(2)'),
    ).toBeVisible();
  });

  test('an author submits a draft, and it is awaiting approval', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-pack-author');
    await proposeOnTier3b(page, 'Draft to submit');

    const main = page.getByRole('main');
    await main.getByRole('button', { name: /^Submit for approval version \d+ of/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(/^Submit version \d+ for approval\?$/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Submit for approval', exact: true }).click();

    await expect(page.getByRole('alert').filter({ hasText: 'Version submitted' })).toBeVisible();
    await expect(mainText(page, 'Awaiting approval')).toBeVisible();
    await expect(main.getByRole('button', { name: /^Submit for approval version/ })).toHaveCount(0);
  });

  test('an author withdraws a draft with a reason, and it is shown as withdrawn', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-pack-author');
    await proposeOnTier3b(page, 'Draft to withdraw');

    const main = page.getByRole('main');
    await main.getByRole('button', { name: /^Withdraw version \d+ of/ }).click();
    const dialog = page.getByRole('alertdialog');
    await dialog
      .getByRole('textbox', { name: /Reason for withdrawing/ })
      .fill('Wrong effective date');
    await dialog.getByRole('button', { name: 'Withdraw', exact: true }).click();

    await expect(page.getByRole('alert').filter({ hasText: 'Version withdrawn' })).toBeVisible();
    await expect(mainText(page, 'Withdrawn')).toBeVisible();
  });

  test('a checker rejects a pending version with a reason, and it is shown as rejected', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-pack-checker');
    await enter(page, NWDT_PENDING, 'Version 3');

    const main = page.getByRole('main');
    await main.getByRole('button', { name: /^Reject version 3 of/ }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog.getByText('Reject version 3?')).toBeVisible();
    await dialog.getByRole('textbox', { name: /Reason/ }).fill('The licence class does not match');
    await dialog.getByRole('button', { name: 'Reject', exact: true }).click();

    await expect(page.getByRole('alert').filter({ hasText: 'Version rejected' })).toBeVisible();
    await expect(mainText(page, 'Rejected')).toBeVisible();
  });
});
