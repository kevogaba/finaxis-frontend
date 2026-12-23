import { expect, test, type Page } from '@playwright/test';
import { fiscalPeriodSeedId } from './fake-api/routes/fiscal-calendar.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  headerMenuItem,
  mainText,
  notFoundHeading,
  rowsOf,
} from './support/admin';
import { authenticate } from './support/auth';

// Period-end FX revaluation in the browser, against the e2e fake API. August 2026 is open and ended,
// and holds USD 1,000 at Head Office carried at KES 129,500; the closing rate is 129.1.

const LIST = '/accounting/fx-revaluations';
const AUGUST = fiscalPeriodSeedId(2026, 8);
const PREVIEW = `${LIST}/periods/${AUGUST}`;
const HEADING = 'FX revaluation preview';
const RUN_HEADING = 'FX revaluation for Mon, 31 Aug 2026';
const enter = (page: Page, pathname: string, heading: string) =>
  enterAdmin(page, pathname, { heading, branch: null });
const main = (page: Page) => page.getByRole('main');
const runButton = (page: Page) => main(page).getByRole('button', { name: 'Run revaluation' });

test.describe('FX revaluation', () => {
  test('goes from the period to a posted run, once', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'fx-revaluation-as-runner');
    await enter(page, `/accounting/fiscal/periods/${AUGUST}`, 'August 2026');
    await headerMenuItem(page, 'August 2026', 'FX revaluation');
    await expect(page.getByRole('heading', { level: 1, name: HEADING })).toBeVisible();
    await expect(mainText(page, /1 balance needs adjusting/)).toBeVisible();
    const line = main(page).getByRole('row', { name: /1000-3\.2/ });
    await expect(line).toContainText('129.1 KES per 1 USD');
    await expect(line).toContainText(/Loss KES\s400\.00/);

    await runButton(page).click();
    const dialog = page.getByRole('dialog', { name: 'Run this revaluation?' });
    await expect(dialog).toContainText('No second person approves it');
    await dialog.getByRole('button', { name: 'Run revaluation' }).click();

    await expect(page.getByRole('heading', { level: 1, name: RUN_HEADING })).toBeVisible();
    await expect(mainText(page, '1 of 1', { exact: true })).toBeVisible();
    const posted = main(page).getByRole('row', { name: /1000-3\.2/ });
    await expect(posted).toContainText('Assets account 3.2');
    await posted.getByRole('link', { name: 'View journal for 1000-3.2' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Journal');

    await page.goto(PREVIEW);
    await expect(mainText(page, /already matches its closing rate/)).toBeVisible();
    await expect(mainText(page, /There is nothing to adjust\.$/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Run revaluation' })).toHaveCount(0);
    await main(page).getByRole('link', { name: 'Past runs for this period' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'FX revaluations' })).toBeVisible();
    await expect(rowsOf(page, 'FX revaluations')).toHaveCount(2);
    await expect(mainText(page, /Period ending/).first()).toBeVisible();
  });

  test('a missing closing rate blocks the run and links to its proposal', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'fx-revaluation-missing-rate');
    await enter(page, PREVIEW, HEADING);
    await expect(mainText(page, /can't be revalued or closed without one/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Run revaluation' })).toHaveCount(0);
    await main(page).getByRole('link', { name: 'Propose a closing rate for USD' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Propose exchange rates' }),
    ).toBeVisible();
    await expect(main(page).getByRole('textbox', { name: 'Currency 1', exact: true })).toHaveValue(
      'USD',
    );
  });

  test('says when no account can take the gain or loss, and stays open', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'fx-revaluation-no-account');
    await enter(page, PREVIEW, HEADING);
    await runButton(page).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Run revaluation' }).click();
    await expect(dialog.getByRole('alert')).toContainText('FX revaluation designation');
  });

  test('leaves the run out of a period with nothing to revalue, and says when one is still running', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'fx-revaluation-as-runner');
    await enter(page, `${LIST}/periods/${fiscalPeriodSeedId(2026, 7)}`, HEADING);
    await expect(mainText(page, /^No foreign-currency balances need revaluing/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Run revaluation' })).toHaveCount(0);
    await page.goto(`${LIST}/periods/${fiscalPeriodSeedId(2026, 9)}`);
    await expect(mainText(page, /reaches the last day of the period\.$/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Run revaluation' })).toHaveCount(0);
  });

  test('a reader sees the preview without the run, and unknown ids are not found', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'fx-revaluation-as-reader');
    await enter(page, PREVIEW, HEADING);
    await expect(main(page).getByRole('row', { name: /1000-3\.2/ })).toBeVisible();
    await expect(runButton(page)).toHaveCount(0);
    for (const path of ['', '/periods']) {
      await page.goto(`${LIST}${path}/00000000-0000-4000-8000-000000000000`);
      await expect(notFoundHeading(page)).toBeVisible();
    }
  });
});

test.describe('FX revaluation: accessibility', () => {
  for (const testCase of A11Y_CASES) {
    test(`no serious violations (${testCase.colorScheme}, ${testCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, testCase);
      await authenticate(context, testInfo, 'fx-revaluation-as-runner');
      await enter(page, PREVIEW, HEADING);
      await expectA11yCaseApplied(page, testCase);
      await expectNoSeriousOrCriticalViolations(page);
      await runButton(page).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
      await dialog.getByRole('button', { name: 'Run revaluation' }).click();
      await expect(page.getByRole('heading', { level: 1, name: RUN_HEADING })).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(LIST);
      await expect(rowsOf(page, 'FX revaluations')).toHaveCount(2);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
