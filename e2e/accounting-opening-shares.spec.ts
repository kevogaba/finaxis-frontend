import { expect, test, type Page } from '@playwright/test';
import { openingBatchSeedId } from './fake-api/routes/opening-balances.mts';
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

// Members' opening shares, a tab of an opening balance batch. The seed's draft has 30,000.00 of
// share capital at Head Office, where members add up to 25,000.00, and 15,000.00 at Westlands, which
// agrees. The most one member may hold is 30% of the capital.

const RECORD = `/accounting/opening-balances/${openingBatchSeedId(1)}`;
const TAB = `${RECORD}/member-shares`;
const HEADER = 'member_number,product_code,amount,first_paid_on';

const main = (page: Page) => page.getByRole('main');
const enter = (page: Page, path: string, heading: string | RegExp = /^Opening balances as of/) =>
  enterAdmin(page, path, { heading, branch: null });
const branches = (page: Page) => main(page).getByRole('table', { name: 'Share capital by branch' });
const members = (page: Page) =>
  main(page).getByRole('table', { name: "Members' shares", exact: true });
const field = (page: Page, name: string) => main(page).getByRole('textbox', { name });
const openDialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

async function choose(page: Page, csv: string) {
  await main(page)
    .getByLabel('CSV file')
    .setInputFiles({ name: 'shares.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
}

test('compares each branch with its members, and adding the missing one lets the batch be submitted', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-shares-as-preparer');
  await enter(page, RECORD);
  // Submitted as it is, the batch is refused and says where to look.
  await main(page).getByRole('button', { name: 'Submit for approval' }).click();
  await openDialog(page).getByRole('button', { name: 'Submit for approval' }).click();
  await expect(openDialog(page)).toContainText("Compare them on the Members' shares tab");
  await openDialog(page).getByRole('button', { name: 'Cancel' }).click();

  await main(page).getByRole('tab', { name: "Members' shares" }).click();
  await expect(mainText(page, /^One branch doesn't agree yet/)).toBeVisible();
  await expect(branches(page).getByRole('row', { name: /Head Office/ })).toContainText(
    /KES\s5,000\.00 missing/,
  );
  await expect(branches(page).getByRole('row', { name: /Westlands/ })).toContainText('None');
  await expect(members(page).getByRole('row')).toHaveCount(4);

  await main(page).getByRole('link', { name: 'Add member' }).click();
  await expect(page.getByRole('heading', { level: 1, name: "Add member's shares" })).toBeVisible();
  await field(page, 'Member number').fill('GF-999999');
  await main(page)
    .getByRole('combobox', { name: /Share product/ })
    .click();
  await page.getByRole('option', { name: /ORDINARY/ }).click();
  await field(page, 'Amount paid').fill('5000');
  await main(page).getByRole('button', { name: 'Save' }).click();
  await expect(mainText(page, /No admitted member who is staying has this number/)).toBeVisible();
  await field(page, 'Member number').fill('GF-000005');
  await main(page).getByRole('button', { name: 'Save' }).click();

  await expect(mainText(page, "Every branch agrees with its members' shares.")).toBeVisible();
  await expect(members(page).getByRole('row')).toHaveCount(5);
  await main(page).getByRole('button', { name: 'Submit for approval' }).click();
  await openDialog(page).getByRole('button', { name: 'Submit for approval' }).click();
  await expect(statusChip(page, 'Pending approval')).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'Add member' })).toHaveCount(0);
});

test("changes and removes a member's shares", async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'opening-shares-as-preparer');
  await enter(page, TAB);
  const edit = members(page)
    .getByRole('button', { name: /^Edit / })
    .first();
  await edit.click();
  await openDialog(page).getByLabel('Amount paid (KES)').fill('25000');
  await openDialog(page).getByLabel('First paid on').fill('2026-09-01');
  await openDialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(openDialog(page)).toContainText('Choose the opening date or an earlier day.');
  await openDialog(page).getByLabel('First paid on').fill('2019-02-14');
  await openDialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(openDialog(page)).toHaveCount(0);
  await expect(mainText(page, "Every branch agrees with its members' shares.")).toBeVisible();

  await members(page)
    .getByRole('button', { name: /^Remove / })
    .last()
    .click();
  await openDialog(page).getByRole('button', { name: 'Remove' }).click();
  await expect(openDialog(page)).toHaveCount(0);
  await expect(members(page).getByRole('row')).toHaveCount(3);
});

test('checks a file before it loads it, and loads nothing while a row is at fault', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-shares-as-preparer');
  await enter(page, `${TAB}/import`, "Load members' shares");
  const check = main(page).getByRole('button', { name: 'Check file' });
  await choose(page, `${HEADER}\r\nGF-000005,ORDINARY,5000,\r\nGF-000005,NONE,1,\r\n`);
  await check.click();
  await expect(
    main(page).getByRole('table', { name: 'Rows to correct' }).getByRole('row').nth(1),
  ).toContainText('No share product has this code.');

  await choose(page, `${HEADER}\r\nGF-000005,ORDINARY,20000,01-03-2020\r\n`);
  await check.click();
  await expect(mainText(page, /^1 row can be loaded/)).toBeVisible();
  await expect(mainText(page, /^Row 2 would leave a member with more/)).toBeVisible();
  await expect(mainText(page, /^Head Office: KES\s45,000\.00 for 3 accounts/)).toBeVisible();
  await main(page).getByRole('button', { name: "Load members' shares" }).click();
  await expect(members(page).getByRole('row')).toHaveCount(5);
  await expect(branches(page).getByRole('row', { name: /Head Office/ })).toContainText('too much');
});

test('lets someone who reads neither members nor products add one by number and code', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-shares-as-plain-preparer');
  await enter(page, TAB);
  await expect(mainText(page, /names need access to the member register/)).toBeVisible();
  await main(page).getByRole('link', { name: 'Add member' }).click();
  await field(page, 'Member number').fill('GF-000005');
  await field(page, 'Share product').fill('ORDINARY');
  await field(page, 'Amount paid').fill('5000');
  await main(page).getByRole('button', { name: 'Save' }).click();
  await expect(members(page).getByRole('row')).toHaveCount(5);
});

test('shows an approver the same figures, and nothing to change', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-shares-as-approver');
  await enter(page, TAB);
  await expect(mainText(page, "Every branch agrees with its members' shares.")).toBeVisible();
  await expect(members(page).getByRole('button')).toHaveCount(0);
  await expect(main(page).getByRole('link', { name: 'Load a file' })).toHaveCount(0);
  await page.goto(`${TAB}/new`);
  await expect(mainText(page, /access/i).first()).toBeVisible();
  await expect(main(page).getByRole('button', { name: 'Save' })).toHaveCount(0);
});

for (const a11yCase of A11Y_CASES) {
  test(`has no serious accessibility problem (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    page,
    context,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'opening-shares-as-preparer');
    await enter(page, TAB);
    const scan = async () => {
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    };
    await expect(members(page).getByRole('row')).toHaveCount(4);
    await scan();
    await members(page)
      .getByRole('button', { name: /^Edit / })
      .first()
      .click();
    await expect(openDialog(page)).toBeVisible();
    await scan();
    await page.goto(`${TAB}/new`);
    await expect(main(page).getByRole('button', { name: 'Save' })).toBeVisible();
    await scan();
    await page.goto(`${TAB}/import`);
    await choose(page, `${HEADER}\nGF-000005,ORDINARY,20000,\n`);
    await main(page).getByRole('button', { name: 'Check file' }).click();
    await expect(mainText(page, /^1 row can be loaded/)).toBeVisible();
    await scan();
  });
}
