import { expect, test, type Page } from '@playwright/test';
import { postingRuleSeedId, ruleVersionSeedId } from './fake-api/routes/posting-rules.mts';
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
import { authenticate, clickMuiOption } from './support/auth';

// Posting rules (completion slice 7b) in the browser. The seed is in
// fake-api/routes/posting-rules.mts: twelve rules, on a business date of 7 September 2026.

const RULES = '/accounting/posting-rules';
const HEADING = 'Posting rules';
const rulePath = (rule: number) => `${RULES}/${postingRuleSeedId(rule)}`;
const versionPath = (rule: number, version: number) =>
  `${rulePath(rule)}/versions/${ruleVersionSeedId(rule, version)}`;

const enter = (page: Page, path: string, heading: string) =>
  enterAdmin(page, path, { heading, branch: null });
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const link = (page: Page, name: string) => main(page).getByRole('link', { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const leg = (page: Page, number: number) =>
  main(page).getByRole('group', { name: `Leg ${String(number)}`, exact: true });
const codes = (page: Page) =>
  main(page).getByRole('table', { name: HEADING }).locator('tbody tr td:first-child a');

async function choose(page: Page, number: number, field: string, option: string | RegExp) {
  await leg(page, number).getByRole('combobox', { name: field, exact: true }).click();
  await clickMuiOption(page.getByRole('option', { name: option }));
}

test('the list pages with a cursor and finds a rule by its event code', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-rules-reader');
  await enter(page, RULES, HEADING);
  await page.goto(`${RULES}?size=10`);
  await expect(codes(page)).toHaveCount(10);
  await main(page)
    .getByRole('button', { name: /next page/i })
    .click();
  await expect(codes(page)).toHaveText(['TRANSFER-5', 'WITHDRAWAL']);
  const search = main(page).getByRole('searchbox', { name: 'Event code' });
  await search.fill('savings_deposit');
  await search.press('Enter');
  await expect(codes(page)).toHaveText(['DEPOSIT']);
  expect(page.url()).not.toContain('cursor=');
  await expect(link(page, 'New rule')).toHaveCount(0);
});

test('a maker creates a rule and its first version, tries it and submits it', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-rules-as-all-roles');
  await enter(page, RULES, HEADING);
  await link(page, 'New rule').click();
  await expect(heading(page, 'New posting rule')).toBeVisible();
  const text = (name: RegExp) => main(page).getByRole('textbox', { name });
  await text(/^Code/).fill('CASH-FEE');
  await text(/^Name/).fill('Fee in cash');
  await text(/^Event code/).fill('CASH_FEE');
  await button(page, 'Create rule').click();
  await expect(heading(page, 'Fee in cash')).toBeVisible();
  await expect(mainText(page, /^No version is in force/)).toBeVisible();

  await link(page, 'New version').click();
  await expect(heading(page, 'New version')).toBeVisible();
  await main(page)
    .getByLabel(/First day in force/)
    .fill('2026-10-01');
  await choose(page, 1, 'Account', /^1000-2\.2/);
  await leg(page, 1)
    .getByRole('textbox', { name: /Amount code/ })
    .fill('FEE');
  await leg(page, 1).getByRole('textbox', { name: /Share/ }).fill('50');
  await choose(page, 2, 'Posts to', 'A role in the mapping set');
  await choose(page, 2, 'Account role', 'Fee income');
  await leg(page, 2)
    .getByRole('textbox', { name: /Amount code/ })
    .fill('FEE');
  await expect(mainText(page, /can never be equal/)).toBeVisible();
  await leg(page, 1).getByRole('textbox', { name: /Share/ }).fill('100');
  await expect(mainText(page, /can never be equal/)).toHaveCount(0);
  await button(page, 'Create draft').click();
  await expect(heading(page, 'Version 1')).toBeVisible();

  await link(page, 'Submit for approval').click();
  await expect(heading(page, 'Submit version 1')).toBeVisible();
  await main(page)
    .getByRole('textbox', { name: /^Amount/ })
    .fill('250');
  await button(page, 'Submit for approval').click();
  await expect(heading(page, 'Version 1')).toBeVisible();
  await expect(statusChip(page, 'Pending approval').first()).toBeVisible();

  // The platform names nobody on a version, so the author meets the refusal in the dialog.
  await button(page, 'Approve').click();
  await dialog(page).getByRole('button', { name: 'Approve' }).click();
  await expect(dialog(page)).toContainText('someone else must approve it');
});

test('an approver sees what a version replaces, and the old one keeps its last days', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-rules-as-approver');
  await enter(page, versionPath(1, 3), 'Version 3');
  await button(page, 'Approve').click();
  await expect(dialog(page)).toContainText('It takes over from version 2 on Fri, 1 Jan 2027');
  await expect(dialog(page)).toContainText('It uses account roles: Cash');
  await dialog(page).getByRole('button', { name: 'Approve' }).click();
  await expect(statusChip(page, 'Approved').first()).toBeVisible();
  await expect(mainText(page, /takes over on Fri, 1 Jan 2027/)).toBeVisible();

  await link(page, 'Back to DEPOSIT').click();
  await expect(mainText(page, /^Version 2 is in force on the business date/)).toBeVisible();
  const replaced = main(page).getByRole('row').filter({ hasText: 'Replaced' }).first();
  await expect(replaced).toContainText('In force until Thu, 31 Dec 2026');
});

test('an approver is warned of a start date the platform refuses, then returns the version', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-rules-as-approver');
  await enter(page, versionPath(2, 2), 'Version 2');
  await button(page, 'Approve').click();
  await expect(dialog(page)).toContainText('A new version must start later');
  await dialog(page).getByRole('button', { name: 'Approve' }).click();
  await expect(dialog(page)).toContainText("The start date can't be approved");
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  await button(page, 'Return to draft').click();
  await dialog(page)
    .getByRole('textbox', { name: /Reason/ })
    .fill('Start in 2027');
  await dialog(page).getByRole('button', { name: 'Return to draft' }).click();
  await expect(mainText(page, 'Returned to draft: Start in 2027')).toBeVisible();
});

test('a version someone else approved is retired with a last day', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-rules-as-all-roles');
  await enter(page, versionPath(7, 1), 'Version 1');
  await headerMenuItem(page, 'Version 1', 'Retire');
  await dialog(page)
    .getByLabel(/Last day in force/)
    .fill('2026-09-30');
  await dialog(page)
    .getByRole('textbox', { name: /Reason/ })
    .fill('No longer used');
  await dialog(page).getByRole('button', { name: 'Retire' }).click();
  await expect(statusChip(page, 'Retired').first()).toBeVisible();
  await expect(mainText(page, /still answers until Wed, 30 Sept? 2026/)).toBeVisible();
});

test('the author changes a returned draft with the keyboard alone', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-rules-as-accountant');
  await enter(page, versionPath(4, 1), 'Version 1');
  await expect(mainText(page, /Give the fee leg a narrative/)).toBeVisible();
  await link(page, 'Edit').focus();
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Edit version 1')).toBeVisible();
  await leg(page, 2)
    .getByRole('textbox', { name: /Narrative/ })
    .focus();
  await page.keyboard.type('Processing fee');
  const account = leg(page, 2).getByRole('combobox', { name: 'Account', exact: true });
  await account.focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('4000-1.2');
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(account).toHaveValue(/4000-1\.2/);
  await button(page, 'Save changes').focus();
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Version 1')).toBeVisible();
  await expect(main(page).getByRole('row').filter({ hasText: 'Processing fee' })).toContainText(
    '4000-1.2',
  );
});

test('a foreign sale is copied to the next version and submitted at a rate', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-rules-as-accountant');
  await enter(page, versionPath(3, 1), 'Version 1');
  await headerMenuItem(page, 'Version 1', 'Start the next version from this');
  await expect(heading(page, 'New version')).toBeVisible();
  await expect(leg(page, 2).getByRole('checkbox', { name: /Settles a foreign/ })).toBeChecked();
  await main(page)
    .getByLabel(/First day in force/)
    .fill('2026-10-01');
  await button(page, 'Create draft').click();
  await expect(heading(page, 'Version 2')).toBeVisible();
  await link(page, 'Submit for approval').click();

  const sample = (code: string) => main(page).getByRole('group', { name: code });
  const field = (code: string, name: RegExp) => sample(code).getByRole('textbox', { name });
  await field('KES_RECEIVED', /^Amount/).fill('1295');
  await field('USD_SOLD', /^Amount/).fill('10');
  await expect(field('KES_RECEIVED', /Exchange rate/)).toHaveCount(0);
  await field('USD_SOLD', /Exchange rate/).fill('130');
  await button(page, 'Submit for approval').click();
  await expect(mainText(page, /Debits and credits aren't equal/)).toBeVisible();
  await field('USD_SOLD', /Exchange rate/).fill('129.5');
  await button(page, 'Submit for approval').click();
  await expect(statusChip(page, 'Pending approval').first()).toBeVisible();
});

test('a reader previews a foreign sale, sees the first problem, then what it would post', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-rules-as-accountant');
  await enter(page, versionPath(3, 1), 'Version 1');
  await link(page, 'Preview').click();
  await expect(heading(page, 'Preview version 1')).toBeVisible();
  const field = (code: string, name: RegExp) =>
    main(page).getByRole('group', { name: code }).getByRole('textbox', { name });
  await field('KES_RECEIVED', /^Amount/).fill('1295');
  await field('USD_SOLD', /^Amount/).fill('10');
  await field('USD_SOLD', /Exchange rate/).fill('130');
  await button(page, 'Preview').click();
  await expect(mainText(page, /A posting would be refused\. Debits and credits/)).toBeVisible();
  await field('USD_SOLD', /Exchange rate/).fill('129.5');
  await expect(mainText(page, /You changed the form after this result/)).toBeVisible();
  await field('USD_SOLD', /Exchange rate/).press('Enter');
  await expect(mainText(page, /no problem was found/)).toBeVisible();
  const lines = main(page).getByRole('table', { name: 'Lines' });
  await expect(lines.getByRole('row')).toHaveCount(3);
  await expect(lines.getByRole('row').nth(2)).toContainText('129.5');
  await expect(mainText(page, /adds the realised gain or loss/)).toBeVisible();
});

test('a dry run finds the version in force on the date, or says that none is', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-rules-reader');
  await enter(page, rulePath(1), 'Cash deposit');
  await link(page, 'Dry run').click();
  await expect(heading(page, 'Dry run')).toBeVisible();
  const text = (name: RegExp) => main(page).getByRole('textbox', { name });
  await expect(text(/^Event code/)).toHaveValue('SAVINGS_DEPOSIT');
  await expect(text(/^Amount code/)).toHaveValue('DEPOSIT');
  // This reader can see neither the business date nor the organisation's currency.
  await text(/^Currency/).fill('KES');
  const date = main(page).getByLabel(/Posting date/);
  await date.fill('2026-09-07');
  const amount = main(page)
    .getByRole('group', { name: 'Amount 1' })
    .getByRole('textbox', { name: /^Amount(?! code)/ });
  await amount.fill('500');
  await button(page, 'Run').click();
  await expect(mainText(page, /needs a position reference/)).toBeVisible();
  await text(/^Position reference/).fill('SAV-0001');
  await button(page, 'Run').click();
  await expect(mainText(page, /no problem was found/)).toBeVisible();
  await expect(link(page, 'DEPOSIT, version 2')).toBeVisible();

  await date.fill('2025-12-31');
  await button(page, 'Run').click();
  await expect(mainText(page, /No approved rule answers this event on this date/)).toBeVisible();
});

test('a version with roles previews through an approved mapping set', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'accounting-rules-as-all-roles');
  await enter(page, versionPath(1, 3), 'Version 3');
  await headerMenuItem(page, 'Version 3', 'Preview');
  const amount = main(page).getByRole('textbox', { name: /^Amount/ });
  await amount.fill('500');
  await button(page, 'Preview').click();
  await expect(mainText(page, /choose a mapping set/)).toBeVisible();
  await main(page).getByRole('combobox', { name: 'Mapping set' }).click();
  await clickMuiOption(page.getByRole('option', { name: /KE-LOANS-1/ }));
  await button(page, 'Preview').click();
  await expect(mainText(page, /no account for one of the roles/)).toBeVisible();
});

test.describe('accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    for (const [name, path, title] of [
      ['list', RULES, HEADING],
      ['rule', rulePath(1), 'Cash deposit'],
      ['version', versionPath(5, 1), 'Version 1'],
      ['form', `${rulePath(3)}/versions/new?from=${ruleVersionSeedId(3, 1)}`, 'New version'],
      ['submission', `${versionPath(4, 1)}/submit`, 'Submit version 1'],
      ['preview', `${versionPath(3, 1)}/preview`, 'Preview version 1'],
      ['dry run', `${RULES}/dry-run?rule=${postingRuleSeedId(3)}`, 'Dry run'],
    ] as const) {
      test(`the ${name} has no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await authenticate(context, testInfo, 'accounting-rules-as-all-roles');
        await applyA11yCase(page, a11yCase);
        await enter(page, RULES, HEADING);
        await page.goto(path);
        await expect(heading(page, title)).toBeVisible();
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
