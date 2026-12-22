import { expect, test, type Page } from '@playwright/test';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const PATH = '/admin/authority-limits';
const NEW_PATH = `${PATH}/new`;

// The `authority-limits-actions` scenario: the checker's pending approve and reject proposals, and
// Jane's own pending withdrawal (the seeded pending USER limit).
const CHECKER_APPROVE = '18500000-0000-4000-8000-000000000004';
const CHECKER_REJECT = '18500000-0000-4000-8000-000000000005';
const JANES_PENDING = '18500000-0000-4000-8000-000000000002';

/** The open decision dialog: a primary confirmation is a dialog, a destructive one an alertdialog. */
const openDialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

const enterNew = (page: Page) => enterAdmin(page, NEW_PATH, { heading: 'New authority limit' });

/** Picks an option of a MUI select (its combobox names it by label). */
async function pick(page: Page, field: string, option: string) {
  await page.getByRole('main').getByRole('combobox', { name: field, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test.describe('authority limits (propose, approve, reject, withdraw)', () => {
  test('proposes a role limit from the New limit page, and lands on the pending record', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'authority-limits');
    await enterAdmin(page, PATH, { heading: 'Authority limits' });
    await page.getByRole('main').getByRole('link', { name: 'New limit' }).click();
    await expect(page).toHaveURL(/\/admin\/authority-limits\/new$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'New authority limit' }),
    ).toBeVisible();

    await pick(page, 'Act', 'Approve journals');
    await page.getByRole('main').getByRole('combobox', { name: 'Role' }).click();
    await page.getByRole('option', { name: 'Tenant admin', exact: true }).click();
    await page.getByRole('main').getByLabel('Maximum amount').fill('300000');
    await page.getByRole('main').getByLabel('In force from').fill('2027-03-01');
    await page.getByRole('main').getByRole('button', { name: 'Propose limit' }).click();

    await expect(page).toHaveURL(/\/admin\/authority-limits\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Authority limit' })).toBeVisible();
    await expect(mainText(page, 'Pending')).toBeVisible();
    await expect(mainText(page, 'KES 300,000.00')).toBeVisible();
  });

  test('refuses an empty amount on the form, naming the field, and proposes nothing', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'authority-limits');
    await enterNew(page);

    await page.getByRole('main').getByRole('button', { name: 'Propose limit' }).click();
    await expect(page.getByRole('main').getByLabel('Maximum amount')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(page).toHaveURL(/\/admin\/authority-limits\/new$/);
  });

  test('approves a checker proposal from its record, behind a confirmation', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'authority-limits-actions');
    await enterAdmin(page, `${PATH}/${CHECKER_APPROVE}`, { heading: 'Authority limit' });

    await expect(mainText(page, 'Pending')).toBeVisible();
    await page.getByRole('main').getByRole('button', { name: 'Approve', exact: true }).click();
    const dialog = openDialog(page);
    await expect(dialog.getByText('Approve this limit?')).toBeVisible();
    await dialog.getByRole('button', { name: 'Approve', exact: true }).click();

    await expect(mainText(page, 'Approved')).toBeVisible();
    await expect(page.getByRole('main').getByRole('button', { name: 'Approve' })).toHaveCount(0);
  });

  test('rejects a checker proposal with its reason from the reason dialog', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'authority-limits-actions');
    await enterAdmin(page, `${PATH}/${CHECKER_REJECT}`, { heading: 'Authority limit' });

    await page.getByRole('main').getByRole('button', { name: 'Reject', exact: true }).click();
    const dialog = openDialog(page);
    await dialog
      .getByRole('textbox', { name: 'Reason for rejecting', exact: true })
      .fill('Too high for the role.');
    await dialog.getByRole('button', { name: 'Reject', exact: true }).click();

    await expect(mainText(page, 'Rejected')).toBeVisible();
    await expect(mainText(page, 'Too high for the role.')).toBeVisible();
  });

  test('blocks the proposer from approving their own limit, with the reason said, and lets them withdraw it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'authority-limits-actions');
    await enterAdmin(page, `${PATH}/${JANES_PENDING}`, { heading: 'Authority limit' });

    const main = page.getByRole('main');
    await expect(main.getByRole('button', { name: 'Approve', exact: true })).toBeDisabled();
    await expect(
      mainText(page, 'You proposed this limit, so someone else must decide it.'),
    ).toBeVisible();

    await main.getByRole('button', { name: 'Withdraw', exact: true }).click();
    await openDialog(page).getByRole('button', { name: 'Withdraw', exact: true }).click();
    await expect(mainText(page, 'Withdrawn')).toBeVisible();
  });

  test.describe('accessibility', () => {
    for (const a11yCase of A11Y_CASES) {
      test(`the New limit page has no serious a11y violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await applyA11yCase(page, a11yCase);
        await authenticate(context, testInfo, 'authority-limits');
        await enterNew(page);
        await expect(page.getByRole('main').getByLabel('Maximum amount')).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      });
    }
  });
});
