import { expect, test, type Page } from '@playwright/test';
import { EMPLOYER_IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  rowsOf,
} from './support/admin';
import { authenticate, clickInMuiPopover } from './support/auth';

const OWN = `/members/${MEMBER_IDS.draft}`;
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => main(page).getByLabel(name);

async function chooseEmployer(page: Page, name: RegExp) {
  await main(page)
    .getByRole('combobox', { name: /Employer/ })
    .fill('sample');
  await clickInMuiPopover(page.getByRole('option', { name }));
}

test.describe('a member’s employment', () => {
  test('is recorded on an application one at a time, and edited and removed from its tab', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, OWN, { heading: 'Amina Draftee' });
    await main(page).getByRole('link', { name: 'Add employment' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Add employment' })).toBeVisible();

    await chooseEmployer(page, /Sample Tea Factory/);
    // Another member has this one.
    await field(page, 'Payroll number').fill('tf/00417');
    await field(page, 'First day').fill('2024-02-01');
    await button(page, 'Add employment').click();
    await expect(field(page, 'Payroll number')).toHaveAccessibleDescription(
      'Another member or application has this payroll number with the employer.',
    );
    await field(page, 'Payroll number').fill('tf/00 900');
    await field(page, 'Last day').fill('2024-01-31');
    await button(page, 'Add employment').click();
    await expect(field(page, 'Last day')).toHaveAccessibleDescription(
      "The last day can't be before the first.",
    );
    await field(page, 'Last day').fill('2024-12-31');
    await button(page, 'Add employment').click();
    await expect(page).toHaveURL(new RegExp(`${OWN}/employment$`));
    await expect(rowsOf(page, 'Employment').nth(1)).toContainText('TF/00900');

    // The same employer again, on a day the first includes.
    await main(page).getByRole('link', { name: 'Add employment' }).click();
    await chooseEmployer(page, /Sample Tea Factory/);
    await field(page, 'First day').fill('2024-12-31');
    await button(page, 'Add employment').click();
    await expect(field(page, 'First day')).toHaveAccessibleDescription(
      'Another employment with this employer includes some of these days.',
    );
    await field(page, 'First day').fill('2025-01-01');
    await button(page, 'Add employment').click();
    await expect(rowsOf(page, 'Employment')).toHaveCount(3);
    await expect(rowsOf(page, 'Employment').nth(2)).toContainText('No end date');

    await main(page)
      .getByRole('link', { name: /^Edit Sample Tea Factory from 1 Jan 2025/ })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Edit employment' })).toBeVisible();
    await expect(field(page, 'First day')).toHaveValue('2025-01-01');
    await expect(main(page).getByRole('combobox')).toHaveCount(0);
    await field(page, 'Last day').fill('2025-06-30');
    await button(page, 'Save changes').click();
    await expect(rowsOf(page, 'Employment').nth(2)).toContainText('30 Jun 2025');
    await expect(rowsOf(page, 'Employment').nth(1)).toContainText('TF/00900');

    await main(page)
      .getByRole('button', { name: /^Remove Sample Tea Factory from 1 Feb 2024/ })
      .click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
    await expect(rowsOf(page, 'Employment')).toHaveCount(2);
  });

  test('is shown for an admitted member with its payroll numbers masked', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `/members/${MEMBER_IDS.recorded}/employment`, {
      heading: 'Achieng Sample',
    });
    await expect(mainText(page, 'Only part of each payroll number is shown.')).toBeVisible();
    await expect(rowsOf(page, 'Employment')).toHaveCount(3);
    await expect(rowsOf(page, 'Employment').nth(2)).toContainText('****0417');
    // Its officer proposes a new one, for a second person to approve.
    await expect(main(page).getByRole('link', { name: 'Add employment' })).toBeVisible();
    await main(page).getByRole('link', { name: 'Example Hospital', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/members/employers/${EMPLOYER_IDS.inactive}$`));
  });

  test('can be added without the register of employers', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-no-employers');
    await enterAdmin(page, `${OWN}/employment`, { heading: 'Amina Draftee' });
    await main(page).getByRole('link', { name: 'Add employment' }).click();
    await main(page)
      .getByRole('combobox', { name: /Employer/ })
      .click();
    await expect(
      page.getByRole('option', { name: /Example Schools|Example/ }).first(),
    ).toBeVisible();
    // One that isn't active is never a choice.
    await expect(page.getByRole('option', { name: /Example Hospital/ })).toHaveCount(0);
  });

  test('an address from before a change leads to the tab', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${OWN}/edit/employment/1e500000-0000-4000-8000-000000000099`, {
      heading: 'Amina Draftee',
    });
    await expect(page).toHaveURL(new RegExp(`${OWN}/employment$`));
    await expect(mainText(page, 'No employment recorded')).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    for (const [name, path, heading] of [
      ['the tab', `/members/${MEMBER_IDS.recorded}/employment`, 'Achieng Sample'],
      ['the form', `${OWN}/edit/employment/new`, 'Add employment'],
    ] as const) {
      test(`has no serious or critical violations: ${name} (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await applyA11yCase(page, a11yCase);
        await authenticate(context, testInfo, 'members');
        await enterAdmin(page, path, { heading });
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      });
    }
  }
});
