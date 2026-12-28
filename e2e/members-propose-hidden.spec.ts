import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  openSection,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const RECORD = `/members/${MEMBER_IDS.recorded}`;
const PARTY = '1e300000-0000-4000-8000-00000000000';
const main = (page: Page) => page.getByRole('main');
const box = (page: Page, name: string | RegExp) => main(page).getByRole('textbox', { name });
const press = (page: Page, name: string) => main(page).getByRole('button', { name }).click();
const follow = (page: Page, name: string) => main(page).getByRole('link', { name }).click();
const table = (page: Page, name: string) => main(page).getByRole('table', { name });
const isProposed = (page: Page) =>
  expect(mainText(page, /somebody else has to approve it/)).toBeVisible();

test.describe('proposing a change to values a record hides (MG-21)', () => {
  test('changes a phone number, and no other is typed again', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${RECORD}/identity`, { heading: 'Achieng Sample' });
    await expect(main(page).getByRole('link', { name: 'Add number or contact' })).toHaveCount(0);
    await follow(page, 'Change Phone');
    await expect(main(page).getByRole('textbox')).toHaveCount(1);
    await box(page, 'Phone').fill('700000199');
    await press(page, 'Propose change');

    await isProposed(page);
    // The others are as they were, so only the phone number is a change.
    await expect(table(page, 'Identity and contacts').getByRole('row')).toHaveCount(2);
    await expect(table(page, 'Identity and contacts')).toContainText('Phone');
    // The platform says what the change still needs.
    await expect(mainText(page, /can’t be approved yet. Needs a signed form/)).toBeVisible();
  });

  test('takes a number off the record', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${RECORD}/identity`, { heading: 'Achieng Sample' });
    await follow(page, 'Remove Passport');
    await expect(mainText(page, /Passport is taken off the record once/)).toBeVisible();
    await press(page, 'Propose change');
    await isProposed(page);
  });

  test('ends an employment, and leaves the others alone', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${RECORD}/employment`, { heading: 'Achieng Sample' });
    await main(page)
      .getByRole('link', { name: /^Edit .*Tea/ })
      .click();
    await expect(box(page, 'Payroll number')).toHaveValue('');
    await main(page).getByLabel('Last day').fill('2026-06-30');
    await press(page, 'Propose change');
    await isProposed(page);
    // Whoever proposed it didn't type the payroll number: it stays, and stays hidden from them.
    await expect(mainText(page, '****0417').first()).toBeVisible();
    await expect(page.getByText('TF/00417')).toHaveCount(0);
  });

  test('takes a payroll number off with a choice of its own', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${RECORD}/employment`, { heading: 'Achieng Sample' });
    await main(page)
      .getByRole('link', { name: /^Edit .*Tea/ })
      .click();
    await main(page).getByRole('checkbox', { name: 'Take the payroll number off' }).check();
    await press(page, 'Propose change');
    await isProposed(page);
    // Only the old side still has it.
    await expect(mainText(page, '****0417')).toHaveCount(1);
  });

  test('shares what a nominee receives again when another is taken off', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${RECORD}/related-parties`, { heading: 'Achieng Sample' });
    await main(page).getByRole('link', { name: 'Remove Adhiambo Sample' }).first().click();
    await expect(mainText(page, /Adhiambo Sample is taken off the record once/)).toBeVisible();
    await expect(mainText(page, /All the shares come to 100/)).toBeVisible();
    await box(page, /Share of Otieno Sample/).fill('100');
    await press(page, 'Propose change');
    await isProposed(page);
  });

  test('changes a nominee and keeps their hidden contact', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, RECORD, { heading: 'Achieng Sample' });
    await page.goto(`${RECORD}/edit/related-parties/nominee/${PARTY}2`);
    await box(page, 'Full name').fill('Otieno Renamed');
    await press(page, 'Propose change');
    await isProposed(page);
    // Whoever proposed it didn't type the contact, so it stays hidden from them.
    await expect(mainText(page, 'Otieno Renamed').first()).toBeVisible();
    await expect(page.getByText(/0700000102|\+254700000102/)).toHaveCount(0);
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious violations and no sideways scroll (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members');
      await enterAdmin(page, RECORD, { heading: 'Achieng Sample' });
      for (const [path, title] of [
        ['identity', 'Achieng Sample'],
        ['edit/identity/passport', 'Change Passport'],
        ['edit/identity/phone/remove', 'Remove Phone'],
        ['edit/employment/new', 'Add employment'],
        [`edit/related-parties/nominee/${PARTY}2/share`, "Edit nominee's share and contact"],
        [`edit/related-parties/beneficiary/${PARTY}4/remove`, 'Remove beneficiary'],
      ] as const) {
        await page.goto(`${RECORD}/${path}`);
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }

  test('adds a number of a type that isn’t recorded', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, '/members', { heading: 'Register' });
    await page.goto('/members?member_type=CORPORATE');
    await follow(page, 'Umoja Example Traders Ltd');
    await openSection(page, 'Profile', 'Identity and contacts');
    await follow(page, 'Add number or contact');
    await selectMuiOption(page, 'Type', /Email/);
    await box(page, 'Email').fill('office@example.org');
    await expect(main(page).getByRole('button', { name: /Continue|Propose change/ })).toBeVisible();
  });
});
