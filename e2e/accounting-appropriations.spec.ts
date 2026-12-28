import { expect, test, type Page } from '@playwright/test';
import { appropriationSeedId } from './fake-api/routes/appropriations.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  headerMenuItem,
  mainText,
  statusChip,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

// Surplus appropriation in the browser, against the e2e fake API. Each test mints its own run. The
// seed (fake-api/routes/appropriations.mts) is one appropriation of FY2025's 500,000.00 surplus, by
// scenario a draft, a rejected draft, one waiting for approval or one posted.

const LIST = '/accounting/appropriations';
const RECORD = `${LIST}/${appropriationSeedId(1)}`;
const LIST_HEADING = 'Surplus appropriation';
const RECORD_HEADING = 'Surplus for the year to 31 Dec 2025';

const enter = (page: Page, path: string, heading: string) =>
  enterAdmin(page, path, { heading, branch: null });
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const confirm = (page: Page, name: string) =>
  dialog(page).getByRole('button', { name, exact: true });
const rows = (page: Page, table: string) =>
  main(page).getByRole('table', { name: table, exact: true }).locator('tbody tr');

test('lists a page at a time, filters by status and opens one', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'appropriation-draft-as-preparer');
  await enter(page, LIST, LIST_HEADING);
  await expect(
    page
      .getByRole('navigation', { name: 'Accounting', exact: true })
      .getByRole('link', { name: 'Appropriations' }),
  ).toBeVisible();
  await expect(rows(page, 'Surplus appropriations')).toHaveCount(10);
  await selectMuiOption(page, 'Status', /^Draft$/);
  await expect(page).toHaveURL(/status=DRAFT/);
  await expect(rows(page, 'Surplus appropriations')).toHaveCount(1);
  await main(page).getByRole('link', { name: '31 Dec 2025' }).click();
  await expect(page.getByRole('heading', { level: 1, name: RECORD_HEADING })).toBeVisible();
  await expect(rows(page, 'Transfers')).toHaveCount(3);
  await expect(rows(page, 'Transfers').first()).toContainText('3000-8.1 · Statutory reserve');
  await expect(rows(page, 'Transfers').last()).toContainText('150,000.00');
});

test('opens the workspace to a reader whose only accounting permission is appropriations', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'appropriation-posted-as-reader');
  await enter(page, '/accounting', 'Accounting');
  await expect(mainText(page, 'View surplus appropriations')).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Accounting', exact: true })
    .getByRole('link', { name: 'Appropriations' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: LIST_HEADING })).toBeVisible();
  await main(page).getByRole('link', { name: '31 Dec 2025' }).click();
  await expect(page.getByRole('heading', { level: 1, name: RECORD_HEADING })).toBeVisible();
  await expect(button(page, 'Reverse')).toHaveCount(0);
});

test('a maker submits a rejected draft again, then waits', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'appropriation-rejected-as-preparer');
  await enter(page, RECORD, RECORD_HEADING);
  await expect(main(page).getByRole('note')).toContainText('The AGM resolved 60,000 for welfare.');
  await button(page, 'Submit for approval').click();
  await confirm(page, 'Submit for approval').click();
  await expect(statusChip(page, 'Pending approval')).toBeVisible();
  await expect(mainText(page, /so someone else must approve it/)).toBeVisible();
  await expect(mainText(page, 'Last rejected by')).toBeVisible();
  await expect(button(page, 'Approve and post')).toHaveCount(0);
});

test('says why it cannot be submitted while the pack holds no minimum', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'appropriation-no-minimum-as-preparer');
  await enter(page, RECORD, RECORD_HEADING);
  await button(page, 'Submit for approval').click();
  await confirm(page, 'Submit for approval').click();
  await expect(
    dialog(page).getByText(/doesn't hold the minimum reserve transfer yet/),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(statusChip(page, 'Draft')).toBeVisible();
});

test('a maker cancels a draft from the menu', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'appropriation-draft-as-preparer');
  await enter(page, RECORD, RECORD_HEADING);
  await headerMenuItem(page, 'this appropriation', 'Cancel draft');
  await dialog(page).getByRole('textbox', { name: 'Reason' }).fill('Wrong year');
  await confirm(page, 'Cancel draft').click();
  await expect(mainText(page, 'Cancelled with this reason: Wrong year')).toBeVisible();
});

test('an administrator cancels an abandoned draft', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'appropriation-draft-as-administrator');
  await enter(page, RECORD, RECORD_HEADING);
  await expect(mainText(page, /an administrator can cancel it/)).toBeVisible();
  await expect(button(page, 'Submit for approval')).toHaveCount(0);
  await button(page, 'Cancel abandoned draft').click();
  await dialog(page).getByRole('textbox', { name: 'Reason' }).fill('They left the company');
  await confirm(page, 'Cancel draft').click();
  await expect(mainText(page, 'Cancelled with this reason: They left the company')).toBeVisible();
});

test('says what a draft is measured against, and warns before it is refused', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'appropriation-rejected-as-preparer');
  await enter(page, RECORD, RECORD_HEADING);
  await expect(mainText(page, /100,000\.00 \(20% of the surplus\)/)).toBeVisible();
  await expect(mainText(page, /650,000\.00/)).toBeVisible();
  await main(page).getByRole('link', { name: 'Edit transfers', exact: true }).click();
  const reserve = field(page, 'Transfer to the statutory reserve');
  await expect(reserve).toHaveAccessibleDescription(/At least .*100,000\.00/);
  await reserve.fill('90000');
  await button(page, 'Save changes').click();
  await expect(page.getByRole('heading', { level: 1, name: RECORD_HEADING })).toBeVisible();
  await expect(mainText(page, /gets .*90,000\.00, below the minimum of/)).toBeVisible();
});

test('an approver finds it under Approvals, posts it, and follows its journal back', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'appropriation-pending-as-approver');
  await enter(page, '/accounting/approvals', 'Approvals');
  await selectMuiOption(page, 'Kind', /^Surplus appropriation$/);
  await expect(rows(page, 'Waiting for approval')).toHaveCount(1);
  await rows(page, 'Waiting for approval').getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1, name: RECORD_HEADING })).toBeVisible();
  await button(page, 'Approve and post').click();
  await expect(dialog(page)).toContainText('posts the journal straight away');
  await confirm(page, 'Approve and post').click();
  await expect(statusChip(page, 'Posted')).toBeVisible();
  await expect(mainText(page, '20% of the surplus')).toBeVisible();
  await main(page)
    .getByRole('link', { name: /^Journal \d+$/ })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: /^Journal \d+$/ })).toBeVisible();
  await main(page).getByRole('link', { name: 'Surplus appropriation', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: RECORD_HEADING })).toBeVisible();
});

test('rejects with a reason, from the keyboard', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'appropriation-pending-as-approver');
  await enter(page, RECORD, RECORD_HEADING);
  await button(page, 'Reject').press('Enter');
  const reason = dialog(page).getByRole('textbox', { name: 'What needs to change' });
  await expect(reason).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(reason).toBeFocused();
  await page.keyboard.type('Check the welfare amount');
  await confirm(page, 'Reject').press('Enter');
  await expect(main(page).getByRole('note')).toContainText('Check the welfare amount');
  await expect(statusChip(page, 'Draft')).toBeVisible();
});

test('its approver cannot reverse it', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'appropriation-posted-as-approver');
  await enter(page, RECORD, RECORD_HEADING);
  await expect(mainText(page, /so someone else must reverse it/)).toBeVisible();
  await expect(button(page, 'Reverse appropriation')).toHaveCount(0);
});

test('a third person reverses it, with a reason', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'appropriation-posted-as-administrator');
  await enter(page, RECORD, RECORD_HEADING);
  await button(page, 'Reverse appropriation').click();
  await dialog(page)
    .getByRole('textbox', { name: 'Reason for the reversal' })
    .fill('The AGM resolution was withdrawn');
  await confirm(page, 'Reverse appropriation').click();
  await expect(statusChip(page, 'Reversed')).toBeVisible();
  await expect(
    mainText(page, 'Reversed with this reason: The AGM resolution was withdrawn'),
  ).toBeVisible();
});

test('is hidden from, and refused to, a member without the permission', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-as-accountant');
  await enter(page, LIST, LIST_HEADING);
  await expect(mainText(page, /need access across the organisation/)).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Accounting', exact: true });
  await expect(nav.getByRole('link', { name: 'Manual journals' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Appropriations' })).toHaveCount(0);
});

const field = (page: Page, name: string) => main(page).getByRole('textbox', { name, exact: true });
const day = (page: Page, label: string) => main(page).getByLabel(new RegExp(`^${label}`));

test('prepares a draft from the list, and submits it', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'appropriation-draft-as-preparer');
  await enter(page, LIST, LIST_HEADING);
  await main(page).getByRole('link', { name: 'New appropriation' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New appropriation' })).toBeVisible();
  await button(page, 'Continue').click();
  await expect(mainText(page, 'Choose a date.')).toHaveCount(3);
  await day(page, 'Year end').fill('2026-06-30');
  await day(page, 'AGM date').fill('2026-08-28');
  await day(page, 'Posting date').fill('2026-09-07');
  await button(page, 'Continue').click();
  await expect(main(page).getByRole('heading', { name: 'Transfers' })).toBeVisible();
  await field(page, 'Transfer to the statutory reserve').fill('120000');
  await button(page, 'Add a transfer').click();
  // Only the welfare reserve can take one: never the statutory reserve or retained earnings.
  await main(page).getByRole('combobox', { name: 'Reserve account 1' }).click();
  await expect(page.getByRole('option', { name: /Statutory reserve/ })).toHaveCount(0);
  await page.getByRole('option', { name: /Member welfare reserve/ }).click();
  await field(page, 'Amount 1').fill('30000.50');
  // The dividend is set aside with the transfers: what it may pay at most, and its reserve.
  await main(page).getByRole('combobox', { name: 'Dividend account' }).click();
  await page.getByRole('option', { name: /Dividend reserve/ }).click();
  await field(page, 'Most it may pay').fill('200000');
  await expect(main(page).getByRole('status').filter({ hasText: 'Total' })).toContainText(
    '350,000.50',
  );
  // The platform's own refusal goes back to its field's step, and nothing typed is lost.
  await button(page, 'Create draft').click();
  await expect(mainText(page, /No closed fiscal year ends on this date/)).toBeVisible();
  await day(page, 'Year end').fill('2025-12-31');
  await button(page, 'Continue').click();
  await button(page, 'Create draft').click();
  await expect(page.getByRole('heading', { level: 1, name: RECORD_HEADING })).toBeVisible();
  await expect(rows(page, 'Transfers').nth(2)).toContainText("Members' dividend");
  await expect(rows(page, 'Transfers').last()).toContainText('350,000.50');
  await button(page, 'Submit for approval').click();
  await confirm(page, 'Submit for approval').click();
  await expect(statusChip(page, 'Pending approval')).toBeVisible();
});

test('a maker corrects each part of a rejected draft on its own form', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'appropriation-rejected-as-preparer');
  await enter(page, RECORD, RECORD_HEADING);
  await main(page).getByRole('link', { name: 'Edit transfers', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Edit transfers' })).toBeVisible();
  await expect(main(page).getByRole('note')).toContainText('The AGM resolved 60,000 for welfare.');
  await button(page, 'Edit transfer 1').click();
  await expect(main(page).getByRole('combobox', { name: 'Reserve account 1' })).toHaveValue(
    '3000-8.2 · Member welfare reserve',
  );
  await field(page, 'Amount 1').fill('60000');
  await button(page, 'Save changes').click();
  await expect(page.getByRole('heading', { level: 1, name: RECORD_HEADING })).toBeVisible();
  await expect(rows(page, 'Transfers').last()).toContainText('160,000.00');
  await main(page).getByRole('link', { name: 'Edit year and surplus', exact: true }).click();
  await field(page, 'Narrative').fill('As corrected after the AGM');
  await button(page, 'Save changes').click();
  await expect(mainText(page, 'As corrected after the AGM')).toBeVisible();
  await expect(rows(page, 'Transfers').last()).toContainText('160,000.00');
});

test('only a draft can be edited', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'appropriation-pending-as-preparer');
  await enter(page, `${RECORD}/edit/lines`, 'Edit transfers');
  await expect(mainText(page, 'Only a draft can be changed.')).toBeVisible();
  await expect(button(page, 'Save changes')).toHaveCount(0);
});

for (const a11yCase of A11Y_CASES) {
  test(`has no serious accessibility problem (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    page,
    context,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'appropriation-draft-as-preparer');
    await enter(page, LIST, LIST_HEADING);
    const scan = async () => {
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    };
    await expect(rows(page, 'Surplus appropriations')).toHaveCount(10);
    await scan();
    await page.goto(RECORD);
    await expect(rows(page, 'Transfers')).toHaveCount(3);
    await scan();
    await button(page, 'Submit for approval').click();
    await expect(dialog(page)).toBeVisible();
    await scan();
    await page.goto(`${RECORD}/edit/lines`);
    await scan();
    await button(page, 'Edit transfer 1').click();
    await expect(field(page, 'Amount 1')).toHaveValue('50000.00');
    await scan();
    await page.goto(`${RECORD}/edit/year`);
    await day(page, 'AGM date').fill('2025-01-01');
    await button(page, 'Save changes').click();
    await expect(mainText(page, 'The AGM must be after the year end.')).toBeVisible();
    await scan();
  });
}
