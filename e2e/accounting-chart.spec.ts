import { expect, test, type Locator, type Page } from '@playwright/test';
import { glAccountSeedId } from './fake-api/routes/gl-accounts.mts';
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
import { authenticate, selectMuiOption } from './support/auth';

// The chart of accounts (slice 2) in the browser, against the e2e fake API. Each test mints its own
// run (`authenticate`), so the state a test changes is its own; the fake seeds 60 accounts per run
// (59 listed: `6000-1.2` is cancelled), in code order. Seeded positions are the `glAccountSeedId`
// positions (1 to 60) of the codes used below.

const CHART = '/accounting/accounts';
const CHART_HEADING = 'Chart of accounts';
const NOTE_INVALID_CURSOR = 'That page link is no longer valid, so the first page is shown.';

/** The codes the list shows, in code order: six roots, each with three groups of two postable
 * accounts, less the cancelled `6000-1.2`. */
const LISTED = ['1000', '2000', '3000', '4000', '5000', '6000']
  .flatMap((root) => [
    root,
    ...[1, 2, 3].flatMap((group) => [
      `${root}-${String(group)}`,
      `${root}-${String(group)}.1`,
      `${root}-${String(group)}.2`,
    ]),
  ])
  .filter((code) => code !== '6000-1.2');
const PAGE_ONE = LISTED.slice(0, 20);
const PAGE_TWO = LISTED.slice(20, 40);
const PAGE_THREE = LISTED.slice(40);
const CONTROL_CODES = ['1000-1.1', '1000-2.1', '1000-3.1', '2000-1.1', '2000-2.1'];

/** Seeded accounts this file uses, by their position in code order. */
const ACCOUNT = {
  assets: { id: glAccountSeedId(1), code: '1000', heading: 'Assets' },
  assetsGroupOne: { id: glAccountSeedId(2), code: '1000-1', heading: 'Assets, group 1' },
  cashAccount: { id: glAccountSeedId(3), code: '1000-1.1', heading: 'Assets account 1.1' },
  activeLeaf: { id: glAccountSeedId(4), code: '1000-1.2', heading: 'Assets account 1.2' },
  pendingIncome: { id: glAccountSeedId(33), code: '4000-1.1', heading: 'Income account 1.1' },
  draftExpense: { id: glAccountSeedId(47), code: '5000-2.2', heading: 'Expenses account 2.2' },
} as const;

// A further page of the same run: the context is already selected, so only the URL changes.
const visit = async (page: Page, pathname: string, heading: string) => {
  await page.goto(pathname);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
};

const enter = (page: Page, pathname: string, heading: string) =>
  enterAdmin(page, pathname, { heading, branch: null });

const recordPath = (id: string) => `${CHART}/${id}`;

/** The codes in the list's table, in the order shown. */
const codesOnPage = (page: Page) =>
  page
    .getByRole('main')
    .getByRole('table', { name: CHART_HEADING })
    .locator('tbody tr td:first-child a')
    .allTextContents();

const expectCodes = (page: Page, codes: readonly string[]) =>
  expect.poll(() => codesOnPage(page)).toEqual([...codes]);

const pager = (page: Page): Locator =>
  page.getByRole('main').getByRole('navigation', { name: 'Pagination' });

/** A press while a page still loads is ignored, so each turn waits for its page. */
const turnPage = async (page: Page, button: Locator) => {
  await button.click();
  await expect(pager(page)).toHaveAttribute('aria-busy', 'false');
};
const nextPage = (page: Page) => pager(page).getByRole('button', { name: 'Next page' });
const previousPage = (page: Page) => pager(page).getByRole('button', { name: 'Previous page' });

/** The action button in the record's hero (never a dialog's copy of the same label). */
const heroAction = (page: Page, name: string) =>
  page.getByRole('main').getByRole('button', { name, exact: true });

/** The confirm button of the open dialog. */
// A reason dialog is an alertdialog; a confirm dialog is a dialog.
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

const confirm = (page: Page, name: string) =>
  dialog(page).getByRole('button', { name, exact: true });

const APPROVED_IT = 'You approved this account, so a different person must deactivate it.';

test.describe('chart of accounts: the list', () => {
  test('shows the first page of 20 accounts in code order, with the default page size', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, CHART, CHART_HEADING);

    await expectCodes(page, PAGE_ONE);
    await expect(mainText(page, '1–20 of more than 20', { exact: true })).toBeVisible();
    await expect(page.getByRole('main').getByRole('button', { name: 'New account' })).toHaveCount(
      0,
    );
  });

  test('searches by the start of a code or a part of a name, from the first page', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, CHART, CHART_HEADING);
    await page.goto(`${CHART}?cursor=2000-3.2`);
    const search = page.getByRole('main').getByRole('searchbox', { name: 'Search' });

    await search.fill('4000-1');
    await search.press('Enter');
    await expect(page).toHaveURL(/q=4000-1/);
    await expect(page).not.toHaveURL(/cursor=/);
    await expectCodes(page, ['4000-1', '4000-1.1', '4000-1.2']);

    await search.fill('account 1.1');
    await search.press('Enter');
    await expectCodes(
      page,
      LISTED.filter((code) => code.endsWith('-1.1')),
    );

    await search.fill('nothing like it');
    await search.press('Enter');
    await expect(mainText(page, 'No accounts match')).toBeVisible();
  });

  test('pages Next, Next, Previous, Previous through the list, keeping the cursor and trail in the URL', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, CHART, CHART_HEADING);

    await turnPage(page, nextPage(page));
    await expectCodes(page, PAGE_TWO);
    await expect(page).toHaveURL(/cursor=2000-3\.2/);

    await turnPage(page, nextPage(page));
    await expectCodes(page, PAGE_THREE);
    await expect(mainText(page, '41–59 of 59', { exact: true })).toBeVisible();
    // The last page is short, so the backend returns no cursor and Next is disabled.
    await expect(nextPage(page)).toBeDisabled();
    const trail = new URL(page.url()).searchParams.get('trail');
    expect(JSON.parse(trail ?? 'null')).toEqual(['', '2000-3.2']);

    await turnPage(page, previousPage(page));
    await expectCodes(page, PAGE_TWO);
    await turnPage(page, previousPage(page));
    await expectCodes(page, PAGE_ONE);
    await expect(nextPage(page)).toBeEnabled();

    const url = new URL(page.url());
    expect(url.searchParams.has('cursor')).toBe(false);
    expect(url.searchParams.has('trail')).toBe(false);
  });

  test('keeps the page it is on across a reload', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, CHART, CHART_HEADING);

    await turnPage(page, nextPage(page));
    await expectCodes(page, PAGE_TWO);
    await page.reload();
    await expectCodes(page, PAGE_TWO);
    await expect(previousPage(page)).toBeEnabled();
  });

  test('shows the first page and a one-line note for a cursor the backend refuses', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, CHART, CHART_HEADING);

    await page.goto(`${CHART}?cursor=${encodeURIComponent('not a cursor')}`);
    await expectCodes(page, PAGE_ONE);
    await expect(mainText(page, NOTE_INVALID_CURSOR)).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('note').filter({ hasText: NOTE_INVALID_CURSOR }),
    ).toBeVisible();
    await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  });

  test('shows the first page and the note for a hand-corrupted trail', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, CHART, CHART_HEADING);

    await page.goto(`${CHART}?cursor=2000-3.2&trail=${encodeURIComponent('{"not": "a list"')}`);
    await expectCodes(page, PAGE_ONE);
    await expect(mainText(page, NOTE_INVALID_CURSOR)).toBeVisible();
    await expect(previousPage(page)).toBeDisabled();
  });

  test('filters by status, class and balance watch, and clears them all', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, CHART, CHART_HEADING);

    await selectMuiOption(page, 'Status', /^Pending approval$/);
    await expect(page).toHaveURL(/status=PENDING_APPROVAL/);
    await expect(page.getByText('Active', { exact: true })).toHaveCount(0);

    await selectMuiOption(page, 'Status', /^All statuses$/);
    await selectMuiOption(page, 'Class', /^Income$/);
    await expect(page).toHaveURL(/account_class=INCOME/);
    await expect(page.getByText('Asset', { exact: true })).toHaveCount(0);

    await selectMuiOption(page, 'Balance watch', /^Clearing$/);
    await expect(mainText(page, 'No accounts match')).toBeVisible();
    await page.getByRole('main').getByRole('link', { name: 'Clear filters' }).click();
    await expect(page).toHaveURL((url) => url.search === '');
    await expectCodes(page, PAGE_ONE);
  });

  test('filters to control accounts and back to all accounts', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, CHART, CHART_HEADING);

    await selectMuiOption(page, 'Control', /^Control accounts$/);
    await expect(page).toHaveURL(/control=true/);
    await expectCodes(page, CONTROL_CODES);
    await expect(mainText(page, '1–5 of 5', { exact: true })).toBeVisible();
    await expect(nextPage(page)).toBeDisabled();

    await selectMuiOption(page, 'Control', /^All accounts$/);
    await expect(page).not.toHaveURL(/control=/);
    await expectCodes(page, PAGE_ONE);
  });

  test('opens a record and shows its ancestry from the root down', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, recordPath(ACCOUNT.cashAccount.id), ACCOUNT.cashAccount.heading);

    const hierarchy = page.getByRole('main').getByRole('navigation', { name: 'Account hierarchy' });
    await expect(
      hierarchy.getByRole('link', { name: `${ACCOUNT.assets.code} Assets` }),
    ).toBeVisible();
    await expect(
      hierarchy.getByRole('link', {
        name: `${ACCOUNT.assetsGroupOne.code} ${ACCOUNT.assetsGroupOne.heading}`,
      }),
    ).toBeVisible();
    await expect(
      hierarchy.getByText(`${ACCOUNT.cashAccount.code} ${ACCOUNT.cashAccount.heading}`),
    ).toBeVisible();
  });
});

test.describe('chart of accounts: the all-roles member', () => {
  test('creates a draft account under a parent, submits it, and is refused its own approval', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, `${CHART}/new`, 'New account');

    // The create form's own validation shows before anything is sent.
    await page.getByRole('main').getByRole('button', { name: 'Create draft' }).click();
    await expect(mainText(page, 'Enter a code.')).toBeVisible();
    await expect(mainText(page, 'Enter a name.')).toBeVisible();

    const main = page.getByRole('main');
    // Unusual characters in the code (`.`, `_`, `-`), and a long name that wraps at 375 px.
    await main.getByRole('textbox', { name: 'Code', exact: true }).fill('CASH_1.5-A');
    await main
      .getByRole('textbox', { name: 'Name', exact: true })
      .fill('Petty cash float held at the Kisumu branch counter and reconciled every business day');
    await selectMuiOption(page, 'Account class', /^Asset$/);
    await selectMuiOption(page, 'Usage', /^Postable$/);
    await main
      .getByRole('textbox', { name: 'Parent account ID', exact: true })
      .fill(ACCOUNT.assetsGroupOne.id);
    await main.getByRole('button', { name: 'Create draft' }).click();

    await expect(page).toHaveURL(/\/accounting\/accounts\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Petty cash float/);
    await expect(statusChip(page, 'Draft')).toBeVisible();

    await heroAction(page, 'Submit for approval').click();
    await confirm(page, 'Submit for approval').click();
    await expect(statusChip(page, 'Pending approval')).toBeVisible();

    // Its maker never approves it, so Approve is left out and the page says why.
    await expect(
      mainText(
        page,
        'You created or submitted this account, so a different person must approve it.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
  });

  test('refuses the retained earnings designation on an income account, then creates it on an equity one', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, `${CHART}/new`, 'New account');

    const main = page.getByRole('main');
    await main.getByRole('textbox', { name: 'Code', exact: true }).fill('RETAINED');
    await main.getByRole('textbox', { name: 'Name', exact: true }).fill('Retained earnings');
    await selectMuiOption(page, 'Account class', /^Income$/);
    await selectMuiOption(page, 'Usage', /^Postable$/);
    await selectMuiOption(page, 'Designation', /^Retained earnings$/);
    await main.getByRole('button', { name: 'Create draft' }).click();
    await expect(mainText(page, /This account can't hold this designation/)).toBeVisible();

    await selectMuiOption(page, 'Account class', /^Equity$/);
    await main.getByRole('button', { name: 'Create draft' }).click();
    await expect(page).toHaveURL(/\/accounting\/accounts\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Retained earnings/);
  });

  test('refuses the statutory reserve designation with manual posting on, then creates it with it off', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, `${CHART}/new`, 'New account');

    const main = page.getByRole('main');
    await main.getByRole('textbox', { name: 'Code', exact: true }).fill('RESERVE');
    await main.getByRole('textbox', { name: 'Name', exact: true }).fill('Statutory reserve fund');
    await selectMuiOption(page, 'Account class', /^Equity$/);
    await selectMuiOption(page, 'Usage', /^Postable$/);
    await selectMuiOption(page, 'Designation', /^Statutory reserve$/);
    await main.getByRole('checkbox', { name: 'Manual posting allowed' }).check();
    await main.getByRole('button', { name: 'Create draft' }).click();
    await expect(mainText(page, /This account can't hold this designation/)).toBeVisible();

    await main.getByRole('checkbox', { name: 'Manual posting allowed' }).uncheck();
    await main.getByRole('button', { name: 'Create draft' }).click();
    await expect(page).toHaveURL(/\/accounting\/accounts\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Statutory reserve fund/);
  });

  test('refuses the receipts clearing designation without its watch, then creates it with it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, `${CHART}/new`, 'New account');

    const main = page.getByRole('main');
    await main.getByRole('textbox', { name: 'Code', exact: true }).fill('RECEIPTS');
    await main.getByRole('textbox', { name: 'Name', exact: true }).fill('Receipts being allocated');
    await selectMuiOption(page, 'Account class', /^Liability$/);
    await selectMuiOption(page, 'Usage', /^Postable$/);
    await selectMuiOption(page, 'Designation', /^Receipts clearing$/);
    await expect(mainText(page, /watched as Clearing/)).toBeVisible();
    await main.getByRole('button', { name: 'Create draft' }).click();
    await expect(mainText(page, /This account can't hold this designation/)).toBeVisible();

    await selectMuiOption(page, 'Balance watch', /^Clearing$/);
    await main.getByRole('button', { name: 'Create draft' }).click();
    await expect(page).toHaveURL(/\/accounting\/accounts\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Receipts being allocated/);
  });

  test('renames an active account on the edit page, where only name, description and monetary are editable', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');
    await enter(page, `${recordPath(ACCOUNT.activeLeaf.id)}/edit`, 'Edit account');

    const main = page.getByRole('main');
    await expect(main.getByRole('textbox', { name: /^Code/ })).toBeDisabled();
    await expect(main.getByRole('checkbox', { name: 'Control account' })).toBeDisabled();
    await main.getByRole('textbox', { name: /^Name/ }).fill('Assets account 1.2, renamed');
    await main.getByRole('button', { name: 'Save changes' }).click();

    await expect(
      page.getByRole('heading', { level: 1, name: 'Assets account 1.2, renamed' }),
    ).toBeVisible();
  });

  test('deactivates an active account with a reason, and is not offered it for one it approved', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-all-roles');

    // The seeded pending account: a different person (this member) approves it.
    await enter(page, recordPath(ACCOUNT.pendingIncome.id), ACCOUNT.pendingIncome.heading);
    await heroAction(page, 'Approve').click();
    await confirm(page, 'Approve').click();
    await expect(statusChip(page, 'Active')).toBeVisible();

    // Its approver may not deactivate it, and the page says so.
    await expect(mainText(page, APPROVED_IT)).toBeVisible();

    // A seeded account this member did not approve: deactivated.
    await visit(page, recordPath(ACCOUNT.activeLeaf.id), ACCOUNT.activeLeaf.heading);
    await headerMenuItem(page, ACCOUNT.activeLeaf.heading, 'Deactivate');
    await dialog(page)
      .getByRole('textbox', { name: 'Reason', exact: true })
      .fill('Closed in the branch consolidation');
    await confirm(page, 'Deactivate').click();
    await expect(statusChip(page, 'Inactive')).toBeVisible();
  });
});

test.describe('chart of accounts: the approver', () => {
  test('approves the seeded pending account, which becomes active', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    // Opened through a link, so the header comes from Next's prefetch and must still refresh.
    await enter(page, CHART, CHART_HEADING);
    await page.getByRole('main').getByRole('button', { name: 'Next page' }).click();
    await page.getByRole('main').getByRole('link', { name: ACCOUNT.pendingIncome.code }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: ACCOUNT.pendingIncome.heading }),
    ).toBeVisible();
    await expect(statusChip(page, 'Pending approval')).toBeVisible();

    await heroAction(page, 'Approve').click();
    await confirm(page, 'Approve').click();
    await expect(statusChip(page, 'Active')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
  });

  test('requires a reason to reject, then returns the account to draft', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, recordPath(ACCOUNT.pendingIncome.id), ACCOUNT.pendingIncome.heading);

    await heroAction(page, 'Reject').click();
    // The reason is a native required field (minLength 3): the browser holds the submit back.
    const reason = dialog(page).getByRole('textbox', { name: 'Reason', exact: true });
    await confirm(page, 'Reject').click();
    await expect(reason).toHaveJSProperty('validity.valueMissing', true);
    await expect(dialog(page)).toBeVisible();

    await dialog(page)
      .getByRole('textbox', { name: 'Reason', exact: true })
      .fill('The bank charge line belongs under 4000-2');
    await confirm(page, 'Reject').click();
    await expect(statusChip(page, 'Draft')).toBeVisible();
  });

  test('is not offered Deactivate on an account it approved', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, recordPath(ACCOUNT.activeLeaf.id), ACCOUNT.activeLeaf.heading);

    await expect(mainText(page, APPROVED_IT)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Deactivate', exact: true })).toHaveCount(0);
    await expect(statusChip(page, 'Active')).toBeVisible();
  });

  test('cancels a stranded draft with a reason', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, recordPath(ACCOUNT.draftExpense.id), ACCOUNT.draftExpense.heading);

    await heroAction(page, 'Cancel draft').click();
    await dialog(page)
      .getByRole('textbox', { name: 'Reason', exact: true })
      .fill('Duplicate of the 5000-2.1 line');
    await confirm(page, 'Cancel draft').click();
    await expect(statusChip(page, 'Cancelled')).toBeVisible();
  });

  test('sees the create form as forbidden', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await enter(page, CHART, CHART_HEADING);
    await page.goto(`${CHART}/new`);
    await expect(mainText(page, "You don't have permission")).toBeVisible();
  });
});

test.describe('chart of accounts: the accountant', () => {
  test('sees only the maker actions on a draft it authored, and submits it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-accountant');
    await enter(page, recordPath(ACCOUNT.draftExpense.id), ACCOUNT.draftExpense.heading);

    await expect(
      page.getByRole('main').getByRole('link', { name: 'Edit', exact: true }),
    ).toBeVisible();
    await expect(heroAction(page, 'Cancel draft')).toHaveCount(0);
    await expect(heroAction(page, 'Approve')).toHaveCount(0);

    await heroAction(page, 'Submit for approval').click();
    await confirm(page, 'Submit for approval').click();
    await expect(statusChip(page, 'Pending approval')).toBeVisible();
    await expect(heroAction(page, 'Approve')).toHaveCount(0);
  });
});

test.describe('chart of accounts: no accounting access', () => {
  test('shows the inline forbidden state on the list and the record', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-no-accounting');
    await page.goto(CHART);
    await selectMuiOption(page, 'Organisation', /Greenfield/);
    await expect(mainText(page, 'No accounting access')).toBeVisible();

    await page.goto(recordPath(ACCOUNT.cashAccount.id));
    await expect(mainText(page, 'No accounting access')).toBeVisible();
  });
});

test.describe('chart of accounts: no horizontal overflow at 375 px', () => {
  for (const a11yCase of A11Y_CASES.filter((item) => item.width < 768)) {
    const label = `${a11yCase.colorScheme}, ${a11yCase.label}`;

    test(`the list has no horizontal overflow at 375 px (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-all-roles');
      await applyA11yCase(page, a11yCase);
      await enter(page, CHART, CHART_HEADING);
      await expect(page.getByRole('region', { name: 'Chart of accounts table' })).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
    });

    test(`the record has no horizontal overflow at 375 px (${label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-all-roles');
      await applyA11yCase(page, a11yCase);
      await enter(page, recordPath(ACCOUNT.cashAccount.id), ACCOUNT.cashAccount.heading);
      await expectA11yCaseApplied(page, a11yCase);
    });
  }
});

test.describe('chart of accounts: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    test(`the list has no serious accessibility violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-all-roles');
      await applyA11yCase(page, a11yCase);
      await enter(page, CHART, CHART_HEADING);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`the record has no serious accessibility violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await authenticate(context, testInfo, 'accounting-as-all-roles');
      await applyA11yCase(page, a11yCase);
      await enter(page, recordPath(ACCOUNT.cashAccount.id), ACCOUNT.cashAccount.heading);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
