import { expect, test, type Page } from '@playwright/test';
import { mappingSetSeedId } from './fake-api/routes/account-mappings.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  statusChip,
} from './support/admin';
import { authenticate, clickMuiOption, selectMuiOption } from './support/auth';

// Account mapping sets (completion slice 7a) in the browser. The seed is in
// fake-api/routes/account-mappings.mts: twelve sets, so ten a page gives two pages.

const SETS = '/accounting/mapping-sets';
const HEADING = 'Account mapping sets';
const setPath = (position: number) => `${SETS}/${mappingSetSeedId(position)}`;
const APPROVED = setPath(1);
const PENDING = setPath(2);
const RETURNED_DRAFT = setPath(4);
const OWN_PENDING = setPath(6);

const enter = (page: Page, path: string, heading: string) =>
  enterAdmin(page, path, { heading, branch: null });
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const codes = (page: Page) =>
  main(page).getByRole('table', { name: HEADING }).locator('tbody tr td:first-child a');

async function choose(page: Page, role: string, option: RegExp) {
  await main(page).getByRole('combobox', { name: role, exact: true }).click();
  await clickMuiOption(page.getByRole('option', { name: option }));
}

/** Continue to the named step of the form. */
async function goTo(page: Page, label: string) {
  const steps = ['The set', 'Cash', 'Loans', 'Fees', "Members' money", 'Reserves'];
  const at = (name: string) => main(page).getByRole('heading', { level: 2, name, exact: true });
  for (const [index, step] of steps.entries()) {
    if (step === label) break;
    if (!(await at(step).isVisible())) continue;
    await button(page, 'Continue').click();
    await expect(at(steps[index + 1] ?? label)).toBeVisible();
  }
  await expect(at(label)).toBeVisible();
}

test('the list pages, filters by status and keeps both in the URL', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-mapping-as-accountant');
  await enter(page, SETS, HEADING);
  await expect(codes(page)).toHaveCount(12);
  await page.goto(`${SETS}?size=10`);
  await expect(codes(page)).toHaveCount(10);
  await main(page).getByRole('button', { name: 'Go to next page' }).click();
  await expect(codes(page)).toHaveText(['OLD-2025', 'OLD-2026']);
  await expect(page).toHaveURL(/page=1/);

  await selectMuiOption(page, 'Status', /^Pending approval$/);
  await expect(codes(page)).toHaveText(['KE-LOANS-2', 'KE-SHARES-1']);
  await expect(page).toHaveURL(/status=PENDING_APPROVAL/);
  expect(page.url()).not.toContain('page=1');
});

test('a preparer creates a draft, submits it, and cannot approve it', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-mapping-as-all-roles');
  await enter(page, SETS, HEADING);
  await main(page).getByRole('link', { name: 'New mapping set' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New mapping set' })).toBeVisible();

  await main(page).getByRole('textbox', { name: 'Code', exact: true }).fill('KE-LOANS-1');
  await main(page).getByRole('textbox', { name: 'Name', exact: true }).fill('Kenya deposits');
  await goTo(page, 'Reserves');
  await button(page, 'Create draft').click();
  await expect(mainText(page, 'Choose an account for at least one role.')).toBeVisible();
  for (const label of ["Members' money", 'Fees', 'Loans', 'Cash']) {
    await button(page, 'Back').click();
    await expect(main(page).getByRole('heading', { level: 2, name: label })).toBeVisible();
  }
  await choose(page, 'Cash', /^1000-2\.2/);
  await goTo(page, 'Reserves');
  await button(page, 'Create draft').click();
  await expect(mainText(page, /Another set has this code/)).toBeVisible();
  await main(page).getByRole('textbox', { name: 'Code', exact: true }).fill('KE-DEPOSITS-1');
  await goTo(page, 'Cash');
  await expect(main(page).getByRole('combobox', { name: 'Cash', exact: true })).toHaveValue(
    /1000-2\.2/,
  );
  await goTo(page, 'Reserves');
  await button(page, 'Create draft').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Kenya deposits' })).toBeVisible();
  await expect(statusChip(page, 'Draft').first()).toBeVisible();

  await button(page, 'Submit for approval').click();
  await dialog(page).getByRole('button', { name: 'Submit for approval' }).click();
  await expect(statusChip(page, 'Pending approval').first()).toBeVisible();
  await expect(mainText(page, /someone else must approve/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
});

test('an approver is warned about roles with no account, then approves', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-mapping-as-approver');
  await enter(page, PENDING, 'Kenya loans with penalties');
  await button(page, 'Approve').click();
  await expect(dialog(page)).toContainText('23 roles have no account');
  await expect(dialog(page)).toContainText('Penalty income');
  await dialog(page).getByRole('button', { name: 'Approve' }).click();
  await expect(statusChip(page, 'Approved').first()).toBeVisible();
  await expect(mainText(page, /It can't be changed: to correct it, copy it/)).toBeVisible();
  // The person who approved a set can't retire it.
  await expect(mainText(page, /someone else must retire/i)).toBeVisible();
  await expect(page.getByRole('button', { name: /^More actions/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Retire', exact: true })).toHaveCount(0);
});

test('an approver returns a set with a reason', async ({ context, page }, testInfo) => {
  await authenticate(context, testInfo, 'accounting-mapping-as-approver');
  await enter(page, PENDING, 'Kenya loans with penalties');
  await button(page, 'Return to draft').click();
  await dialog(page).getByRole('textbox', { name: 'Reason' }).fill('Add penalty income');
  await dialog(page).getByRole('button', { name: 'Return to draft' }).click();
  await expect(mainText(page, 'Returned to draft: Add penalty income')).toBeVisible();
});

test('an approved set is copied to a new one, never edited', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-mapping-as-accountant');
  await enter(page, APPROVED, 'Kenya loans');
  await expect(main(page).getByRole('link', { name: 'Edit', exact: true })).toHaveCount(0);
  await main(page).getByRole('link', { name: 'Copy to a new set' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New mapping set' })).toBeVisible();
  await expect(main(page).getByRole('textbox', { name: 'Code', exact: true })).toHaveValue('');
  await main(page).getByRole('textbox', { name: 'Code', exact: true }).fill('KE-LOANS-9');
  await goTo(page, 'Loans');
  await expect(
    main(page).getByRole('combobox', { name: 'Loan principal', exact: true }),
  ).toHaveValue(/1000-1\.1/);

  await page.goto(`${APPROVED}/edit`);
  await expect(mainText(page, /Only a draft can be changed/)).toBeVisible();
});

test('the author edits a returned draft with the keyboard alone', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-mapping-as-accountant');
  await enter(page, RETURNED_DRAFT, 'Kenya savings');
  await main(page).getByRole('link', { name: 'Edit', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Edit mapping set' })).toBeVisible();

  await button(page, 'Continue').focus();
  await page.keyboard.press('Enter');
  const clearing = main(page).getByRole('combobox', { name: 'Clearing', exact: true });
  await clearing.focus();
  await page.keyboard.type('1000-2.2');
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(clearing).toHaveValue(/1000-2\.2/);
  for (const label of ['Loans', 'Fees', "Members' money", 'Reserves']) {
    await button(page, 'Continue').focus();
    await page.keyboard.press('Enter');
    await expect(main(page).getByRole('heading', { level: 2, name: label })).toBeVisible();
  }
  await button(page, 'Save changes').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Kenya savings' })).toBeVisible();
  await expect(
    main(page)
      .getByRole('table', { name: 'Accounts by role' })
      .getByRole('row', { name: /^Clearing/ }),
  ).toContainText('1000-2.2');
});

test('a reader without the chart still sees the set', async ({ context, page }, testInfo) => {
  await authenticate(context, testInfo, 'accounting-mapping-reader');
  await enter(page, APPROVED, 'Kenya loans');
  await expect(main(page).getByRole('table', { name: 'Accounts by role' })).toBeVisible();
  await expect(button(page, 'Retire')).toHaveCount(0);
});

test.describe('accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    for (const [name, path, heading] of [
      ['list', SETS, HEADING],
      ['record', OWN_PENDING, 'Kenya share accounts'],
      ['form', `${SETS}/new`, 'New mapping set'],
    ] as const) {
      test(`the ${name} has no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await authenticate(context, testInfo, 'accounting-mapping-as-all-roles');
        await applyA11yCase(page, a11yCase);
        await enter(page, path, heading);
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  }
});
