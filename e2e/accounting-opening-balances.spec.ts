import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { openingBatchSeedId } from './fake-api/routes/opening-balances.mts';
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
import { authenticate, clickMuiOption, selectMuiOption } from './support/auth';

// Opening balances in the browser, against the e2e fake API. Each test mints its own run. The seed
// (fake-api/routes/opening-balances.mts) is one open batch, by scenario: a rejected draft of 131
// lines, one waiting for approval, or one posted. The business date is 07-09-2026.

const LIST = '/accounting/opening-balances';
const RECORD = `${LIST}/${openingBatchSeedId(1)}`;
const LINES = `${RECORD}/lines`;
const IMPORT = `${RECORD}/import`;
const LIST_HEADING = 'Opening balances';
const RECORD_HEADING = /^Opening balances as of/;
const LINES_TABLE = 'Opening balance lines';
const EDITOR_TABLE = 'Edit opening balance lines';

const enter = (page: Page, path: string, heading: string | RegExp) =>
  enterAdmin(page, path, { heading, branch: null });

const main = (page: Page) => page.getByRole('main');
const bodyRows = (page: Page, table: string) =>
  main(page).getByRole('table', { name: table, exact: true }).locator('tbody tr');
const field = (page: Page, label: string) => main(page).getByLabel(label, { exact: true });
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const confirm = (page: Page, name: string) =>
  dialog(page).getByRole('button', { name, exact: true });
const totals = (page: Page) => main(page).getByRole('status', { name: 'Totals' });

async function chooseAccount(page: Page, line: number, search: string, option: RegExp) {
  await main(page)
    .getByRole('combobox', { name: `Account, line ${String(line)}`, exact: true })
    .fill(search);
  await clickMuiOption(page.getByRole('option', { name: option }));
}

test('creates a draft, enters lines with a foreign one, and submits it', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-empty-as-preparer');
  await enter(page, LIST, LIST_HEADING);
  await expect(mainText(page, 'No opening balances')).toBeVisible();

  await button(page, 'New opening balances').click();
  await dialog(page).getByLabel('Opening date').fill('2026-09-07');
  await confirm(page, 'Create draft').click();
  await expect(
    dialog(page).getByText("Choose a date before the organisation's business date."),
  ).toBeVisible();
  await dialog(page).getByLabel('Opening date').fill('2026-08-31');
  await dialog(page).getByLabel('Description').fill('From the old system');
  await confirm(page, 'Create draft').click();
  await expect(page.getByRole('heading', { level: 1, name: RECORD_HEADING })).toBeVisible();
  await expect(statusChip(page, 'Draft')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Submit for approval' })).toHaveCount(0);
  await expect(mainText(page, 'Add at least two lines before you submit.')).toBeVisible();

  await main(page).getByRole('link', { name: 'Edit lines' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Edit lines' })).toBeVisible();
  // Nothing is sent while the browser can see what is missing.
  await button(page, 'Save lines').click();
  const problems = main(page).getByRole('alert').filter({ hasText: 'Nothing has been saved.' });
  await expect(problems).toBeFocused();
  await button(page, 'Go to line 2').click();
  await expect(main(page).getByRole('combobox', { name: 'Account, line 2' })).toBeFocused();

  await chooseAccount(page, 1, '1000-3.2', /^1000-3\.2/);
  await field(page, 'Amount in USD, line 1').fill('1000');
  await field(page, 'Rate, line 1').fill('129.5');
  await chooseAccount(page, 2, '3000-1.1', /^3000-1\.1/);
  await field(page, 'Amount in KES, line 2').fill('129000');
  await expect(totals(page)).toContainText('Debits are higher by KES 500.00.');
  await field(page, 'Amount in KES, line 2').fill('129500');
  await expect(totals(page)).toContainText('Debits and credits are equal.');
  await button(page, 'Save lines').click();

  await expect(page.getByRole('heading', { level: 1, name: RECORD_HEADING })).toBeVisible();
  await expect(bodyRows(page, LINES_TABLE)).toHaveCount(2);
  await button(page, 'Submit for approval').click();
  await confirm(page, 'Submit for approval').click();
  await expect(statusChip(page, 'Pending approval')).toBeVisible();
  await expect(mainText(page, /someone else must approve them/)).toBeVisible();

  await page.goto(LIST);
  await button(page, 'New opening balances').click();
  await confirm(page, 'Create draft').click();
  await expect(dialog(page).getByRole('alert')).toContainText(
    'Your organisation already has opening balances',
  );
});

test('says what would be refused before submitting, and takes back what waits', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-draft-as-preparer');
  await enter(page, RECORD, RECORD_HEADING);
  await expect(mainText(page, 'These can be submitted for approval as they are.')).toBeVisible();
  await headerMenuItem(page, 'opening balances', 'Edit details');
  await dialog(page).getByLabel('Opening date').fill('2026-06-30');
  await confirm(page, 'Save details').click();
  const wrong = main(page).getByRole('list', { name: 'What stands in the way' });
  await expect(wrong).toContainText("The opening date's fiscal period is closed.");
  await headerMenuItem(page, 'opening balances', 'Edit details');
  await dialog(page).getByLabel('Opening date').fill('2026-08-31');
  await confirm(page, 'Save details').click();
  await expect(wrong).toHaveCount(0);

  await button(page, 'Submit for approval').click();
  await confirm(page, 'Submit for approval').click();
  await expect(statusChip(page, 'Pending approval')).toBeVisible();
  await button(page, 'Withdraw').click();
  await confirm(page, 'Withdraw').click();
  await expect(statusChip(page, 'Draft')).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'Edit lines' })).toBeVisible();
});

test('says why opening balances cannot start once journals are posted', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-after-trading-as-preparer');
  await enter(page, LIST, LIST_HEADING);
  await button(page, 'New opening balances').click();
  await confirm(page, 'Create draft').click();
  await expect(dialog(page).getByRole('alert')).toContainText(
    'Other journals have already been posted',
  );
});

test('filters and pages the list in the URL', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'opening-draft-as-preparer');
  await enter(page, LIST, LIST_HEADING);
  await expect(bodyRows(page, LIST_HEADING)).toHaveCount(10);
  await page.goto(`${LIST}?page=1`);
  await expect(bodyRows(page, LIST_HEADING)).toHaveCount(3);
  await selectMuiOption(page, 'Status', /^Draft$/);
  await expect(page).toHaveURL(/status=DRAFT/);
  await expect(bodyRows(page, LIST_HEADING)).toHaveCount(1);
});

test('shows a rejection first, and edits every line of a long draft', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-draft-as-preparer');
  await enter(page, RECORD, RECORD_HEADING);
  await expect(main(page).getByRole('note')).toContainText('Rejected: changes needed');
  await expect(main(page).getByRole('note')).toContainText('The equity figure needs a source.');
  await expect(bodyRows(page, LINES_TABLE)).toHaveCount(20);

  await main(page).getByRole('link', { name: 'Edit lines' }).click();
  // All 131 are held; 25 are on the page.
  await expect(mainText(page, '1–25 of 131', { exact: true })).toBeVisible();
  await expect(bodyRows(page, EDITOR_TABLE)).toHaveCount(25);
  await field(page, 'Find an account').fill('3000-1.1');
  await expect(bodyRows(page, EDITOR_TABLE)).toHaveCount(1);
  await field(page, 'Amount in KES, line 131').fill('129000');
  await field(page, 'Find an account').fill('');
  await button(page, 'Remove line 1').click();
  await expect(totals(page)).toContainText('Debits and credits are equal.');
  await button(page, 'Save lines').click();

  await expect(page.getByRole('heading', { level: 1, name: RECORD_HEADING })).toBeVisible();
  await expect(main(page)).toContainText('KES 129,000.00');
  await page.goto(`${RECORD}?page=6`);
  await expect(bodyRows(page, LINES_TABLE)).toHaveCount(10);
});

test('leaving unsaved lines or a chosen file asks first, unless the link says so', async ({
  page,
  context,
}, testInfo) => {
  const question = page.getByRole('alertdialog', { name: 'Leave without saving?' });
  const overview = page
    .getByRole('navigation', { name: 'Accounting' })
    .getByRole('link', { name: 'Overview', exact: true });
  const askThenStay = async () => {
    await overview.click();
    await question.getByRole('button', { name: 'Stay on this page' }).click();
    await expect(question).toHaveCount(0);
  };
  await authenticate(context, testInfo, 'opening-draft-as-preparer');
  await enter(page, LINES, 'Edit lines');
  await field(page, 'Amount in KES, line 1').fill('5');
  await askThenStay();
  await expect(field(page, 'Amount in KES, line 1')).toHaveValue('5');
  await main(page).getByRole('link', { name: 'Leave without saving' }).click();
  await expect(page.getByRole('heading', { level: 1, name: RECORD_HEADING })).toBeVisible();

  await headerMenuItem(page, 'opening balances', 'Import lines');
  await expect(page.getByRole('heading', { level: 1, name: 'Import CSV' })).toBeVisible();
  await chooseFile(page, ['1000-1.2,,KES,DEBIT,500.00,,']);
  await expect(mainText(page, 'balances.csv: 1 line after the header.')).toBeVisible();
  await askThenStay();
  await main(page).getByRole('link', { name: 'Leave without importing' }).click();
  await expect(page.getByRole('heading', { level: 1, name: RECORD_HEADING })).toBeVisible();
  await expect(question).toHaveCount(0);
});

test('refuses a save made from an older version of the lines', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-draft-as-preparer');
  await enter(page, LINES, 'Edit lines');
  const other = await context.newPage();
  await other.goto(RECORD);
  await headerMenuItem(other, 'opening balances', 'Edit details');
  await dialog(other).getByLabel('Description').fill('Changed elsewhere');
  await confirm(other, 'Save details').click();
  await expect(mainText(other, 'Changed elsewhere').first()).toBeVisible();

  await field(page, 'Amount in KES, line 1').fill('2000');
  await button(page, 'Save lines').click();
  await expect(main(page).getByRole('alert')).toContainText('changed after you opened this page');
  await main(page).getByRole('link', { name: 'Reload the lines' }).click();
  await expect(field(page, 'Amount in KES, line 1')).toHaveValue('1000.00');
});

// Next answers a repeated GET in one render from memory unless told not to, so only the browser
// proves that the editor's second read of the version reaches the platform.
test('opens no editor on lines that changed while they loaded', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-moving-as-preparer');
  await enter(page, LINES, 'Edit lines');
  await expect(mainText(page, /changed while the lines were loading/)).toBeVisible();
  await expect(button(page, 'Save lines')).toHaveCount(0);
  await main(page).getByRole('link', { name: 'Load the lines again' }).click();
  await expect(field(page, 'Amount in KES, line 1')).toHaveValue('1000.00');
});

test('names the line the platform refuses, and keeps what was typed', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-empty-as-preparer');
  await enter(page, LIST, LIST_HEADING);
  await button(page, 'New opening balances').click();
  await confirm(page, 'Create draft').click();
  await main(page).getByRole('link', { name: 'Edit lines' }).click();
  await chooseAccount(page, 1, '1000-3.2', /^1000-3\.2/);
  await field(page, 'Amount in USD, line 1').fill('0.01');
  await field(page, 'Rate, line 1').fill('0.1');
  await chooseAccount(page, 2, '3000-1.1', /^3000-1\.1/);
  await field(page, 'Amount in KES, line 2').fill('5');
  await button(page, 'Save lines').click();
  const problems = main(page).getByRole('table', { name: 'Lines to correct' });
  await expect(problems.locator('tbody tr')).toHaveCount(1);
  await expect(problems).toContainText('converts to less than the smallest unit');
  await expect(field(page, 'Amount in USD, line 1')).toHaveValue('0.01');
});

const CSV_HEADER =
  'account_code,branch_code,currency,direction,amount,exchange_rate,subledger_item_count';

async function chooseFile(page: Page, rows: readonly string[], header = CSV_HEADER) {
  await main(page)
    .getByLabel('CSV file', { exact: true })
    .setInputFiles({
      name: 'balances.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from([header, ...rows, ''].join('\r\n')),
    });
}

test('imports a CSV file, correcting the rows that are refused', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-draft-as-preparer');
  await enter(page, RECORD, RECORD_HEADING);
  await headerMenuItem(page, 'opening balances', 'Import lines');
  await expect(page.getByRole('heading', { level: 1, name: 'Import CSV' })).toBeVisible();
  await expect(
    mainText(page, 'This draft has 131 lines. Importing a file replaces all of them.'),
  ).toBeVisible();

  const download = page.waitForEvent('download');
  await button(page, 'Download template').click();
  const template = await download;
  expect(template.suggestedFilename()).toBe('opening-balances-template.csv');
  expect(await readFile(await template.path(), 'utf8')).toBe(`${CSV_HEADER}\r\n`);

  // The browser stops a wrong header; nothing is sent.
  await chooseFile(page, [], CSV_HEADER.replaceAll(',', ';'));
  await expect(main(page).getByRole('alert').filter({ hasText: 'semicolons' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Import and replace lines' })).toHaveCount(0);

  const chooser = page.waitForEvent('filechooser');
  await button(page, 'Choose another file').focus();
  await page.keyboard.press('Enter');
  await chooser;

  await chooseFile(page, ['9999,,KES,DEBIT,500.00,,', '3000-1.1,,KES,CREDIT,500.00,,']);
  await expect(mainText(page, 'balances.csv: 2 lines after the header.')).toBeVisible();
  await button(page, 'Import and replace lines').click();
  const refused = bodyRows(page, 'Rows to correct');
  await expect(refused).toHaveCount(1);
  // The header is row 1, as a spreadsheet shows it.
  await expect(refused.first()).toHaveText(/^2This account isn't in the chart of accounts/);

  await chooseFile(page, ['1000-1.2,,KES,DEBIT,500.00,,', '3000-1.1,,KES,CREDIT,500.00,,']);
  await expect(refused).toHaveCount(0);
  await button(page, 'Import and replace lines').click();
  await expect(page.getByRole('heading', { level: 1, name: RECORD_HEADING })).toBeVisible();
  await expect(bodyRows(page, LINES_TABLE)).toHaveCount(2);
  await expect(button(page, 'Submit for approval')).toBeEnabled();
});

test('the approvals page lists the batch that is waiting', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'opening-pending-as-approver');
  await enter(page, '/accounting/approvals', 'Approvals');
  await selectMuiOption(page, 'Kind', /^Opening balances$/);
  const waiting = bodyRows(page, 'Waiting for approval');
  await expect(waiting).toHaveCount(1);
  await waiting.first().getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1, name: RECORD_HEADING })).toBeVisible();
  await expect(button(page, 'Approve and post')).toBeEnabled();
});

test('approves, warning that it posts, and links the journals both ways', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-pending-as-approver');
  await enter(page, RECORD, RECORD_HEADING);
  await button(page, 'Approve and post').click();
  await expect(dialog(page)).toContainText('Approving posts the journals straight away');
  await confirm(page, 'Approve and post').click();
  await expect(statusChip(page, 'Posted')).toBeVisible();
  const journals = main(page).getByRole('list', { name: 'Opening journals' });
  await expect(journals.getByRole('listitem')).toHaveCount(2);
  await journals.getByRole('link').first().click();
  await expect(page.getByRole('heading', { level: 1, name: /Journal/ })).toBeVisible();
  await expect(mainText(page, /Reverse the whole batch from Opening balances/)).toBeVisible();
  await main(page).getByRole('link', { name: 'Opening balances', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: RECORD_HEADING })).toBeVisible();
});

test('rejects with a reason, from the keyboard', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'opening-pending-as-approver');
  await enter(page, RECORD, RECORD_HEADING);
  await button(page, 'Reject').press('Enter');
  const reason = dialog(page).getByRole('textbox', { name: 'What needs to change' });
  await expect(reason).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(reason).toBeFocused();
  await page.keyboard.type('Check the cash figure');
  await confirm(page, 'Reject').press('Enter');
  await expect(main(page).getByRole('note')).toContainText('Check the cash figure');
  await expect(statusChip(page, 'Draft')).toBeVisible();
});

test('an administrator cancels an abandoned draft', async ({ page, context }, testInfo) => {
  await authenticate(context, testInfo, 'opening-draft-as-administrator');
  await enter(page, RECORD, RECORD_HEADING);
  await expect(
    mainText(page, /^Only the person who created this draft can change or submit it/),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit lines' })).toHaveCount(0);
  await button(page, 'Cancel abandoned draft').click();
  await dialog(page).getByRole('textbox', { name: 'Reason' }).fill('They left the company');
  await confirm(page, 'Cancel draft').click();
  await expect(statusChip(page, 'Cancelled')).toBeVisible();
  await expect(mainText(page, 'Cancelled with this reason: They left the company')).toBeVisible();
});

test('reverses the whole batch, and says where the reversals are', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'opening-posted-as-administrator');
  await enter(page, RECORD, RECORD_HEADING);
  await button(page, 'Reverse batch').click();
  await dialog(page).getByRole('textbox', { name: 'Reason for the reversal' }).fill('Wrong file');
  await confirm(page, 'Reverse batch').click();
  await expect(statusChip(page, 'Reversed')).toBeVisible();
  await expect(
    main(page).getByRole('list', { name: 'Opening journals' }).getByRole('listitem'),
  ).toHaveCount(2);
  await expect(mainText(page, 'Open a journal to see the one that reversed it.')).toBeVisible();
});

test('is hidden from, and refused to, a member without the permission', async ({
  page,
  context,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-as-accountant');
  await enter(page, LIST, LIST_HEADING);
  await expect(
    mainText(page, /Opening balances need access across the organisation/),
  ).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Accounting', exact: true });
  await expect(nav.getByRole('link', { name: 'Manual journals' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Opening balances' })).toHaveCount(0);
});

for (const a11yCase of A11Y_CASES) {
  test(`has no serious accessibility problem (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
    page,
    context,
  }, testInfo) => {
    await applyA11yCase(page, a11yCase);
    await authenticate(context, testInfo, 'opening-draft-as-preparer');
    await enter(page, LIST, LIST_HEADING);
    const scan = async () => {
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    };
    await expect(bodyRows(page, LIST_HEADING)).toHaveCount(10);
    await scan();
    await page.goto(RECORD);
    await expect(bodyRows(page, LINES_TABLE)).toHaveCount(20);
    await scan();
    await button(page, 'Submit for approval').click();
    await expect(dialog(page)).toBeVisible();
    await scan();
    await page.goto(LINES);
    await field(page, 'Amount in KES, line 1').fill('');
    await button(page, 'Save lines').click();
    await expect(main(page).getByRole('table', { name: 'Lines to correct' })).toBeVisible();
    await scan();
    await page.goto(IMPORT);
    await chooseFile(page, ['9999,,KES,DEBIT,500.00,,']);
    await button(page, 'Import and replace lines').click();
    await expect(bodyRows(page, 'Rows to correct')).toHaveCount(1);
    await scan();
  });
}
