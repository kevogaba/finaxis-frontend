import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { glAccountSeedId } from './fake-api/routes/gl-accounts.mts';
import { balanceWatchThresholdSeedId } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  notFoundHeading,
  rowsOf,
} from './support/admin';
import { authenticate } from './support/auth';

// Balance watch and the trial balance export in the browser, against the e2e fake API. Account
// 1000-1.2 (position 4) is watched for suspense, over the 5,000 threshold in force.

const LIST = '/accounting/accounts/balance-watch';
const HEADING = 'Chart of accounts';
const CLEARING = `${LIST}/${balanceWatchThresholdSeedId(4)}`;
const OWN = `${LIST}/${balanceWatchThresholdSeedId(5)}`;
const enter = (page: Page, pathname: string, heading: string) =>
  enterAdmin(page, pathname, { heading, branch: null });
const main = (page: Page) => page.getByRole('main');

test.describe('balance watch', () => {
  test('proposes, withdraws and approves thresholds', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'balance-watch-as-approver');
    await enter(page, OWN, 'Suspense threshold');
    await expect(
      mainText(page, 'You proposed this threshold, so someone else must approve or reject it.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Reject', exact: true })).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Withdraw' }).click();
    await page
      .getByRole('alertdialog', { name: 'Withdraw this threshold?' })
      .getByRole('button', { name: 'Withdraw' })
      .click();
    await expect(mainText(page, 'Withdrawn', { exact: true })).toBeVisible();

    await page.goto(CLEARING);
    await main(page).getByRole('button', { name: 'Approve' }).click();
    const approve = page.getByRole('dialog', { name: 'Approve this threshold?' });
    await expect(approve).toContainText(/more than KES\s10,000\.00/);
    await approve.getByRole('button', { name: 'Approve' }).click();
    await expect(mainText(page, 'Approved', { exact: true })).toBeVisible();

    await main(page).getByRole('link', { name: 'Propose a replacement' }).click();
    await expect(main(page).getByRole('radio', { name: 'Clearing' })).toBeChecked();
    const amount = main(page).getByRole('textbox', { name: 'Amount in KES' });
    await amount.fill('1,000');
    await main(page).getByRole('button', { name: 'Propose threshold' }).click();
    await expect(amount).toHaveAccessibleDescription(/Give an amount of zero or more/);
    await amount.fill('12000.5');
    await main(page).getByRole('button', { name: 'Propose threshold' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Clearing threshold' })).toBeVisible();
    await expect(mainText(page, /KES\s12,000\.50/).first()).toBeVisible();
  });

  test('rejects with a reason', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'balance-watch-as-approver');
    await enter(page, CLEARING, 'Clearing threshold');
    await main(page).getByRole('button', { name: 'Reject' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Reject this threshold?' });
    await dialog.getByRole('textbox').fill('Too high for this branch network');
    await dialog.getByRole('button', { name: 'Reject' }).click();
    await expect(mainText(page, 'Too high for this branch network')).toBeVisible();
  });

  test('shows a watched account over its threshold, and stops watching it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'balance-watch-as-approver');
    const account = `/accounting/accounts/${glAccountSeedId(4)}`;
    await enter(page, account, 'Assets account 1.2');
    await expect(mainText(page, /Over the suspense threshold of KES\s5,000\.00/)).toBeVisible();
    await page.goto(`${account}/edit`);
    await main(page).getByRole('combobox', { name: 'Balance watch' }).click();
    await page.getByRole('option', { name: 'None', exact: true }).click();
    await main(page).getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Assets account 1.2' })).toBeVisible();
    await expect(page.getByText(/Over the suspense threshold/)).toHaveCount(0);
  });

  test('a reader sees the list from the chart and no actions', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'balance-watch-as-reader');
    await enter(page, '/accounting/accounts', HEADING);
    // The header lives in the layout: switching tabs keeps it, rather than drawing it again.
    const title = await page.getByRole('heading', { level: 1, name: HEADING }).elementHandle();
    await main(page).getByRole('tab', { name: 'Balance watch' }).click();
    await expect(rowsOf(page, 'Thresholds')).toHaveCount(6);
    expect(await title.evaluate((node) => node.isConnected)).toBe(true);
    await expect(page.getByRole('link', { name: 'Propose threshold' })).toHaveCount(0);
    await page.goto(CLEARING);
    await expect(page.getByRole('heading', { level: 1, name: 'Clearing threshold' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
    await page.goto(`${LIST}/${glAccountSeedId(1)}`);
    await expect(notFoundHeading(page)).toBeVisible();
  });

  for (const testCase of A11Y_CASES) {
    test(`has no serious or critical accessibility violations (${testCase.colorScheme}, ${testCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, testCase);
      await authenticate(context, testInfo, 'balance-watch-as-approver');
      await enter(page, LIST, HEADING);
      await expectA11yCaseApplied(page, testCase);
      await expectNoSeriousOrCriticalViolations(page);
      for (const [path, heading] of [
        [CLEARING, 'Clearing threshold'],
        [`${LIST}/new`, 'Propose a balance watch threshold'],
      ] as const) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});

test.describe('trial balance export', () => {
  const REPORT = '/accounting/reports/trial-balance?from=2026-01-01&to=2026-09-07';

  test('downloads the report as a CSV', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-report-exporter');
    await enter(page, '/accounting/reports', 'Reports');
    await page.goto(REPORT);
    const started = page.waitForEvent('download');
    await main(page).getByRole('button', { name: 'Export CSV' }).click();
    const download = await started;
    expect(download.suggestedFilename()).toBe('trial-balance-01-01-2026-07-09-2026.csv');
    expect(await readFile(await download.path(), 'utf8')).toContain('1000-1.2');
    await expectNoSeriousOrCriticalViolations(page);
  });
});
