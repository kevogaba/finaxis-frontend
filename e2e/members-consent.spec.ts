import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
} from './support/admin';
import { authenticate, clickMuiOption, selectMuiOption } from './support/auth';

const RECORD = `/members/${MEMBER_IDS.recorded}`;
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const row = (page: Page, table: string, text: string) =>
  main(page).getByRole('table', { name: table }).getByRole('row').filter({ hasText: text });

test.describe('consent of a member', () => {
  test('records a withdrawal, which ends what they agreed to', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, '/members', { heading: 'Register' });
    await page.goto(RECORD);
    await page.getByRole('tab', { name: 'Consent' }).click();
    await expect(row(page, 'Consent now', 'Marketing messages, text message')).toContainText('Yes');
    await expect(row(page, 'Consent now', 'Marketing messages, email')).toContainText('Not asked');

    await main(page).getByRole('link', { name: 'Record an answer' }).click();
    await expect(heading(page, 'Record an answer')).toBeVisible();
    await selectMuiOption(page, 'Asked about', /Marketing messages/);
    await main(page).getByRole('combobox', { name: 'Answer', exact: true }).click();
    await clickMuiOption(page.getByRole('option', { name: /They refused/ }));
    await expect(main(page).getByRole('note')).toContainText('opens a data request');
    await selectMuiOption(page, 'How they answered', /In person/);
    await main(page)
      .getByRole('textbox', { name: /Version of the wording/ })
      .fill('2026-01');
    await main(page).getByRole('button', { name: 'Record answer' }).click();

    // A no for every channel ends the older yes to one of them.
    await expect(row(page, 'Consent now', 'Marketing messages, text message')).toContainText(
      'In person',
    );
    await expect(row(page, 'Consent now', 'Marketing messages, email')).toContainText('No');
    await expect(row(page, 'Every answer', 'Marketing messages, every channel')).toHaveCount(1);
    await expect(row(page, 'Every answer', 'Marketing messages, text message')).toHaveCount(1);
  });

  test('is read only for someone who can’t record it', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-branch-scoped');
    await enterAdmin(page, '/members', { heading: 'Register' });
    await page.goto(`${RECORD}/consents`);
    await expect(main(page).getByRole('table', { name: 'Consent now' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Record an answer' })).toHaveCount(0);
    await page.goto(`${RECORD}/consents/new`);
    await expect(main(page).getByText(/doesn't let you record/)).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious or critical violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members');
      await enterAdmin(page, '/members', { heading: 'Register' });
      await page.goto(`${RECORD}/consents`);
      await expect(main(page).getByRole('table', { name: 'Every answer' })).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(`${RECORD}/consents/new`);
      await expect(heading(page, 'Record an answer')).toBeVisible();
      await selectMuiOption(page, 'Asked about', /Marketing messages/);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
