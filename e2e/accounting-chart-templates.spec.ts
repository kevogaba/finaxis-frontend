import { expect, test, type Page } from '@playwright/test';
import { CHART_TEMPLATE_ID, CHART_TEMPLATE_SIZE } from './fake-api/routes/chart-templates.mts';
import { chartAdoptionSeedId } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  statusChip,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

// Adopting a chart template (platform drift slice 2a) in the browser.

const CHART = '/accounting/accounts';
const TEMPLATES = `${CHART}/templates`;
const TEMPLATE = `${TEMPLATES}/${CHART_TEMPLATE_ID}`;
const PENDING = `${TEMPLATES}/requests/${chartAdoptionSeedId(2)}`;
const HEADING = 'Chart of accounts';
const NAME = 'Generic SACCO chart (provisional)';
const ACCOUNTS = 'Accounts in this template';

const enter = (page: Page, path: string, heading: string) =>
  enterAdmin(page, path, { heading, branch: null });
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));
const table = (page: Page, name: string) => main(page).getByRole('table', { name, exact: true });

test('an empty chart leads to the templates, and a request in the language shown', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'chart-template-as-accountant');
  await enter(page, CHART, HEADING);
  await main(page).getByRole('link', { name: 'Start from a template' }).click();
  await expect(page).toHaveURL(new RegExp(`${TEMPLATES}$`));
  await expect(table(page, 'Requests').getByText('Rejected')).toBeVisible();
  await table(page, 'Templates on offer').getByRole('link', { name: NAME }).click();
  await expect(page.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
  await expect(table(page, ACCOUNTS).getByText('Cash in tills')).toBeVisible();

  await main(page).getByRole('button', { name: 'Go to next page' }).click();
  await expect(table(page, ACCOUNTS).getByText('Loan loss expense')).toBeVisible();
  await selectMuiOption(page, 'Language', /^Swahili$/);
  await expect(table(page, ACCOUNTS).getByText('Fedha kaunta')).toBeVisible();
  await expect(page).toHaveURL(/language=sw/);

  await button(page, 'Request this chart').click();
  await expect(dialog(page)).toContainText(`${CHART_TEMPLATE_SIZE} accounts, named in Swahili`);
  await dialog(page).getByRole('button', { name: 'Send request' }).click();
  await expect(page).toHaveURL(new RegExp(`${TEMPLATES}/requests/`));
  await expect(statusChip(page, 'Pending approval')).toBeVisible();
  await expect(button(page, 'Approve')).toHaveCount(0);
});

test('the requester withdraws, and can request again', async ({ context, page }, testInfo) => {
  await authenticate(context, testInfo, 'chart-template-pending-as-accountant');
  await enter(page, TEMPLATE, NAME);
  await expect(button(page, 'Request this chart')).toHaveCount(0);
  await main(page).getByRole('link', { name: 'Open the request' }).click();
  await button(page, 'Withdraw').click();
  await dialog(page).getByRole('button', { name: 'Withdraw' }).click();
  await expect(statusChip(page, 'Withdrawn')).toBeVisible();
  await page.goto(TEMPLATE);
  await expect(button(page, 'Request this chart')).toBeVisible();
});

test('an approver finds the request in Approvals and creates the chart', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'chart-template-as-approver');
  await enter(page, '/accounting/approvals', 'Approvals');
  await table(page, 'Chart template waiting for approval')
    .getByRole('link', { name: NAME })
    .click();
  await expect(table(page, ACCOUNTS)).toBeVisible();
  await button(page, 'Approve').click();
  await expect(dialog(page)).toContainText(`creates ${CHART_TEMPLATE_SIZE} accounts`);
  await dialog(page).getByRole('button', { name: 'Approve' }).click();
  await expect(statusChip(page, 'Approved')).toBeVisible();
  await main(page).getByRole('link', { name: 'Open the chart of accounts' }).click();
  await expect(table(page, 'Chart of accounts').getByText('Cash in tills')).toBeVisible();
});

test('an approver rejects with a reason, using the keyboard alone', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'chart-template-as-approver');
  await enter(page, PENDING, NAME);
  await button(page, 'Reject').focus();
  await page.keyboard.press('Enter');
  const reason = dialog(page).getByRole('textbox', { name: 'Reason' });
  await reason.focus();
  await page.keyboard.type('Wait for the final codes');
  await dialog(page).getByRole('button', { name: 'Reject' }).focus();
  await page.keyboard.press('Enter');
  await expect(statusChip(page, 'Rejected')).toBeVisible();
  await expect(mainText(page, 'Wait for the final codes')).toBeVisible();
});

test('a chart that has accounts takes no template', async ({ context, page }, testInfo) => {
  await authenticate(context, testInfo, 'chart-template-started');
  await enter(page, TEMPLATE, NAME);
  await expect(mainText(page, /already has accounts/)).toBeVisible();
  await expect(button(page, 'Request this chart')).toHaveCount(0);
});

test.describe('accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    for (const [name, path, heading] of [
      ['tab', TEMPLATES, HEADING],
      ['template', TEMPLATE, NAME],
      ['request', PENDING, NAME],
    ] as const) {
      test(`the ${name} has no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await authenticate(context, testInfo, 'chart-template-as-approver');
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
