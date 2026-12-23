import { expect, test, type Locator, type Page } from '@playwright/test';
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
  type A11yCase,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';
import { ROLE_SCENARIO_IDS } from './fake-api/scenarios.mts';

const ALL_BRANCHES = /All branches \(institution level\)/;
const COMPLIANCE =
  'Compliance, risk and internal audit reviewer for member savings and credit operations';
// The app's copy, repeated here: an E2E imports only import-free modules.
const HELD_ROLE =
  'You hold this role, so adding to it or re-enabling it needs a tenant administrator.';
const ARCHIVED_ROLE_NOTE = "This role is archived. It's kept for history and can't be changed.";

async function openDirectory(page: Page, branch: RegExp | null = ALL_BRANCHES) {
  await enterAdmin(page, '/admin/roles', { heading: 'Roles & permissions', branch });
}

async function openTab(page: Page, tab: 'Permissions' | 'Assignments' | 'Audit') {
  await page.getByRole('tab', { name: tab }).click();
  await expect(page).toHaveURL(new RegExp(`/${tab.toLowerCase()}$`));
}

test.describe('roles', () => {
  test('searches, filters, and sorts the directory through the URL', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await openDirectory(page);

    await expect(mainText(page, '6 roles')).toBeVisible();
    await expect(rowsOf(page, 'Roles')).toHaveCount(7);
    // Newest first by default (Ruling 2).
    await expect(rowsOf(page, 'Roles').nth(1)).toContainText(COMPLIANCE);

    await page.getByRole('searchbox', { name: 'Search' }).fill('tell');
    await page.getByRole('searchbox', { name: 'Search' }).press('Enter');
    await expect(page).toHaveURL(/q=tell/);
    await expect(rowsOf(page, 'Roles')).toHaveCount(2);

    // Wait for each cleared render (as branches.spec does): the next push builds on the rendered
    // query, and the sort headers' hrefs are server-built from it.
    await page.getByRole('link', { name: 'Clear filters' }).click();
    await expect(mainText(page, '6 roles')).toBeVisible();
    await selectMuiOption(page, 'Type', /^System role$/);
    await expect(page).toHaveURL(/type=system/);
    await expect(rowsOf(page, 'Roles')).toHaveCount(3);

    await page.getByRole('link', { name: 'Clear filters' }).click();
    await expect(mainText(page, '6 roles')).toBeVisible();
    await selectMuiOption(page, 'Status', /^Disabled$/);
    await expect(page).toHaveURL(/status=DISABLED/);
    await expect(rowsOf(page, 'Roles').nth(1)).toContainText('Loans officer');

    await page.getByRole('link', { name: 'Clear filters' }).click();
    await expect(mainText(page, '6 roles')).toBeVisible();
    const byName = page.getByRole('columnheader', { name: 'Role', exact: true });
    await byName.getByRole('link').click();
    await expect(page).toHaveURL(/sortBy=roleName&sortDir=ASC/);
    await expect(byName).toHaveAttribute('aria-sort', 'ascending');
    await expect(rowsOf(page, 'Roles').nth(1)).toContainText('Branch manager');
    await byName.getByRole('link').click();
    await expect(page).toHaveURL(/sortDir=DESC/);
    await expect(rowsOf(page, 'Roles').nth(1)).toContainText('Tenant admin');
  });

  test('creates a role, grants from the grouped catalogue, and confirms a critical removal', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await openDirectory(page);

    await page.getByRole('link', { name: 'Create role' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Create role' })).toBeVisible();
    await page.getByRole('textbox', { name: 'Role code' }).fill('credit clerk');
    await page.getByRole('button', { name: 'Create role' }).click();
    await expect(
      mainText(page, 'Use 2–20 capital letters, digits, underscores or hyphens.'),
    ).toBeVisible();
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      'Check Role code, Role name.',
    );

    await page.getByRole('textbox', { name: 'Role code' }).fill('CREDIT_CLERK');
    await page.getByRole('textbox', { name: 'Role name' }).fill('Credit clerk');
    await page.getByRole('button', { name: 'Create role' }).click();
    await expect(page).toHaveURL(/\/admin\/roles\/[0-9a-f-]{36}\/permissions$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Credit clerk' })).toBeVisible();
    await expect(mainText(page, 'No permissions granted')).toBeVisible();

    await page.getByRole('button', { name: 'Grant permissions' }).click();
    const drawer = page.getByRole('dialog', { name: 'Grant permissions' });
    const search = drawer.getByRole('searchbox', { name: 'Search permissions' });
    await search.fill('business date');
    // Enter filters; it never submits the drawer.
    await search.press('Enter');
    await expect(drawer).toBeVisible();
    await drawer.getByRole('checkbox', { name: /^View business date/ }).check();
    await drawer.getByRole('checkbox', { name: /^Advance business date/ }).check();
    await search.fill('');
    await selectMuiOption(page, 'Risk', /^High$/);
    await drawer.getByRole('checkbox', { name: /^Start close of business/ }).check();
    await expect(drawer.getByRole('status')).toHaveText('3 selected');
    await drawer.getByRole('button', { name: 'Grant permissions' }).click();
    await expect(drawer).toBeHidden();
    await expect(page.getByRole('alert').filter({ hasText: 'Permissions granted' })).toBeVisible();
    await expect(rowsOf(page, 'Granted permissions')).toHaveCount(4); // header + 3

    await page.getByRole('button', { name: 'Remove Advance business date' }).click();
    const critical = page.getByRole('alertdialog');
    await expect(critical).toContainText('is a critical permission');
    await critical.getByRole('button', { name: 'Remove' }).click();
    await expect(critical).toBeHidden();
    // I3: the removed row's button unmounts, so focus falls back to the record title.
    await expect(page.getByRole('heading', { level: 1, name: 'Credit clerk' })).toBeFocused();
    await expect(rowsOf(page, 'Granted permissions')).toHaveCount(3);
  });

  // ADR 0030: the platform refuses a mutation without its view on the role, and removing a view a
  // held mutation needs.
  test('grants a mutation with the view it needs, and keeps that view while the mutation stays', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await openDirectory(page);
    await openRecord(page, 'Roles', 'Teller');
    await openTab(page, 'Permissions');
    await expect(rowsOf(page, 'Granted permissions')).toHaveCount(3); // header + 2

    await page.getByRole('button', { name: 'Grant permissions' }).click();
    const drawer = page.getByRole('dialog', { name: 'Grant permissions' });
    // Teller already holds branch.view, so it isn't offered again.
    await expect(drawer.getByRole('checkbox', { name: /^View branch branch\.view/ })).toHaveCount(
      0,
    );
    // A platform-scope code grants a tenant role nothing, so it isn't offered (V22).
    await expect(page.getByRole('checkbox', { name: /^Create organisation/ })).toHaveCount(0);
    await drawer.getByRole('checkbox', { name: /^Assign user role/ }).check();
    const view = drawer.getByRole('checkbox', { name: /^View role assignments/ });
    await expect(view).toBeChecked();
    await expect(view).toBeDisabled();
    await expect(
      drawer.getByText('Also grants View role assignments, which Assign user role needs.'),
    ).toBeVisible();
    await expect(drawer.getByRole('status')).toHaveText('2 selected');
    await drawer.getByRole('button', { name: 'Grant permissions' }).click();
    await expect(drawer).toBeHidden();
    await expect(page.getByRole('alert').filter({ hasText: 'Permissions granted' })).toBeVisible();
    await expect(rowsOf(page, 'Granted permissions')).toHaveCount(5);

    // The view stays while the mutation does: the reason stands where its Remove would.
    await expect(mainText(page, 'Needed by Assign user role')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove View role assignments' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Remove Assign user role' })).toBeVisible();
  });

  test('keeps keyboard focus clear of the grant drawer footer (WCAG 2.4.11)', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    // Operations supervisor holds three codes, so the drawer lists the rest of the catalogue: far
    // more rows than one screenful, which is what lets a Tab stop land under the sticky footer.
    await enterAdmin(page, `/admin/roles/${ROLE_SCENARIO_IDS.opsSupervisor}/permissions`, {
      heading: 'Operations supervisor',
    });
    await page.getByRole('button', { name: 'Grant permissions' }).click();
    const drawer = page.getByRole('dialog', { name: 'Grant permissions' });
    await expect(drawer).toBeVisible();
    // The sticky action bar: the parent of Cancel and the submit button.
    const footer = drawer.getByRole('button', { name: 'Cancel' }).locator('xpath=..');
    await drawer.getByRole('searchbox', { name: 'Search permissions' }).focus();

    let checkboxes = 0;
    for (let press = 0; press < 80; press += 1) {
      await page.keyboard.press('Tab');
      // Pixels between the focused checkbox's bottom edge and the footer's top edge; null when
      // focus is not on a checkbox (the Risk select before the list, Cancel after it).
      const clearance = await footer.evaluate((bar) => {
        const focused = document.activeElement;
        if (!(focused instanceof HTMLInputElement) || focused.type !== 'checkbox') return null;
        return bar.getBoundingClientRect().top - focused.getBoundingClientRect().bottom;
      });
      if (clearance === null) {
        if (checkboxes > 0) break; // focus left the list
        continue;
      }
      checkboxes += 1;
      expect(clearance, `checkbox ${checkboxes} is covered by the footer`).toBeGreaterThanOrEqual(
        0,
      );
    }
    // A long list is what makes the check meaningful.
    expect(checkboxes).toBeGreaterThanOrEqual(40);
  });

  test('edits a custom role, toggles its status, and keeps a system role read-only', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await openDirectory(page);
    await openRecord(page, 'Roles', 'Teller');

    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    await expect(page).toHaveURL(/\/edit$/);
    // A page of its own: no tab or lifecycle action to leave a half-typed form by.
    await expect(page.getByRole('heading', { level: 1, name: 'Edit role' })).toBeVisible();
    await expect(page.getByRole('tab')).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Role code' })).toHaveAttribute('readonly');
    await page.getByRole('textbox', { name: 'Role name' }).fill('Senior teller');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Senior teller' })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/admin/roles/${ROLE_SCENARIO_IDS.teller}$`));

    await headerMenuItem(page, 'Senior teller', 'Deactivate');
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('button', { name: 'Deactivate', exact: true }).click();
    await expect(dialog).toBeHidden();
    // Archive is still in the menu it was chosen from, so focus stays there.
    await expect(
      page.getByRole('button', { name: 'More actions for Senior teller' }),
    ).toBeFocused();
    await expect(page.getByRole('button', { name: 'Activate', exact: true })).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: 'Role deactivated' })).toBeVisible();
    // The hero chip and the Overview's Status row both say so.
    await expect(mainText(page, 'Disabled', { exact: true }).first()).toBeVisible();

    // The Audit tab lists the deactivation, which pins its ROLE / role-id filter.
    await openTab(page, 'Audit');
    await expect(page.getByRole('table', { name: 'Audit events' })).toContainText(
      'Deactivated role',
    );

    await page.getByRole('link', { name: 'Back to roles' }).click();
    await openRecord(page, 'Roles', 'Tenant admin');
    await expect(mainText(page, 'TENANT_ADMIN · System role')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Edit', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Activate', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^More actions for/ })).toHaveCount(0);
    await openTab(page, 'Permissions');
    await expect(mainText(page, /System roles are immutable/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Grant permissions' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Remove / })).toHaveCount(0);
  });

  // ADR 0035: ARCHIVED is final, keeps the code, and leaves the default list.
  test('archives a role without assignments, which then lists only under Archived', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await openDirectory(page);
    await expect(page.getByRole('combobox', { name: 'Status' })).toHaveText('Active and disabled');
    await openRecord(page, 'Roles', 'Operations supervisor');

    await headerMenuItem(page, 'Operations supervisor', 'Archive');
    const dialog = page.getByRole('alertdialog', { name: 'Archive Operations supervisor?' });
    await expect(dialog).toContainText('its code OPS_SUPERVISOR stays reserved');
    await dialog.getByRole('button', { name: 'Archive', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('alert').filter({ hasText: 'Role archived' })).toBeVisible();
    // I3: nothing is left to act on, so focus falls back to the record title.
    await expect(
      page.getByRole('heading', { level: 1, name: 'Operations supervisor' }),
    ).toBeFocused();
    await expect(mainText(page, 'Archived', { exact: true }).first()).toBeVisible();
    await expect(mainText(page, ARCHIVED_ROLE_NOTE)).toBeVisible();
    await expect(
      page.getByRole('button', { name: /^(Deactivate|Activate|Archive|More actions for .*)$/ }),
    ).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Edit', exact: true })).toHaveCount(0);
    await openTab(page, 'Assignments');
    await expect(
      mainText(page, "This role is archived, so it can't be assigned.", { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Assign role' })).toHaveCount(0);

    await page.getByRole('link', { name: 'Back to roles' }).click();
    await expect(mainText(page, '5 roles')).toBeVisible();
    await selectMuiOption(page, 'Status', /^Archived$/);
    await expect(page).toHaveURL(/status=ARCHIVED/);
    await expect(mainText(page, '2 roles')).toBeVisible();
    await expect(rowsOf(page, 'Roles').filter({ hasText: 'Operations supervisor' })).toHaveCount(1);
  });

  test('says a role with active assignments must lose them before it is archived', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await openDirectory(page);
    await openRecord(page, 'Roles', 'Teller');

    await headerMenuItem(page, 'Teller', 'Archive');
    const dialog = page.getByRole('alertdialog', { name: 'Archive Teller?' });
    await expect(dialog).toContainText(
      'This role still has 2 active assignments. Revoke them first.',
    );
    await expect(dialog.getByRole('button', { name: 'Archive', exact: true })).toBeDisabled();
    await dialog.getByRole('link', { name: 'View assignments' }).click();
    await expect(page).toHaveURL(/\/assignments$/);
    await expect(dialog).toBeHidden();
    await expect(rowsOf(page, 'Role assignments')).toHaveCount(3);
  });

  test('explains a missing branch assignment, assigns at the right branch, and revokes', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await openDirectory(page);
    await openRecord(page, 'Roles', 'Teller');
    // The Overview's assignment count and the Audit tab are the positive controls for the
    // `roles-limited` case.
    await expect(mainText(page, 'Active assignments')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Audit' })).toBeVisible();
    await openTab(page, 'Assignments');
    await expect(rowsOf(page, 'Role assignments')).toHaveCount(3); // header + 2

    await page.getByRole('button', { name: 'Assign role' }).click();
    const drawer = page.getByRole('dialog', { name: 'Assign this role' });
    await drawer.getByRole('combobox', { name: /^User/ }).fill('tom');
    await page.getByRole('option', { name: /Tom Kiprop/ }).click();
    await selectMuiOption(page, 'Scope', /^One branch$/);
    // Tom is assigned at Head Office only (the `roles` scenario).
    await selectMuiOption(page, 'Branch', /^Westlands Branch/);
    await drawer.getByRole('button', { name: 'Assign role' }).click();
    await expect(drawer.getByRole('alert')).toContainText(
      'must already be assigned to that branch',
    );

    // The drawer kept the user, the scope and the key; only the branch changes for the retry.
    await selectMuiOption(page, 'Branch', /^Head Office/);
    await drawer.getByRole('button', { name: 'Assign role' }).click();
    await expect(drawer).toBeHidden();
    await expect(page.getByRole('alert').filter({ hasText: 'Role assigned' })).toBeVisible();
    await expect(rowsOf(page, 'Role assignments')).toHaveCount(4);

    await page
      .getByRole('button', { name: "Revoke Tom Kiprop's Teller assignment (institution-wide)" })
      .click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Revoke' }).click();
    await expect(page.getByRole('alertdialog')).toBeHidden();
    // I3: the revoked row's button unmounts, so focus falls back to the record title.
    await expect(page.getByRole('heading', { level: 1, name: 'Teller' })).toBeFocused();
    await expect(rowsOf(page, 'Role assignments')).toHaveCount(3);
  });

  test('warns before you revoke your own assignment (Review Focus 3)', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await openDirectory(page);
    await openRecord(page, 'Roles', COMPLIANCE);
    await openTab(page, 'Assignments');

    await page
      .getByRole('button', {
        name: `Revoke Backend Jane Manager's ${COMPLIANCE} assignment (institution-wide)`,
      })
      .click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('This is your own assignment');
    await dialog.getByRole('button', { name: 'Revoke' }).click();
    await expect(dialog).toBeHidden();
    // Jane keeps TENANT_ADMIN, so the page survives her own revoke.
    await expect(mainText(page, 'Nobody holds this role')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: COMPLIANCE })).toBeVisible();
  });

  test("does not warn when you revoke someone else's assignment", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await openDirectory(page);
    await openRecord(page, 'Roles', 'Teller');
    await openTab(page, 'Assignments');

    await page
      .getByRole('button', { name: "Revoke Tom Kiprop's Teller assignment (institution-wide)" })
      .click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Tom Kiprop loses Teller (institution-wide) immediately.');
    await expect(dialog).not.toContainText('This is your own assignment');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
  });

  // BG-03: the platform checks a BRANCH-scope role action on its target branch, so a tenant-wide
  // grant assigns and revokes at any branch, whichever branch is selected.
  test('offers every branch for a branch-scoped assignment, with a branch selected', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await openDirectory(page, /Westlands/);
    await openRecord(page, 'Roles', 'Teller');
    await openTab(page, 'Assignments');

    await page.getByRole('button', { name: 'Assign role' }).click();
    await selectMuiOption(page, 'Scope', /^One branch$/);
    await page.getByRole('combobox', { name: 'Branch' }).click();
    await expect(page.getByRole('option')).toHaveText([
      'Head Office (HEAD_OFFICE)',
      'Westlands Branch (WESTLANDS)',
    ]);
  });

  // BG-03: user.assign_role tenant-wide with role_assignment.view only at Westlands passes the
  // platform's target check there, so the drawer offers that branch, and institution scope not.
  test('offers a tenant-wide assigner the branch its branch-scoped view covers', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles-branch-scoped-view');
    await openDirectory(page, /Westlands/);
    await openRecord(page, 'Roles', 'Teller');
    await openTab(page, 'Assignments');

    await page.getByRole('button', { name: 'Assign role' }).click();
    const drawer = page.getByRole('dialog', { name: 'Assign this role' });
    await expect(drawer.getByRole('combobox', { name: 'Scope' })).toHaveText('One branch');
    await drawer.getByRole('combobox', { name: 'Branch' }).click();
    await expect(page.getByRole('option')).toHaveText(['Westlands Branch (WESTLANDS)']);
  });

  test('offers Revoke for a branch assignment at another branch than the selected one', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await openDirectory(page, /Head Office/);
    await openRecord(page, 'Roles', 'Teller');
    await openTab(page, 'Assignments');
    await expect(rowsOf(page, 'Role assignments')).toHaveCount(3); // header + 2

    await expect(
      page.getByRole('button', {
        name: "Revoke Grace Achieng's Teller assignment (Westlands Branch)",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', {
        name: "Revoke Tom Kiprop's Teller assignment (institution-wide)",
      }),
    ).toBeVisible();
  });

  test('offers Revoke for a branch assignment at the selected branch', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await openDirectory(page, /Westlands/);
    await openRecord(page, 'Roles', 'Teller');
    await openTab(page, 'Assignments');
    await expect(rowsOf(page, 'Role assignments')).toHaveCount(3); // header + 2

    await expect(
      page.getByRole('button', {
        name: "Revoke Grace Achieng's Teller assignment (Westlands Branch)",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', {
        name: "Revoke Tom Kiprop's Teller assignment (institution-wide)",
      }),
    ).toBeVisible();
  });

  test('explains that a disabled role must be activated before it can be assigned', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles'); // Jane holds user.assign_role and user.view
    await openDirectory(page);
    await openRecord(page, 'Roles', 'Loans officer');
    await openTab(page, 'Assignments');

    await expect(mainText(page, 'Activate this role to assign it.', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Assign role' })).toHaveCount(0);
  });

  // #342: `roles-self` is Jane without user.assign_self, holding Compliance and the DISABLED Loans
  // officer.
  test('leaves Grant permissions and Activate out on a role you hold, and says why', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles-self');
    await openDirectory(page);
    await openRecord(page, 'Roles', COMPLIANCE);
    await openTab(page, 'Permissions');

    await expect(page.getByRole('button', { name: 'Grant permissions' })).toHaveCount(0);
    await expect(mainText(page, HELD_ROLE)).toBeVisible();

    await page.getByRole('link', { name: 'Back to roles' }).click();
    await openRecord(page, 'Roles', 'Loans officer');
    await expect(page.getByRole('button', { name: 'Activate', exact: true })).toHaveCount(0);
    await expect(mainText(page, HELD_ROLE)).toBeVisible();
  });

  test('leaves you out of the Assign role user search when you cannot assign yourself', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles-self');
    await openDirectory(page);
    await openRecord(page, 'Roles', 'Teller');
    // A role you don't hold: Grant permissions is on offer (the control for the case above).
    await openTab(page, 'Permissions');
    await expect(page.getByRole('button', { name: 'Grant permissions' })).toBeEnabled();
    await openTab(page, 'Assignments');

    await page.getByRole('button', { name: 'Assign role' }).click();
    const drawer = page.getByRole('dialog', { name: 'Assign this role' });
    const user = drawer.getByRole('combobox', { name: /^User/ });
    await user.fill('tom');
    await expect(page.getByRole('option', { name: /Tom Kiprop/ })).toBeVisible();
    // The search matches Jane (the audit actor filter picks her the same way), but she is left out.
    await user.fill('Backend Jane');
    await expect(
      page.locator('.MuiAutocomplete-popper').getByText('No matching users', { exact: true }),
    ).toBeVisible();
  });

  test('offers no mutations without the permissions', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo); // default: role reads only
    await openDirectory(page);

    await expect(
      page.getByRole('link', { name: 'Roles & permissions', exact: true }),
    ).toBeVisible(); // rail
    await expect(page.getByRole('link', { name: 'Create role' })).toHaveCount(0);
    await openRecord(page, 'Roles', 'Tenant admin');
    await expect(page.getByRole('link', { name: 'Edit', exact: true })).toHaveCount(0);
    await openTab(page, 'Permissions');
    // Default TENANT_ADMIN holds 20 codes: page 1 of 2 at the default size of 10.
    await expect(rowsOf(page, 'Granted permissions')).toHaveCount(11);
    await expect(page.getByRole('button', { name: /^Remove / })).toHaveCount(0);
    await openTab(page, 'Assignments');
    await expect(rowsOf(page, 'Role assignments')).toHaveCount(2); // Jane
    await expect(page.getByRole('button', { name: 'Assign role' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Revoke/ })).toHaveCount(0);

    await page.goto('/admin/roles/new');
    await expect(page.getByRole('main').getByText("You don't have permission")).toBeVisible();
  });

  test('hides Edit, Assignments, Audit, and the assignment count without their permissions', async ({
    context,
    page,
  }, testInfo) => {
    // `roles-limited` drops role.update, role.activate, role_assignment.view and audit.view.
    await authenticate(context, testInfo, 'roles-limited');
    await openDirectory(page);
    await openRecord(page, 'Roles', 'Teller');

    // The hero and Overview have rendered (Deactivate is still granted), so the absences below
    // are settled, not still loading.
    await expect(page.getByRole('button', { name: 'More actions for Teller' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Details' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Permissions' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Edit', exact: true })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Assignments' })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Audit' })).toHaveCount(0);
    await expect(mainText(page, 'Active assignments')).toHaveCount(0);
  });

  test.describe('accessibility', () => {
    // Each case scans a dozen pages, a validation state and two drawers after /select-context:
    // 20-23 s on the production build at 4 workers on 4 CPUs, so the 30 s default is too close.
    test.describe.configure({ timeout: 75000 });

    const COMPLIANCE_PATH = `/admin/roles/${ROLE_SCENARIO_IDS.compliance}`;
    const COMPLIANCE_HEADING = /^Compliance, risk/;

    /** A drawer is `position: fixed`, so the page scroll check can't see it overflow (index
     * item 4): at 375 px its own box must hold its content. */
    async function expectDrawerFits(a11yCase: A11yCase, dialog: Locator) {
      if (a11yCase.width >= 768) return;
      expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      );
    }

    for (const a11yCase of A11Y_CASES) {
      test(`has no serious or critical accessibility violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        const scan = async (path: string, heading: string | RegExp) => {
          await page.goto(path);
          await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
          await expectA11yCaseApplied(page, a11yCase);
          await expectNoSeriousOrCriticalViolations(page);
        };

        await applyA11yCase(page, a11yCase);
        await authenticate(context, testInfo, 'roles');
        await openDirectory(page);
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);

        await scan('/admin/roles/new', 'Create role');
        // The validation state is its own surface: the error summary and the field errors.
        await page.getByRole('button', { name: 'Create role' }).click();
        await expect(page.getByRole('main').getByRole('alert')).toContainText(
          'Check Role code, Role name.',
        );
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);

        // The edit form's read-only code field is its own surface.
        await scan(`/admin/roles/${ROLE_SCENARIO_IDS.teller}/edit`, 'Edit role');
        await page.goto(`/admin/roles/${ROLE_SCENARIO_IDS.teller}`);
        // Archive's dialog, with its active-assignment warning and link.
        await headerMenuItem(page, 'Teller', 'Archive');
        const archive = page.getByRole('alertdialog', { name: 'Archive Teller?' });
        await expect(archive).toContainText('Revoke them first.');
        // Scanning mid-fade blends the Fade's opacity into color-contrast (platform-tenants.spec).
        await expect(page.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');
        await expectNoSeriousOrCriticalViolations(page);
        await expectDrawerFits(a11yCase, archive);
        await page.keyboard.press('Escape');
        await expect(archive).toBeHidden();
        // An archived record's note.
        await scan(`/admin/roles/${ROLE_SCENARIO_IDS.cashDesk}`, 'Cash desk');
        await scan(
          `/admin/roles/${ROLE_SCENARIO_IDS.opsSupervisor}/permissions`,
          'Operations supervisor',
        );
        await scan(`/admin/roles/${ROLE_SCENARIO_IDS.teller}/assignments`, 'Teller');

        // The long-named role on every tab; its drawers carry the name in their description.
        await scan(COMPLIANCE_PATH, COMPLIANCE_HEADING);
        await scan(`${COMPLIANCE_PATH}/permissions`, COMPLIANCE_HEADING);
        await page.getByRole('button', { name: 'Grant permissions' }).click();
        const grant = page.getByRole('dialog', { name: 'Grant permissions' });
        await expect(grant).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
        await expectDrawerFits(a11yCase, grant);
        await page.keyboard.press('Escape');
        await expect(grant).toBeHidden();

        await scan(`${COMPLIANCE_PATH}/assignments`, COMPLIANCE_HEADING);
        await page.getByRole('button', { name: 'Assign role' }).click();
        const assign = page.getByRole('dialog', { name: 'Assign this role' });
        await expect(assign).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
        await expectDrawerFits(a11yCase, assign);
        await page.keyboard.press('Escape');
        await expect(assign).toBeHidden();

        await scan(`${COMPLIANCE_PATH}/audit`, COMPLIANCE_HEADING);
      });

      // #342: the reasons shown in place of Grant permissions and Activate, on roles you hold.
      test(`has no serious or critical accessibility violations where a held role is blocked (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await applyA11yCase(page, a11yCase);
        await authenticate(context, testInfo, 'roles-self');
        await openDirectory(page);
        for (const [path, heading, label] of [
          [`${COMPLIANCE_PATH}/permissions`, COMPLIANCE_HEADING, 'Grant permissions'],
          [`/admin/roles/${ROLE_SCENARIO_IDS.loansOfficer}`, 'Loans officer', 'Activate'],
        ] as const) {
          await page.goto(path);
          await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
          await expect(page.getByRole('button', { name: label, exact: true })).toHaveCount(0);
          await expect(mainText(page, HELD_ROLE)).toBeVisible();
          await expectA11yCaseApplied(page, a11yCase);
          await expectNoSeriousOrCriticalViolations(page);
        }
      });
    }
  });
});
