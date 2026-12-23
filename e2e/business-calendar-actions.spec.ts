import { expect, test, type Page } from '@playwright/test';
import { BUSINESS_CALENDAR_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  statusChip,
} from './support/admin';
import { authenticate, clickMuiOption, expectHydrated } from './support/auth';

const PATH = '/admin/business-calendar';
const NEW_PATH = `${PATH}/closures/new`;
const WESTLANDS_CLOSURE = `${PATH}/closures/${BUSINESS_CALENDAR_IDS.westlands}`;
const JANE_PENDING = `${PATH}/closures/${BUSINESS_CALENDAR_IDS.janePending}`;
const CHECKER_APPROVED = `${PATH}/closures/${BUSINESS_CALENDAR_IDS.checkerApproved}`;
const JANE_WESTLANDS_PENDING = `${PATH}/closures/${BUSINESS_CALENDAR_IDS.janeWestlandsPending}`;

/** The open decision dialog: a confirmation is a dialog, a destructive one an alertdialog. */
const openDialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

const enterNew = (page: Page, branch: RegExp | null = /Head Office/) =>
  enterAdmin(page, NEW_PATH, { heading: 'New business calendar closure', branch });

test.describe('business calendar (propose and decide)', () => {
  test('proposes a whole-institution closure from the list, and lands on its pending record', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar-actions');
    await enterAdmin(page, PATH, { heading: 'Business calendar' });
    await page.getByRole('main').getByRole('link', { name: 'New closure' }).click();
    await expect(page).toHaveURL(/\/admin\/business-calendar\/closures\/new$/);

    const main = page.getByRole('main');
    await main.getByLabel(/^Closure date/).fill('2026-12-01');
    await main.getByLabel(/^Reason/).fill('Year-end systems freeze');
    await main.getByRole('button', { name: 'Propose closure' }).click();

    await expect(page).toHaveURL(/\/admin\/business-calendar\/closures\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Closure on 1 Dec 2026' }),
    ).toBeVisible();
    await expect(statusChip(page, 'Pending approval')).toBeVisible();
    await expect(mainText(page, 'Year-end systems freeze')).toBeVisible();
    await expect(mainText(page, 'Whole institution', { exact: true }).first()).toBeVisible();
    // Jane proposed it, so she may withdraw it but not decide it.
    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Reject', exact: true })).toHaveCount(0);
    await expect(
      mainText(page, 'You proposed this closure, so someone else must decide it.'),
    ).toBeVisible();
    await expect(main.getByRole('button', { name: 'Withdraw', exact: true })).toBeEnabled();
  });

  test('offers a branch-scoped proposer its own branch only, and no whole-institution option', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar-branch-proposer');
    await enterNew(page, /Westlands/);

    await page
      .getByRole('main')
      .getByRole('combobox', { name: /^Scope/ })
      .click();
    const options = page.getByRole('option');
    await expect(options).toHaveCount(1);
    await expect(options.first()).toHaveText('Westlands Branch');
    await page.getByRole('option', { name: 'Westlands Branch' }).click();
    await expect(page.getByRole('main').getByRole('combobox', { name: /^Scope/ })).toHaveText(
      'Westlands Branch',
    );
  });

  test('says no closure can be proposed when the only branch grant sits at a suspended branch', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar-branch-suspended');
    await enterNew(page, null);
    await expect(
      page.getByRole('main').getByRole('button', { name: 'Propose closure' }),
    ).toHaveCount(0);
  });

  test('approves a closure another person proposed, behind a confirmation', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar-actions');
    await enterAdmin(page, WESTLANDS_CLOSURE, { heading: 'Closure on 12 Oct 2026' });

    await expect(statusChip(page, 'Pending approval')).toBeVisible();
    await page.getByRole('main').getByRole('button', { name: 'Approve', exact: true }).click();
    const dialog = openDialog(page);
    await expect(dialog.getByText('Approve this closure?')).toBeVisible();
    await expect(
      dialog.getByText('The institution or branch will be closed on that day.'),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Approve', exact: true }).click();

    await expect(statusChip(page, 'Approved')).toBeVisible();
    await expect(page.getByRole('main').getByRole('button', { name: 'Approve' })).toHaveCount(0);
  });

  test('rejects a closure with its reason from the reason dialog, and keeps the reason on the record', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar-actions');
    await enterAdmin(page, WESTLANDS_CLOSURE, { heading: 'Closure on 12 Oct 2026' });

    await page.getByRole('main').getByRole('button', { name: 'Reject', exact: true }).click();
    const dialog = openDialog(page);
    await dialog
      .getByRole('textbox', { name: 'Reason for rejecting', exact: true })
      .fill('Covered by the rota.');
    await dialog.getByRole('button', { name: 'Reject', exact: true }).click();

    await expect(statusChip(page, 'Rejected')).toBeVisible();
    await expect(mainText(page, 'Covered by the rota.')).toBeVisible();
  });

  test('cancels an approved closure with a reason from the reason dialog', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar-actions');
    await enterAdmin(page, CHECKER_APPROVED, { heading: 'Closure on 20 Oct 2026' });
    await page.getByRole('main').getByRole('button', { name: 'Cancel closure' }).click();
    await openDialog(page)
      .getByRole('textbox', { name: 'Reason for cancelling', exact: true })
      .fill('Harvest moved.');
    await openDialog(page).getByRole('button', { name: 'Cancel closure', exact: true }).click();
    await expect(statusChip(page, 'Cancelled')).toBeVisible();
    await expect(mainText(page, 'Harvest moved.')).toBeVisible();
  });

  test('withdraws the proposer’s own pending closure behind a confirmation', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar-actions');
    await enterAdmin(page, JANE_PENDING, { heading: 'Closure on 20 Nov 2026' });
    await page.getByRole('main').getByRole('button', { name: 'Withdraw', exact: true }).click();
    await openDialog(page).getByRole('button', { name: 'Withdraw', exact: true }).click();
    await expect(statusChip(page, 'Withdrawn')).toBeVisible();
  });

  test('lets a branch-scoped holder without branch.view approve and withdraw its branch’s closures', async ({
    context,
    page,
  }, testInfo) => {
    // Without branch.view the branch index is unread, so the status of Westlands is not known to
    // the page: the grant at that branch decides what is offered, and the platform answers the rest.
    await authenticate(context, testInfo, 'business-calendar-branch-no-index');
    await enterAdmin(page, WESTLANDS_CLOSURE, {
      heading: 'Closure on 12 Oct 2026',
      branch: /Westlands/,
    });
    await page.getByRole('main').getByRole('button', { name: 'Approve', exact: true }).click();
    await openDialog(page).getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(statusChip(page, 'Approved')).toBeVisible();

    // The context is kept: the record of Jane's own Westlands closure opens in it.
    await page.goto(JANE_WESTLANDS_PENDING);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Closure on 25 Nov 2026' }),
    ).toBeVisible();
    await page.getByRole('main').getByRole('button', { name: 'Withdraw', exact: true }).click();
    await openDialog(page).getByRole('button', { name: 'Withdraw', exact: true }).click();
    await expect(statusChip(page, 'Withdrawn')).toBeVisible();
  });

  test('tells a proposer holding a branch’s grant to select that branch at All branches', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar-branch-proposer');
    await enterNew(page, /Westlands/);

    // Switch the working context to All branches from the app bar, as a member does.
    const contextButton = page.getByRole('button', { name: /switch organisation or branch/i });
    await expectHydrated(contextButton);
    await contextButton.click();
    const dialog = page.getByRole('dialog', { name: /switch working context/i });
    await dialog.getByRole('combobox', { name: 'Organisation' }).click();
    await clickMuiOption(page.getByRole('option', { name: /Greenfield/ }));
    await dialog.getByRole('combobox', { name: 'Branch' }).click();
    await clickMuiOption(page.getByRole('option', { name: /All branches/ }));
    await expect(dialog).toBeHidden();

    await page.goto(NEW_PATH);
    await expect(mainText(page, 'Select a branch first')).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('button', { name: 'Propose closure' }),
    ).toHaveCount(0);
  });

  test('says no closure is viewable in a scoped list with no match, not that none exists', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar-branch-scoped');
    await enterAdmin(page, PATH, { heading: 'Business calendar', branch: /Westlands/ });
    await page.goto(`${PATH}?status=CANCELLED`);
    await expect(mainText(page, 'No closures you can view')).toBeVisible();
  });

  test('says when a window ends before it starts, with no count and no empty state under it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar');
    await enterAdmin(page, PATH, { heading: 'Business calendar' });
    await page.goto(`${PATH}?from=2026-12-01&to=2026-11-01`);
    await expect(mainText(page, 'The end date falls before the start date.')).toBeVisible();
    await expect(mainText(page, '0 closures')).toHaveCount(0);
    await expect(mainText(page, 'No closures')).toHaveCount(0);
  });

  test('names all the branches it can view in the branch filter, for a branch-scoped reader', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar-branch-scoped');
    await enterAdmin(page, PATH, { heading: 'Business calendar', branch: /Westlands/ });
    await page
      .getByRole('main')
      .getByRole('combobox', { name: /^Branch/ })
      .click();
    await expect(page.getByRole('option', { name: 'All your branches' })).toBeVisible();
  });

  test.describe('accessibility', () => {
    for (const a11yCase of A11Y_CASES) {
      test(`the new closure page has no serious a11y violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await applyA11yCase(page, a11yCase);
        await authenticate(context, testInfo, 'business-calendar-actions');
        await enterNew(page);
        await expect(page.getByRole('main').getByLabel(/^Reason/)).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      });
    }
  });
});
