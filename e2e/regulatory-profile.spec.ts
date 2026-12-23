import { expect, test, type Page } from '@playwright/test';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
} from './support/admin';
import { authenticate } from './support/auth';

const PATH = '/admin/regulatory-profile';
const enter = (page: Page) => enterAdmin(page, PATH, { heading: 'Regulatory profile' });

test.describe('regulatory profile', () => {
  test('shows the pack in force, its languages with the default marked, and its parameters', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page);

    await expect(
      page
        .getByRole('navigation', { name: 'Administration' })
        .getByRole('link', { name: 'Regulatory profile' }),
    ).toBeVisible();
    const pack = page.getByRole('main').getByRole('region', { name: 'Regulatory pack' });
    await expect(pack).toContainText(
      'Kenya specified non-deposit-taking Sacco societies (LN 82 of 2020)',
    );
    await expect(pack).toContainText('Kenya');
    // Version 1 ends on 31-12-2026; an open-ended version is covered by the fake API spec.
    await expect(pack).toContainText('31 Dec 2026');

    const languages = page.getByRole('main').getByRole('region', { name: 'Languages' });
    await expect(languages).toContainText('English (default)');
    await expect(languages).toContainText('This application is shown in English.');
    // One language: no switcher is offered (ADR 0060 W7).
    await expect(page.getByRole('main').getByRole('combobox')).toHaveCount(0);

    const parameters = page.getByRole('main').getByRole('table', { name: 'Parameters' });
    await expect(parameters.getByRole('row', { name: /Min liquidity ratio pct/ })).toContainText(
      '10%',
    );
    await expect(parameters.getByRole('row', { name: /Default language/ })).toContainText('en');
    await expect(parameters.getByRole('row')).toHaveCount(11);
  });

  test('explains an institution with no pack in force, with no table and no error', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-unbound');
    await enter(page);

    const main = page.getByRole('main');
    await expect(
      main.getByText(
        'No regulatory pack is in force for your institution yet. A platform administrator binds one.',
      ),
    ).toBeVisible();
    await expect(main.getByRole('table', { name: 'Parameters' })).toHaveCount(0);
    await expect(main.getByText('Something went wrong')).toHaveCount(0);
  });

  test('shows the forbidden state, and hides the nav item, without regulatory_policy.view', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-denied');
    await enter(page);

    await expect(page.getByRole('main').getByText("You don't have permission")).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Administration' })
        .getByRole('link', { name: 'Regulatory profile' }),
    ).toHaveCount(0);
  });

  test.describe('accessibility', () => {
    for (const a11yCase of A11Y_CASES) {
      test(`has no serious a11y violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await applyA11yCase(page, a11yCase);
        await authenticate(context, testInfo);
        await enter(page);
        await expect(
          page.getByRole('main').getByRole('table', { name: 'Parameters' }),
        ).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      });
    }
  });
});
