import { expect, test, type Page } from '@playwright/test';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  headerMenuItem,
  mainText,
  openRecord,
  rowsOf,
  statusChip,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';
import { BRANCH_SCENARIO_IDS, IDS } from './fake-api/scenarios.mts';

const ALL_BRANCHES = /All branches \(institution level\)/;
const MAKER_CHECKER = 'You drafted this branch, so another administrator must activate it.';
const EDIT_DRAFT_WARNING = "If you edit this draft, you won't be able to activate it yourself.";

async function openDirectory(page: Page, branch: RegExp | null = ALL_BRANCHES) {
  await enterAdmin(page, '/admin/branches', { heading: 'Branches', branch });
}

/** What the record's menu holds beside Edit; every other lifecycle action is a button. */
const IN_MENU = ['Suspend', 'Close branch', 'Discard draft'];
/** A hero lifecycle action through its dialog; the caller asserts the outcome.
 * Close renders its ReasonDialog with `role="alertdialog"` (V3's destructive tone); every other
 * action keeps the plain `role="dialog"`, so this matches whichever one is actually open. */
async function lifecycle(page: Page, label: string, reason?: string) {
  if (IN_MENU.includes(label)) {
    const branch = await page.getByRole('heading', { level: 1 }).innerText();
    await headerMenuItem(page, branch, label);
  } else {
    await page.getByRole('button', { name: label, exact: true }).click();
  }
  const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
  if (reason) await dialog.getByRole('textbox', { name: /^Reason/ }).fill(reason);
  await dialog.getByRole('button', { name: label, exact: true }).click();
  return dialog;
}

test.describe('branches', () => {
  test('searches, filters, and sorts the directory through the URL', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'branches');
    await openDirectory(page);

    await expect(mainText(page, '6 branches')).toBeVisible();
    await expect(rowsOf(page, 'Branches')).toHaveCount(7);

    await page.getByRole('searchbox', { name: 'Search' }).fill('west');
    await page.getByRole('searchbox', { name: 'Search' }).press('Enter');
    await expect(page).toHaveURL(/q=west/);
    await expect(rowsOf(page, 'Branches')).toHaveCount(2);

    // Wait for each cleared render (as audit.spec does): the next push builds on the rendered
    // query, and the sort headers' hrefs are server-built from it.
    await page.getByRole('link', { name: 'Clear filters' }).click();
    await expect(mainText(page, '6 branches')).toBeVisible();
    await selectMuiOption(page, 'Status', /^Suspended$/);
    await expect(page).toHaveURL(/status=SUSPENDED/);
    await expect(rowsOf(page, 'Branches').nth(1)).toContainText('Kisumu Branch');

    await page.getByRole('link', { name: 'Clear filters' }).click();
    await expect(mainText(page, '6 branches')).toBeVisible();
    const byName = page.getByRole('columnheader', { name: 'Branch', exact: true });
    await byName.getByRole('link').click();
    await expect(page).toHaveURL(/sortBy=branchName&sortDir=ASC/);
    await expect(byName).toHaveAttribute('aria-sort', 'ascending');
    await expect(rowsOf(page, 'Branches').nth(1)).toContainText('Head Office');
    await byName.getByRole('link').click();
    await expect(page).toHaveURL(/sortDir=DESC/);
    await expect(rowsOf(page, 'Branches').nth(1)).toContainText('Westlands Branch');
  });

  test('creates a draft, submits it, blocks the drafter from activating it, and lets them withdraw it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'branches');
    await openDirectory(page);

    await page.getByRole('link', { name: 'Create branch' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Create branch' })).toBeVisible();
    await page.getByRole('textbox', { name: 'Branch code' }).fill('nairobi cbd');
    await page.getByRole('button', { name: 'Create draft' }).click();
    await expect(
      mainText(page, 'Use 2–20 capital letters, digits, underscores or hyphens.'),
    ).toBeVisible();

    await page.getByRole('textbox', { name: 'Branch code' }).fill('NAIROBI_CBD');
    await page.getByRole('textbox', { name: 'Branch name' }).fill('Nairobi CBD Branch');
    await page.getByRole('button', { name: 'Create draft' }).click();
    await expect(page).toHaveURL(/\/admin\/branches\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Nairobi CBD Branch' })).toBeVisible();
    await expect(statusChip(page, 'Draft')).toBeVisible();

    const dialog = await lifecycle(page, 'Submit for approval');
    await expect(dialog).toBeHidden();
    // Submit leaves the drafter only Withdraw (they can't activate their own draft), so focus lands
    // on it.
    await expect(page.getByRole('button', { name: 'Withdraw', exact: true })).toBeFocused();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Submitted for approval' }),
    ).toBeVisible();
    await expect(statusChip(page, 'Pending approval')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Activate', exact: true })).toHaveCount(0);
    await expect(mainText(page, MAKER_CHECKER)).toBeVisible();
    // Its maker withdraws, never returns (BG-01).
    await expect(page.getByRole('button', { name: 'Return for changes' })).toHaveCount(0);

    await lifecycle(page, 'Withdraw', 'Wrong name');
    await expect(page.getByRole('alert').filter({ hasText: 'Branch withdrawn' })).toBeVisible();
    await expect(statusChip(page, 'Draft')).toBeVisible();
    await expect(mainText(page, 'NAIROBI_CBD · Operations · Sent back: Wrong name')).toBeVisible();
    // Withdraw is gone, so focus lands on the first action of the header.
    await expect(page.getByRole('link', { name: 'Edit', exact: true })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Submit for approval' })).toBeVisible();
  });

  test('discards a draft, whose code stays taken, through an error-toned confirmation', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'branches');
    await openDirectory(page);
    await openRecord(page, 'Branches', 'Karen Branch');

    await headerMenuItem(page, 'Karen Branch', 'Discard draft');
    const dialog = page.getByRole('alertdialog', { name: 'Discard the Karen Branch draft?' });
    await expect(dialog).toContainText(
      "The draft closes and can't be reopened. Its code KAREN stays taken.",
    );
    await dialog.getByRole('textbox', { name: 'Reason' }).fill('Opened by mistake');
    await dialog.getByRole('button', { name: 'Discard draft', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('alert').filter({ hasText: 'Draft discarded' })).toBeVisible();
    // Discard empties the action set, so the record title takes focus (I3's third rung).
    await expect(page.getByRole('heading', { level: 1, name: 'Karen Branch' })).toBeFocused();
    await expect(statusChip(page, 'Closed')).toBeVisible();
    await expect(mainText(page, 'Opened by mistake')).toBeVisible();
    await expect(mainText(page, 'Closed on')).toBeVisible();
  });

  test('activates a branch another administrator drafted and shows it in the audit tab', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'branches');
    await openDirectory(page);
    await openRecord(page, 'Branches', 'Thika Road Branch');

    await lifecycle(page, 'Activate');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(statusChip(page, 'Active')).toBeVisible();

    await page.getByRole('tab', { name: 'Audit' }).click();
    await expect(page).toHaveURL(/\/audit$/);
    await expect(page.getByRole('table', { name: 'Audit events' })).toContainText(
      'Activated branch',
    );
  });

  test('suspends with a required reason, shows it, and reactivates', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'branches');
    await openDirectory(page);
    await openRecord(page, 'Branches', 'Westlands Branch');

    await lifecycle(page, 'Suspend', 'Cash count');
    await expect(page.getByRole('dialog')).toBeHidden();
    // Close branch is still in the menu Suspend was chosen from, so focus stays there.
    await expect(
      page.getByRole('button', { name: 'More actions for Westlands Branch' }),
    ).toBeFocused();
    await expect(page.getByRole('button', { name: 'Reactivate', exact: true })).toBeVisible();
    await expect(statusChip(page, 'Suspended')).toBeVisible();
    await expect(mainText(page, 'Cash count')).toBeVisible();

    await lifecycle(page, 'Reactivate');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(statusChip(page, 'Active')).toBeVisible();
  });

  test('explains a blocked close and closes a branch with nothing assigned', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'branches');
    await openDirectory(page);
    await openRecord(page, 'Branches', 'Westlands Branch');

    const blocked = await lifecycle(page, 'Close branch', 'Relocating');
    await expect(blocked.getByRole('alert')).toContainText(
      "can't be closed while users are assigned",
    );
    await blocked.getByRole('button', { name: 'Cancel' }).click();

    await page.getByRole('link', { name: 'Back to branches' }).click();
    await openRecord(page, 'Branches', 'Kisumu Branch');
    await lifecycle(page, 'Close branch', 'Consolidated into Westlands');
    await expect(page.getByRole('dialog')).toBeHidden();
    // PF6: Close empties the action set, unmounting BranchLifecycleActions, so the unmount
    // cleanup's fallback (I3's third rung) focuses the record title.
    await expect(page.getByRole('heading', { level: 1, name: 'Kisumu Branch' })).toBeFocused();
    await expect(statusChip(page, 'Closed')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reactivate' })).toHaveCount(0);
  });

  test('assigns and revokes branch users, and explains a last assignment', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'branches');
    await openDirectory(page);
    await openRecord(page, 'Branches', 'Westlands Branch');
    await page.getByRole('tab', { name: 'Users' }).click();
    await expect(rowsOf(page, 'Branch users')).toHaveCount(4); // header + 3

    await page.getByRole('button', { name: 'Assign user' }).click();
    const drawer = page.getByRole('dialog', { name: 'Assign a user' });
    await drawer.getByRole('combobox', { name: /^User/ }).fill('peter');
    await page.getByRole('option', { name: /Peter Otieno/ }).click();
    await selectMuiOption(page, 'Assignment type', /^Approve$/);
    await drawer.getByRole('button', { name: 'Assign user' }).click();
    await expect(drawer).toBeHidden();
    await expect(page.getByRole('alert').filter({ hasText: 'User assigned' })).toBeVisible();
    await expect(rowsOf(page, 'Branch users')).toHaveCount(5);

    // RevokeAssignmentButton's ConfirmDialog is tone="error", so MUI renders role="alertdialog"
    // (07b kit), not "dialog" — the plain `lifecycle()` helper's dialogs (ReasonDialog, no tone)
    // stay role="dialog".
    await page.getByRole('button', { name: "Revoke Peter Otieno's Operate assignment" }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Revoke' }).click();
    await expect(page.getByRole('alertdialog')).toBeHidden();
    // PF6: revoking removes Peter's row, unmounting that RevokeAssignmentButton, so its unmount
    // cleanup falls back to the record title.
    await expect(page.getByRole('heading', { level: 1, name: 'Westlands Branch' })).toBeFocused();
    await expect(rowsOf(page, 'Branch users')).toHaveCount(4);

    await page.getByRole('button', { name: "Revoke Mary Wanjiku's Home assignment" }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Revoke' }).click();
    await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText(
      'last branch assignment',
    );
  });

  test("warns before you revoke your own assignment from the branch's Users tab (BG-35)", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'branches');
    await openDirectory(page);
    await openRecord(page, 'Branches', 'Westlands Branch');
    await page.getByRole('tab', { name: 'Users' }).click();

    // Jane is signed in, and her Operate assignment here is one of the rows.
    await page
      .getByRole('button', { name: "Revoke Backend Jane Manager's Operate assignment" })
      .click();
    const own = page.getByRole('alertdialog', {
      name: 'Revoke your own assignment at this branch?',
    });
    await expect(own.getByRole('alert')).toHaveText(
      "This is your own access. If this branch is your selected branch, you'll be asked to choose your context again.",
    );
    await own.getByRole('button', { name: 'Cancel' }).click();
    await expect(own).toBeHidden();

    // Someone else's row asks as before, with no warning.
    await page.getByRole('button', { name: "Revoke Mary Wanjiku's Home assignment" }).click();
    const theirs = page.getByRole('alertdialog', { name: "Revoke Mary Wanjiku's assignment?" });
    await expect(theirs).toBeVisible();
    await expect(theirs.getByRole('alert')).toHaveCount(0);
  });

  // BG-03: the platform checks the target branch, whichever branch is selected.
  test('activates another branch with a branch selected, as a tenant-wide approver', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'branches');
    await openDirectory(page, /Head Office/);

    await page.goto(`/admin/branches/${BRANCH_SCENARIO_IDS.thikaRoad}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Thika Road Branch' })).toBeVisible();
    await lifecycle(page, 'Activate');
    await expect(statusChip(page, 'Active')).toBeVisible();
  });

  // A branch-scoped caller gets 403, never 404, for a branch its grant doesn't cover.
  test('shows a branch-scoped holder the Forbidden state on another branch', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'branches-branch-scoped');
    await enterAdmin(page, `/admin/branches/${IDS.westlands}`, {
      heading: 'Branch record',
      branch: /Head Office/,
    });
    await expect(mainText(page, "You don't have access to this branch.")).toBeVisible();

    // The grant's own branch, selected, is its to act on.
    await page.goto(`/admin/branches/${IDS.headOffice}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Head Office' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'More actions for Head Office' })).toBeVisible();

    // The directory is target-aware: it lists the branch the grant covers, and says so.
    await page.goto('/admin/branches');
    await expect(mainText(page, 'Only branches you can view are shown.')).toBeVisible();
    await expect(rowsOf(page, 'Branches')).toHaveCount(2); // header + Head Office
    // POST /branches checks branch.create tenant-wide, so a branch-scoped one creates nothing.
    await expect(page.getByRole('link', { name: 'Create branch' })).toHaveCount(0);
  });

  // BG-03: the branch list answers a branch-scoped branch.view at All branches too, where the
  // selected context's permissions leave it out, so the rail still offers Branches.
  test('offers a branch-scoped viewer Branches at All branches', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'branches-branch-scoped');
    await openDirectory(page);

    await expect(page.getByRole('link', { name: 'Branches', exact: true })).toBeVisible(); // rail
    await expect(mainText(page, 'Only branches you can view are shown.')).toBeVisible();
    await expect(rowsOf(page, 'Branches')).toHaveCount(2); // header + Head Office
    await expect(page.getByRole('link', { name: 'Create branch' })).toHaveCount(0);
  });

  // BG-03: the route's own gate reads the selected context, the service the target branch, so one
  // role held at two branches acts on the other from either.
  test('acts on another branch through the same role there, with one of its branches selected', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'branches-two-branch-scoped');
    await enterAdmin(page, `/admin/branches/${IDS.westlands}`, {
      heading: 'Westlands Branch',
      branch: /Head Office/,
    });
    await expect(
      page.getByRole('button', { name: 'More actions for Westlands Branch' }),
    ).toBeVisible();
    await page.getByRole('tab', { name: 'Users' }).click();
    await expect(page.getByRole('button', { name: 'Assign user' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Revoke/ }).first()).toBeVisible();
  });

  test('suspending the working branch sends the user back to context selection (index item 1)', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'branches');
    await openDirectory(page, /Westlands/);
    await openRecord(page, 'Branches', 'Westlands Branch');

    await headerMenuItem(page, 'Westlands Branch', 'Suspend');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('You are working in this branch');
    await dialog.getByRole('textbox', { name: /^Reason/ }).fill('Cash count');
    await dialog.getByRole('button', { name: 'Suspend', exact: true }).click();
    // The selected branch left ACTIVE, so its context token is now invalid (contract §E.4): the
    // refresh must land on context selection, never an error page.
    await expect(page).toHaveURL(/\/select-context/);
  });

  test("edits an active branch's name and address, and shows them on its Overview (BG-13)", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'branches');
    await openDirectory(page);
    await openRecord(page, 'Branches', 'Westlands Branch');

    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/branches/${IDS.westlands}/edit$`));
    const main = page.getByRole('main');
    await expect(main.getByRole('textbox', { name: 'Branch code' })).toHaveAttribute('readonly');
    // An active branch: no draft warning.
    await expect(page.getByText(EDIT_DRAFT_WARNING)).toHaveCount(0);
    await main.getByRole('textbox', { name: 'Branch name' }).fill('Westlands Mall Branch');
    await main.getByRole('textbox', { name: 'Address line 1' }).fill('Mpaka Road');
    await main.getByRole('textbox', { name: 'City or town' }).fill('Nairobi');
    await main.getByRole('button', { name: 'Save changes' }).click();

    await expect(page).toHaveURL(new RegExp(`/admin/branches/${IDS.westlands}$`));
    await expect(
      page.getByRole('heading', { level: 1, name: 'Westlands Mall Branch' }),
    ).toBeVisible();
    await expect(mainText(page, 'Mpaka Road, Nairobi')).toBeVisible();
    await page.getByRole('tab', { name: 'Audit' }).click();
    await expect(page.getByRole('table', { name: 'Audit events' })).toContainText('Edited branch');
  });

  test('warns that editing a draft costs its editor the activation', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'branches');
    await openDirectory(page);
    await page.goto(`/admin/branches/${BRANCH_SCENARIO_IDS.karen}/edit`);

    await expect(page.getByRole('heading', { level: 1, name: 'Edit branch' })).toBeVisible();
    await expect(mainText(page, EDIT_DRAFT_WARNING)).toBeVisible();
    // Nothing changed yet: said so, and nothing is sent.
    await page.getByRole('main').getByRole('button', { name: 'Save changes' }).click();
    await expect(mainText(page, "You haven't changed anything yet.")).toBeVisible();
    await expect(page).toHaveURL(/\/edit$/);
  });

  test('keeps a 100-character address inside the page at 375 px (Review Focus 5)', async ({
    context,
    page,
  }, testInfo) => {
    const narrow = A11Y_CASES[1];
    expect(narrow.width).toBe(375);
    await applyA11yCase(page, narrow);
    await authenticate(context, testInfo, 'branches');
    await openDirectory(page);
    await page.goto(`/admin/branches/${IDS.westlands}/edit`);

    // One 100-character token with no break point (no space, hyphen or slash), so only
    // `overflow-wrap: anywhere` keeps it inside the page: the hardest case for wrapping.
    const longLine = 'X'.repeat(100);
    const main = page.getByRole('main');
    await main.getByRole('textbox', { name: 'Address line 1' }).fill(longLine);
    await main.getByRole('button', { name: 'Save changes' }).click();

    await expect(page).toHaveURL(new RegExp(`/admin/branches/${IDS.westlands}$`));
    await expect(mainText(page, longLine)).toBeVisible();
    await expectA11yCaseApplied(page, narrow);
    await expectNoSeriousOrCriticalViolations(page);
  });

  test('offers no mutations without the permissions', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo); // default: branch reads only
    await openDirectory(page);

    await expect(page.getByRole('link', { name: 'Branches', exact: true })).toBeVisible(); // rail
    await expect(page.getByRole('link', { name: 'Create branch' })).toHaveCount(0);
    await openRecord(page, 'Branches', 'Westlands Branch');
    await expect(page.getByRole('button', { name: /^(Suspend|Close branch)$/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Edit', exact: true })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Users' }).click();
    await expect(rowsOf(page, 'Branch users')).toHaveCount(2);
    await expect(page.getByRole('button', { name: 'Assign user' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Revoke/ })).toHaveCount(0);

    await page.goto('/admin/branches/new');
    // Scoped to `main`: on one run this matched two nodes (a strict-mode violation) with only one
    // inside `main` (`ForbiddenState` has exactly one call site here, so it isn't a double render).
    // Likely the hidden-duplicate class `mainText`'s comment in e2e/support/admin.ts describes (not
    // reproduced since): app/loading.tsx's root Suspense boundary can let the streamed route briefly
    // exist as a hidden duplicate segment next to the rendered one. Whatever the actual cause, `getByRole('main')` excludes a hidden
    // duplicate landmark from resolution, so scoping to it is deterministic either way and matches
    // what a user/screen-reader perceives as the page's content.
    await expect(page.getByRole('main').getByText("You don't have permission")).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious or critical accessibility violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'branches');
      await openDirectory(page);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);

      for (const [path, heading] of [
        ['/admin/branches/new', 'Create branch'],
        [`/admin/branches/${BRANCH_SCENARIO_IDS.karen}/edit`, 'Edit branch'],
        [`/admin/branches/${BRANCH_SCENARIO_IDS.oldTown}`, /^Old Town Branch/],
        [`/admin/branches/${IDS.westlands}/users`, 'Westlands Branch'],
      ] as const) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      }

      await page.getByRole('button', { name: 'Assign user' }).click();
      await expect(page.getByRole('dialog', { name: 'Assign a user' })).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
