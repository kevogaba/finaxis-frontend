import { expect, test, type Page } from '@playwright/test';
import { LOAN_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  statusChip,
} from './support/admin';
import { authenticate } from './support/auth';

const INSIDERS = '/loans/insiders';
const CAPITAL = '/loans/core-capital';
const LISTS = 'Insiders and capital';
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });
const openDialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const act = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const confirm = (page: Page, name: string) =>
  openDialog(page).getByRole('button', { name, exact: true }).click();
const choose = async (page: Page, label: RegExp, option: string) => {
  await main(page).getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option }).click();
};

test.describe('the register of insiders', () => {
  test('lists who stands close to the society, and filters by status', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loans');
    await enterAdmin(page, INSIDERS, { heading: LISTS });
    const rows = main(page).getByRole('table', { name: 'Insiders' }).getByRole('row');
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(2)).toContainText('Husband or wife of');
    await expect(rows.nth(2)).toContainText('waits for approval');
    await expect(rows.nth(3)).toContainText('Board member');
    await choose(page, /Status/, 'Pending approval');
    await expect(rows).toHaveCount(2);
    await rows.nth(1).getByRole('link').click();
    await expect(mainText(page, 'Committee member').first()).toBeVisible();
    await act(page, 'Approve').click();
    await confirm(page, 'Approve');
    await expect(statusChip(page, 'Approved')).toBeVisible();
  });

  test('adds a relative, found by number, with their staff login', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loans');
    await enterAdmin(page, INSIDERS, { heading: LISTS });
    await main(page).getByRole('link', { name: 'Add an insider' }).click();
    await expect(heading(page, 'Add an insider')).toBeVisible();
    const number = main(page).getByRole('textbox', { name: 'Member number', exact: true });
    await number.fill('GF-999999');
    await expect(main(page).getByRole('combobox', { name: /How they are related/ })).toHaveCount(0);
    await choose(page, /Why they are an insider/, 'Relative or business of an insider');
    await main(page)
      .getByRole('textbox', { name: /insider's member number/ })
      .fill('GF-000004');
    await choose(page, /How they are related/, 'Child');
    await main(page).getByLabel('Since').fill('2026-01-01');
    await act(page, 'Send for approval').click();
    await expect(number).toHaveAttribute('aria-invalid', 'true');

    await number.fill('GF-000001');
    await main(page)
      .getByRole('combobox', { name: /Staff login/ })
      .fill('backend');
    await page.getByRole('option', { name: /Backend Jane/ }).click();
    await act(page, 'Send for approval').click();
    await expect(statusChip(page, 'Pending approval')).toBeVisible();
    await expect(mainText(page, /^Child of /).first()).toBeVisible();
    await expect(main(page)).toContainText(/Staff login\s*(You|Backend Jane)/);
    expect(page.url()).not.toContain('GF-');
    await expect(act(page, 'Approve')).toHaveCount(0);
    await act(page, 'Withdraw').click();
    await confirm(page, 'Withdraw');
    await expect(statusChip(page, 'Withdrawn')).toBeVisible();
  });

  test('ends an entry with a second person', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loans-pending');
    await enterAdmin(page, `${INSIDERS}/${LOAN_IDS.relative}`, { heading: /./ });
    await act(page, 'Approve the end date').click();
    await confirm(page, 'Approve the end date');
    await expect(mainText(page, 'End approved by')).toBeVisible();
    await expect(act(page, 'Set an end date')).toHaveCount(0);

    await page.goto(`${INSIDERS}/${LOAN_IDS.boardMember}`);
    await act(page, 'Set an end date').click();
    const day = openDialog(page).getByLabel('Last day');
    await day.fill('2020-01-01');
    await confirm(page, 'Send for approval');
    await expect(day).toHaveAttribute('aria-invalid', 'true');
    await day.fill('2026-12-31');
    await confirm(page, 'Send for approval');
    await expect(mainText(page, /waits for approval/)).toBeVisible();
    // Whoever asked may drop it, and somebody else agrees to it.
    await expect(act(page, 'Approve the end date')).toHaveCount(0);
    await act(page, 'Keep without an end').click();
    await confirm(page, 'Keep without an end');
    await expect(act(page, 'Set an end date')).toBeVisible();
  });

  test('offers a reader nothing to change', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loans-reader');
    await enterAdmin(page, INSIDERS, { heading: LISTS });
    await expect(main(page).getByRole('link', { name: 'Add an insider' })).toHaveCount(0);
    await page.goto(`${INSIDERS}/${LOAN_IDS.pendingInsider}`);
    await expect(statusChip(page, 'Pending approval')).toBeVisible();
    await expect(act(page, 'Approve')).toHaveCount(0);
    await page.goto(`${INSIDERS}/new`);
    await expect(mainText(page, /doesn't let you add/)).toBeVisible();
    await page.goto(`${CAPITAL}/new`);
    await expect(mainText(page, /doesn't let you add/)).toBeVisible();
  });
});

test.describe('core capital', () => {
  test('says the most one member may owe, from the figure in use', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loans-pending');
    await enterAdmin(page, INSIDERS, { heading: LISTS });
    await page.getByRole('tab', { name: 'Core capital', exact: true }).click();
    await expect(mainText(page, /8,400,000\.00, which is 10%/)).toBeVisible();
    await expect(mainText(page, /21,000,000\.00, which is 25%/)).toBeVisible();
    await main(page)
      .getByRole('link', { name: /30 Jun/ })
      .click();
    await expect(heading(page, /88,250,000\.00/)).toBeVisible();
    await expect(mainText(page, /84,000,000\.00, as at/)).toBeVisible();
    await act(page, 'Approve').click();
    await confirm(page, 'Approve');
    await expect(statusChip(page, 'Approved')).toBeVisible();
    await page.goto(CAPITAL);
    await expect(mainText(page, /8,825,000\.00, which is 10%/)).toBeVisible();
  });

  test('adds the first figure, which somebody else approves', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loans-empty');
    await enterAdmin(page, CAPITAL, { heading: LISTS });
    await expect(mainText(page, /no loan application can be checked/)).toBeVisible();
    await page.goto(`${CAPITAL}/new`);
    await main(page).getByLabel('As at').fill('2030-12-31');
    await main(page)
      .getByRole('textbox', { name: /Core capital/ })
      .fill('84000000');
    await main(page)
      .getByRole('textbox', { name: /Where it comes from/ })
      .fill('Audited accounts 2025');
    await act(page, 'Send for approval').click();
    await expect(main(page).getByLabel('As at')).toHaveAttribute('aria-invalid', 'true');
    await main(page).getByLabel('As at').fill('2025-12-31');
    await act(page, 'Send for approval').click();
    await expect(statusChip(page, 'Pending approval')).toBeVisible();
    await expect(act(page, 'Approve')).toHaveCount(0);
    await page.goto(`${CAPITAL}/new`);
    await expect(mainText(page, 'Another figure is waiting')).toBeVisible();
  });

  test('says when the regulatory pack has no limit', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loans-no-borrower-limits');
    await enterAdmin(page, CAPITAL, { heading: LISTS });
    await expect(mainText(page, /pack is missing a limit/)).toBeVisible();
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`insiders and capital have no serious accessibility violation (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'loans-pending');
    await enterAdmin(page, INSIDERS, { heading: LISTS });
    await expectA11yCaseApplied(page, a11yCase);
    await expectNoSeriousOrCriticalViolations(page);
    for (const path of [
      CAPITAL,
      `${INSIDERS}/${LOAN_IDS.relative}`,
      `${INSIDERS}/new`,
      `${CAPITAL}/${LOAN_IDS.pendingCapital}`,
    ]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
    }
  });
}
