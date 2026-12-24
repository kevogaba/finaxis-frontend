import { expect, test, type Page } from '@playwright/test';
import { CHART_TEMPLATE_ID } from './fake-api/routes/chart-templates.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  notFoundHeading,
  statusChip,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

// A regulatory pack's chart templates and reporting lines (platform drift slice 2b) in the browser.

const PACKS = '/platform-admin/regulatory-packs';
const PACK = `${PACKS}/18000000-0000-4000-8000-000000000001`;
const OTHER_PACK = `${PACKS}/18000000-0000-4000-8000-000000000004`;
const PACK_NAME = 'Tanzania Tier 3 SACCOS, category A licence (GN 675 of 2019)';
const TEMPLATE_NAME = 'Generic SACCO chart (provisional)';

const enter = (page: Page, path: string, heading = PACK_NAME) =>
  enterAdmin(page, path, { heading, organisation: /Platform/, branch: null });
const table = (page: Page, name: string) =>
  page.getByRole('main').getByRole('table', { name, exact: true });

test("a pack's tabs lead to a template and its accounts in every language", async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'regulatory-packs');
  await enter(page, PACK);
  await page.getByRole('tab', { name: 'Chart templates' }).click();
  await expect(page).toHaveURL(new RegExp(`${PACK}/templates$`));
  await expect(mainText(page, '2 templates')).toBeVisible();
  await selectMuiOption(page, 'Status', /^Active$/);
  await expect(mainText(page, '1 template')).toBeVisible();

  await table(page, 'Chart templates').getByRole('link', { name: TEMPLATE_NAME }).click();
  await expect(page.getByRole('heading', { level: 1, name: TEMPLATE_NAME })).toBeVisible();
  await expect(statusChip(page, 'Active')).toBeVisible();
  const accounts = table(page, 'Accounts in this template');
  await expect(accounts.getByText('Cash in tills')).toBeVisible();
  await expect(accounts.getByText('Fedha kaunta')).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'Go to next page' }).click();
  await expect(accounts.getByText('Loan loss expense')).toBeVisible();

  await page.getByRole('link', { name: "Back to the pack's chart templates" }).click();
  await expect(page.getByRole('tab', { name: 'Chart templates' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('the reporting lines are filtered by statement and by date', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'regulatory-packs');
  await enter(page, `${PACK}/statement-lines`);
  await expect(mainText(page, '6 lines')).toBeVisible();
  await expect(table(page, 'Reporting lines').getByText('Mikopo kutoka nje')).toBeVisible();
  await selectMuiOption(page, 'Statement', /^Statement of changes in equity$/);
  await expect(mainText(page, '2 lines')).toBeVisible();
  await expect(page).toHaveURL(/scheme=EQUITY_COMPONENT/);

  await page.goto(`${PACK}/statement-lines?as_of=2025-12-31`);
  await expect(page.getByRole('main').getByText('No reporting lines')).toBeVisible();
});

test('a pack with neither says so, and a template is found under its own pack only', async ({
  context,
  page,
}, testInfo) => {
  await authenticate(context, testInfo, 'regulatory-packs');
  await enter(
    page,
    `${OTHER_PACK}/templates`,
    'Kenya specified non-deposit-taking Sacco societies (LN 82 of 2020)',
  );
  await expect(page.getByRole('main').getByText('No chart templates')).toBeVisible();
  await page.goto(`${OTHER_PACK}/templates/${CHART_TEMPLATE_ID}`);
  await expect(notFoundHeading(page)).toBeVisible();
});

test.describe('accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    for (const [name, path, heading] of [
      ['templates tab', '/templates', PACK_NAME],
      ['reporting lines tab', '/statement-lines', PACK_NAME],
      ['template', `/templates/${CHART_TEMPLATE_ID}`, TEMPLATE_NAME],
    ] as const) {
      test(`the ${name} has no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await authenticate(context, testInfo, 'regulatory-packs');
        await applyA11yCase(page, a11yCase);
        await enter(page, `${PACK}${path}`, heading);
        await expect(page.getByRole('main').getByRole('table').first()).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      });
    }
  }
});
