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

const PATH = '/loans/approval-rules';
const STANDARD = `${PATH}/${LOAN_IDS.policy}`;
const LARGE = `${PATH}/${LOAN_IDS.pendingPolicy}`;
const STANDARD_TITLE = 'Standard loans, version 1';
const LARGE_TITLE = 'Large loans, version 1';
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const openDialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const act = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const next = (page: Page) => act(page, 'Continue').click();

interface StageToAdd {
  happens: string;
  people: string;
  above?: string;
  upTo?: string;
  onlyFor?: string;
}

async function addStage(page: Page, { happens, people, above, upTo, onlyFor }: StageToAdd) {
  await act(page, 'Add stage').click();
  const dialog = page.getByRole('dialog', { name: 'Add stage' });
  await dialog.getByRole('combobox', { name: /What happens/ }).click();
  await page.getByRole('option', { name: happens }).click();
  if (above !== undefined) await dialog.getByRole('textbox', { name: /Loans above/ }).fill(above);
  if (upTo !== undefined) await dialog.getByRole('textbox', { name: /Up to/ }).fill(upTo);
  if (onlyFor !== undefined) await dialog.getByRole('checkbox', { name: onlyFor }).check();
  await dialog.getByRole('textbox', { name: /How many people/ }).fill(people);
  await dialog.getByRole('button', { name: 'Add stage' }).click();
  await expect(dialog).toHaveCount(0);
}

test.describe('loan approval rules', () => {
  test('lists who decides, filters by status and opens the rules', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loans-pending');
    await enterAdmin(page, PATH, { heading: 'Approval rules' });
    const rows = main(page).getByRole('row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toContainText('LARGE, version 1');
    await expect(rows.nth(2)).toContainText('Credit committee: above KES');
    await expect(rows.nth(2)).toContainText('Board: only loans to insiders');

    await main(page).getByRole('combobox', { name: 'Status' }).click();
    await page.getByRole('option', { name: 'Approved' }).click();
    await expect(rows).toHaveCount(2);
    await main(page).getByRole('link', { name: 'Standard loans' }).click();
    await expect(heading(page, STANDARD_TITLE)).toBeVisible();
    await expect(
      main(page).getByRole('table', { name: 'Stages', exact: true }).getByRole('row'),
    ).toHaveCount(4);
  });

  test('tries a loan on the rules, and keeps the question in the address', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loans');
    await enterAdmin(page, STANDARD, { heading: STANDARD_TITLE });
    const answer = main(page).getByRole('table', { name: /^Stages of a loan of/ });
    await main(page)
      .getByRole('textbox', { name: /Amount/ })
      .fill('250000');
    await act(page, 'Show the stages').click();
    await expect(answer.getByRole('row')).toHaveCount(2);
    await expect(answer).toContainText('Credit committee');

    await main(page).getByRole('checkbox', { name: 'An insider' }).check();
    await main(page).getByRole('checkbox', { name: 'A top-up of a running loan' }).check();
    await act(page, 'Show the stages').click();
    await expect(answer.getByRole('row')).toHaveCount(3);
    await expect(answer).toContainText('Board');
    expect(new URL(page.url()).searchParams.get('kind')).toBe('INSIDER,TOP_UP');

    await main(page)
      .getByRole('textbox', { name: /Amount/ })
      .fill('0');
    await act(page, 'Show the stages').click();
    await expect(main(page).getByRole('textbox', { name: /Amount/ })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  test('proposes new rules, once every amount has somebody who decides', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loans-no-policies');
    await enterAdmin(page, PATH, { heading: 'Approval rules' });
    await expect(mainText(page, 'No approval rules')).toBeVisible();
    await main(page).getByRole('link', { name: 'New approval rules' }).first().click();
    await expect(heading(page, 'New approval rules')).toBeVisible();
    await main(page).getByRole('textbox', { name: 'Name' }).fill('Small loans');
    await main(page).getByRole('textbox', { name: 'Code' }).fill('small');
    await main(page)
      .getByLabel(/Start date/)
      .fill('2027-01-01');
    await next(page);

    const stages = main(page).getByRole('group', { name: 'Stages', exact: true });
    await next(page);
    await expect(stages.getByRole('alert')).toContainText('Add at least one stage');
    await addStage(page, { happens: 'Approval within a limit', upTo: '50000', people: '1' });
    await next(page);
    await expect(stages.getByRole('alert')).toContainText('nobody who decides');
    await addStage(page, { happens: 'Credit committee', above: '50000', people: '3' });
    await next(page);
    await expect(stages.getByRole('alert')).toContainText('The board must decide');
    await addStage(page, { happens: 'Board', onlyFor: 'Loans to insiders', people: '2' });
    await expect(main(page).getByRole('group', { name: /^3\. Board/ })).toContainText('2 people');
    await next(page);

    await expect(
      main(page).getByRole('table', { name: 'Stages', exact: true }).getByRole('row'),
    ).toHaveCount(4);
    await act(page, 'Send for approval').click();
    await expect(heading(page, 'Small loans, version 1')).toBeVisible();
    await expect(statusChip(page, 'Pending approval')).toBeVisible();
    await expect(act(page, 'Approve')).toHaveCount(0);
    await expect(act(page, 'Withdraw')).toBeVisible();
  });

  test('proposes the next version from the approved one, and shows both to who decides', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loans-self-approval');
    await enterAdmin(page, STANDARD, { heading: STANDARD_TITLE });
    await main(page).getByRole('link', { name: 'Propose a new version' }).click();
    await expect(heading(page, 'Propose a new version')).toBeVisible();
    await expect(main(page).getByRole('textbox', { name: 'Code' })).toBeDisabled();
    await main(page)
      .getByLabel(/Start date/)
      .fill('2027-01-01');
    await next(page);
    await main(page)
      .getByRole('button', { name: /^Change 2\. Credit committee/ })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Change stage' });
    await dialog.getByRole('textbox', { name: /How many people/ }).fill('5');
    await dialog.getByRole('button', { name: 'Keep change' }).click();
    await next(page);
    await act(page, 'Send for approval').click();

    await expect(heading(page, 'Standard loans, version 2')).toBeVisible();
    await expect(main(page).getByRole('table', { name: 'Stages', exact: true })).toContainText(
      '5 people',
    );
    await expect(main(page).getByRole('table', { name: 'Stages approved now' })).toContainText(
      '3 people',
    );
    // The institution lets one person do both.
    await act(page, 'Approve').click();
    await openDialog(page).getByRole('button', { name: 'Approve' }).click();
    await expect(statusChip(page, 'Approved')).toBeVisible();
    await page.goto(STANDARD);
    await expect(statusChip(page, 'Superseded')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Propose a new version' })).toHaveCount(0);

    // An old link follows the last approved version, and version 1 still applies until 2027.
    await page.goto(`${PATH}/new?from=${STANDARD.split('/').at(-1) ?? ''}`);
    await expect(heading(page, 'Propose a new version')).toBeVisible();
    await main(page)
      .getByLabel(/Start date/)
      .fill('2027-02-01');
    await next(page);
    await expect(main(page).getByRole('group', { name: /^2\. Credit committee/ })).toContainText(
      '5 people',
    );
    await next(page);
    await act(page, 'Send for approval').click();
    await expect(heading(page, 'Standard loans, version 3')).toBeVisible();
    await expect(main(page).getByRole('table', { name: 'Stages approved now' })).toContainText(
      '5 people',
    );
    await expect(main(page).getByRole('table', { name: 'Stages in force today' })).toContainText(
      '3 people',
    );
  });

  test('rejects with a reason, and the proposer only withdraws', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loans-pending');
    await enterAdmin(page, LARGE, { heading: LARGE_TITLE });
    await act(page, 'Reject').click();
    await openDialog(page)
      .getByRole('textbox', { name: /Reason/ })
      .fill('The committee is too small');
    await openDialog(page).getByRole('button', { name: 'Reject' }).click();
    await expect(statusChip(page, 'Rejected')).toBeVisible();
    await expect(mainText(page, 'The committee is too small')).toBeVisible();
  });

  test('tells the proposer that somebody else decides', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loans-own-pending');
    await enterAdmin(page, LARGE, { heading: LARGE_TITLE });
    await expect(act(page, 'Approve')).toHaveCount(0);
    await expect(act(page, 'Reject')).toHaveCount(0);
    await expect(mainText(page, /[Ss]omeone else/)).toBeVisible();
    await act(page, 'Withdraw').click();
    await openDialog(page).getByRole('button', { name: 'Withdraw' }).click();
    await expect(statusChip(page, 'Withdrawn')).toBeVisible();
  });

  test('offers a reader nothing to change', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loans-reader');
    await enterAdmin(page, PATH, { heading: 'Approval rules' });
    await expect(main(page).getByRole('link', { name: 'New approval rules' })).toHaveCount(0);
    await main(page).getByRole('link', { name: 'Large loans' }).click();
    await expect(heading(page, LARGE_TITLE)).toBeVisible();
    await expect(act(page, 'Approve')).toHaveCount(0);
    await page.goto(`${PATH}/new`);
    await expect(mainText(page, /doesn't let you propose/)).toBeVisible();
  });
});

for (const a11yCase of A11Y_CASES) {
  test(`approval rules have no serious accessibility violation (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    context,
    page,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'loans');
    await enterAdmin(page, PATH, { heading: 'Approval rules' });
    await expectA11yCaseApplied(page, a11yCase);
    await expectNoSeriousOrCriticalViolations(page);
    await page.goto(`${STANDARD}?amount=5000`);
    await expect(heading(page, STANDARD_TITLE)).toBeVisible();
    await expect(main(page).getByRole('table', { name: /^Stages of a loan of/ })).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
    await page.goto(`${PATH}/new?from=${LOAN_IDS.policy}`);
    await main(page)
      .getByLabel(/Start date/)
      .fill('2027-01-01');
    await next(page);
    await act(page, 'Add stage').click();
    await expect(page.getByRole('dialog', { name: 'Add stage' })).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
  });
}
