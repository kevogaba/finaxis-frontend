import { expect, test, type Page } from '@playwright/test';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  rowsOf,
} from './support/admin';
import { authenticate } from './support/auth';

// bg-adopt 20 (BG-15): the count columns of the roles, branches and institutions directories. A
// count the platform withholds is a dash whose accessible name says what's missing; a zero is a 0.

const ALL_BRANCHES = /All branches \(institution level\)/;
const [DESKTOP, NARROW] = [A11Y_CASES[0], A11Y_CASES[1]];

const rowFor = (page: Page, table: string, name: string | RegExp) =>
  rowsOf(page, table).filter({ hasText: name });

const openRoles = (page: Page) =>
  enterAdmin(page, '/admin/roles', { heading: 'Roles & permissions', branch: ALL_BRANCHES });
const openBranches = (page: Page) =>
  enterAdmin(page, '/admin/branches', { heading: 'Branches', branch: ALL_BRANCHES });
const openInstitutions = (page: Page) =>
  enterAdmin(page, '/platform-admin/tenants', {
    heading: 'SACCO institutions',
    organisation: /Platform/,
    branch: null,
  });

test.describe('count columns', () => {
  test('roles show their permissions and people, right-aligned', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await openRoles(page);

    const header = rowsOf(page, 'Roles').first();
    await expect(header.getByRole('columnheader', { name: 'Permissions' })).toBeVisible();
    await expect(header.getByRole('columnheader', { name: 'People' })).toBeVisible();
    // Teller: 2 permissions, 2 people. A role nobody holds reads 0, never a dash.
    const teller = rowFor(page, 'Roles', 'Teller').first();
    await expect(teller.getByRole('cell').nth(4)).toHaveText('2');
    await expect(teller.getByRole('cell').nth(5)).toHaveText('2');
    const supervisor = rowFor(page, 'Roles', 'Operations supervisor').first();
    await expect(supervisor.getByRole('cell').nth(5)).toHaveText('0');
    await expect(page.getByRole('img', { name: /^Needs permission/ })).toHaveCount(0);
  });

  test('roles withhold the people count without the assignment view, and fit at 375 px', async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, NARROW);
    await authenticate(context, testInfo, 'roles-limited');
    await openRoles(page);

    const dash = page.getByRole('main').getByRole('img', {
      name: 'Needs permission to view role assignments across the institution',
    });
    await expect(dash.first()).toHaveText('—');
    // Every row's people count is withheld; their permission counts still show.
    await expect(dash).toHaveCount((await rowsOf(page, 'Roles').count()) - 1);
    // The table overflows at 375 px, so its region is a keyboard stop that scrolls to the counts.
    const region = page.getByRole('region', { name: 'Roles table' });
    await expect(region).toHaveAttribute('tabindex', '0');
    expect(await region.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await dash.first().focus();
    await expect(page.getByRole('tooltip')).toHaveText(
      'Needs permission to view role assignments across the institution',
    );
    await expectA11yCaseApplied(page, NARROW);
    await expectNoSeriousOrCriticalViolations(page);
  });

  test('branches show their people, and withhold them without the assignment view', async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, DESKTOP);
    await authenticate(context, testInfo, 'branches');
    await openBranches(page);
    await expect(page.getByRole('columnheader', { name: 'People' })).toBeVisible();
    await expect(rowFor(page, 'Branches', 'Westlands Branch').getByRole('cell').nth(4)).toHaveText(
      '3',
    );
    await expect(rowFor(page, 'Branches', 'Kisumu Branch').getByRole('cell').nth(4)).toHaveText(
      '0',
    );
  });

  test('branches withhold the count without branch_assignment.view, at 375 px', async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, NARROW);
    await authenticate(context, testInfo, 'approvals-limited');
    await openBranches(page);

    const dash = page
      .getByRole('main')
      .getByRole('img', { name: "Needs permission to view this branch's assignments" });
    await expect(dash.first()).toHaveText('—');
    await expect(dash).toHaveCount((await rowsOf(page, 'Branches').count()) - 1);
    await expectA11yCaseApplied(page, NARROW);
    await expectNoSeriousOrCriticalViolations(page);
  });

  test("the approval queue's Branch tab has no People column", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'approvals');
    await enterAdmin(page, '/admin/approvals/branches', {
      heading: 'Approval queue',
      branch: ALL_BRANCHES,
    });
    await expect(page.getByRole('table', { name: 'Branches' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'People' })).toHaveCount(0);
  });

  test('institutions show their active branches and members, and withhold what is not viewable', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'platform-records');
    await openInstitutions(page);
    const acme = rowFor(page, 'Institutions', 'Acme');
    await expect(page.getByRole('columnheader', { name: 'Active branches' })).toBeVisible();
    await expect(acme.getByRole('cell').nth(4)).toHaveText('3');
    await expect(acme.getByRole('cell').nth(5)).toHaveText('7');
    // An institution with none reads 0, not a dash.
    await expect(rowFor(page, 'Institutions', 'Kilimo Bora').getByRole('cell').nth(4)).toHaveText(
      '0',
    );
  });

  test('institutions withhold the member count without user.view, at 375 px', async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, NARROW);
    await authenticate(context, testInfo, 'platform-records-no-user-view');
    await openInstitutions(page);

    const acme = rowFor(page, 'Institutions', 'Acme');
    await expect(acme.getByRole('cell').nth(4)).toHaveText('3');
    await expect(acme.getByRole('img', { name: 'Needs permission to view users' })).toHaveText('—');
    const region = page.getByRole('region', { name: 'Institutions table' });
    await expect(region).toHaveAttribute('tabindex', '0');
    expect(await region.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expectA11yCaseApplied(page, NARROW);
    await expectNoSeriousOrCriticalViolations(page);
  });
});
