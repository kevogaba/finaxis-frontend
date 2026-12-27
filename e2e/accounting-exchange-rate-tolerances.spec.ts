import { expect, test, type Page } from '@playwright/test';
import { RATE_TOLERANCE_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  rowsOf,
  statusChip,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

// Exchange rate tolerances in the browser, against the e2e fake API. Each test mints its own run.
// The seed (scenarios.mts, `toleranceSeeds`) holds six; the default in force was approved by the
// approver, the EUR one by the all-roles member.

const TOLERANCES = '/accounting/exchange-rates/tolerances';
const HEADING = 'Exchange rates';
const NEW_HEADING = 'Propose an exchange rate tolerance';
const PENDING_TABLE = 'Waiting for approval';
const DEFAULT_PENDING = `${TOLERANCES}/${RATE_TOLERANCE_IDS.defaultPending}`;

const enter = (page: Page, pathname: string, heading: string) =>
  enterAdmin(page, pathname, { heading, branch: null });
const visit = async (page: Page, pathname: string, heading: string) => {
  await page.goto(pathname);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
};
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => main(page).getByRole('textbox', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

test('the tab beside the rates explains the check and lists the tolerances', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'rate-tolerances-as-proposer');
  await enter(page, '/accounting/exchange-rates', 'Exchange rates');
  const tab = main(page).getByRole('tab', { name: 'Tolerances' });
  await main(page).getByRole('tab', { name: 'Rates' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab).toBeFocused();
  // The header lives in the layout: switching tabs keeps it, rather than drawing it again.
  const title = await page.getByRole('heading', { level: 1, name: HEADING }).elementHandle();
  await page.keyboard.press('Enter');
  await expect(tab).toHaveAttribute('aria-current', 'page');
  await expect(
    mainText(page, /^Journals are being checked\. The default tolerance is 0\.5%/),
  ).toBeVisible();
  await expect(rowsOf(page, 'Tolerances')).toHaveCount(7);
  expect(await title.evaluate((node) => node.isConnected)).toBe(true);
  await selectMuiOption(page, 'Status', /Pending approval/);
  await expect(page).toHaveURL(/status=PENDING/);
  await expect(rowsOf(page, 'Tolerances')).toHaveCount(3);
});

test('before the first default, the page says that nothing is checked, and one can be proposed', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'rate-tolerances-empty');
  await enter(page, TOLERANCES, HEADING);
  await expect(mainText(page, /^Journals aren't being checked/)).toBeVisible();
  await expect(mainText(page, 'No tolerances yet')).toBeVisible();
  await main(page).getByRole('link', { name: 'Propose tolerance' }).click();
  await expect(page.getByRole('heading', { level: 1, name: NEW_HEADING })).toBeVisible();
  await field(page, 'Band in basis points').fill('50');
  await expect(mainText(page, 'That is 0.5% above or below the approved rate.')).toBeVisible();
  await field(page, 'Oldest approved rate, in days').fill('3');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Default tolerance' })).toBeVisible();
  await expect(statusChip(page, 'Pending approval')).toBeVisible();
  await expect(
    mainText(page, 'You proposed this tolerance, so someone else must approve or reject it.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
  await button(page, 'Withdraw').click();
  await dialog(page).getByRole('button', { name: 'Withdraw', exact: true }).click();
  await expect(statusChip(page, 'Withdrawn')).toBeVisible();
});

test('names a refused proposal and keeps the form', async ({ context, page }, testInfo) => {
  await authenticate(context, testInfo, 'rate-tolerances-as-proposer');
  await enter(page, `${TOLERANCES}/new`, NEW_HEADING);
  await field(page, 'Band in basis points').fill('40');
  await button(page, 'Propose tolerance').click();
  await expect(
    main(page).getByRole('alert').filter({ hasText: 'is already waiting for approval' }),
  ).toBeVisible();
  await expect(field(page, 'Band in basis points')).toHaveValue('40');
  await main(page).getByRole('radio', { name: 'One currency' }).check();
  await field(page, 'Currency').fill('xau');
  await button(page, 'Propose tolerance').click();
  await expect(mainText(page, "This currency can't be used. Check the code.")).toBeVisible();
});

test('approving a replacement names the one it retires', async ({ context, page }, testInfo) => {
  await authenticate(context, testInfo, 'rate-tolerances-as-both');
  await enter(page, DEFAULT_PENDING, 'Default tolerance');
  await button(page, 'Approve').click();
  await expect(
    dialog(page).getByText(/It replaces the one in force, 0\.5% \(50 basis points\)/),
  ).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(statusChip(page, 'Approved')).toBeVisible();
  // Its approver may not retire it.
  await expect(
    mainText(page, 'You approved this tolerance, so someone else must retire it.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retire', exact: true })).toHaveCount(0);
  await visit(page, `${TOLERANCES}?status=RETIRED`, HEADING);
  await expect(rowsOf(page, 'Tolerances')).toHaveCount(3);
});

test('whoever approved the one in force sees why they cannot approve its replacement', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'rate-tolerances-as-approver');
  await enter(page, DEFAULT_PENDING, 'Default tolerance');
  await expect(
    mainText(
      page,
      'You approved the tolerance this one replaces, so someone else must approve it.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
  await button(page, 'Reject').click();
  await dialog(page).getByRole('textbox', { name: 'Reason for rejecting' }).fill('Too narrow');
  await dialog(page).getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(statusChip(page, 'Rejected')).toBeVisible();
  await expect(mainText(page, 'Too narrow')).toBeVisible();

  await visit(page, `${TOLERANCES}/${RATE_TOLERANCE_IDS.eurApproved}`, 'EUR tolerance');
  await button(page, 'Retire').click();
  await expect(dialog(page).getByText(/EUR then follows the default tolerance/)).toBeVisible();
  await dialog(page).getByRole('textbox', { name: 'Reason for retiring' }).fill('Not traded now');
  await dialog(page).getByRole('button', { name: 'Retire', exact: true }).click();
  await expect(statusChip(page, 'Retired')).toBeVisible();
  await expect(mainText(page, 'Not traded now')).toBeVisible();
});

test('pending tolerances join the accounting approvals', async ({ context, page }, testInfo) => {
  await authenticate(context, testInfo, 'rate-tolerances-as-approver');
  await enter(page, '/accounting/approvals', 'Approvals');
  await selectMuiOption(page, 'Kind', /^Exchange rate tolerance$/);
  await expect(rowsOf(page, PENDING_TABLE)).toHaveCount(3);
  await main(page)
    .getByRole('table', { name: PENDING_TABLE })
    .getByRole('link', { name: 'USD', exact: true })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'USD tolerance' })).toBeVisible();
});

test.describe('a journal refused by the check', () => {
  const submit = async (page: Page) => {
    await enter(page, '/accounting/manual-journals', 'Manual journals');
    await page.goto('/accounting/manual-journals?status=DRAFT');
    await main(page).getByRole('link', { name: 'USD deposit received' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'USD deposit received' }),
    ).toBeVisible();
    await button(page, 'Submit for approval').click();
    await dialog(page)
      .getByRole('button', { name: /^Submit/ })
      .click();
  };

  test('points someone who can see the rates to them', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'rate-check-outside');
    await submit(page);
    await expect(
      dialog(page).getByText(/too far from the approved rate.*propose a correction under/),
    ).toBeVisible();
  });

  test('tells anyone else whom to ask', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'rate-check-missing');
    await submit(page);
    await expect(
      dialog(page).getByText(/no approved daily rate recent enough.*Ask someone who manages/),
    ).toBeVisible();
  });
});

test.describe('tolerances: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`list, form and record (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'rate-tolerances-as-both');
      await applyA11yCase(page, a11yCase);
      const check = async () => {
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      };
      await enter(page, TOLERANCES, HEADING);
      await check();
      await visit(page, `${TOLERANCES}/new?currency=USD`, NEW_HEADING);
      await button(page, 'Propose tolerance').click();
      await expect(field(page, 'Band in basis points')).toHaveAttribute('aria-invalid', 'true');
      await check();
      await visit(page, `${TOLERANCES}/${RATE_TOLERANCE_IDS.usdPending}`, 'USD tolerance');
      await check();
    });
  }
});
