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
  test('changes a phone number, with every other number typed again', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${RECORD}/identity`, { heading: 'Achieng Sample' });
    await expect(main(page).getByRole('link', { name: 'Add number or contact' })).toHaveCount(0);
    await follow(page, 'Change Phone');
    await box(page, 'Phone').fill('700000199');
    await press(page, 'Continue');
    await box(page, 'Email').fill('achieng@example.com');
    await box(page, 'National ID').fill('99999999');
    await box(page, 'Passport').fill('bk 012345');
    await box(page, 'Tax number').fill('A001234432Z');
    await press(page, 'Propose change');
    await expect(mainText(page, /This is not the one on record/)).toBeVisible();
    await box(page, 'National ID').fill('1123-4567');
    await press(page, 'Propose change');

    await isProposed(page);
    // The others are as they were, so only the phone number is a change.
    await expect(table(page, 'Identity and contacts').getByRole('row')).toHaveCount(2);
    await expect(table(page, 'Identity and contacts')).toContainText('Phone');
  });

  test('takes a number off the record', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${RECORD}/identity`, { heading: 'Achieng Sample' });
    await follow(page, 'Remove Passport');
    await expect(mainText(page, /Passport is taken off the record once/)).toBeVisible();
    await box(page, 'Email').fill('achieng@example.com');
    await box(page, 'National ID').fill('11234567');
    await box(page, 'Phone').fill('700000101');
    await box(page, 'Tax number').fill('A001234432Z');
    await press(page, 'Propose change');
    await isProposed(page);
  });

  test('ends an employment, and says when a payroll number was typed wrong', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${RECORD}/employment`, { heading: 'Achieng Sample' });
    await main(page)
      .getByRole('link', { name: /^Edit .*Tea/ })
      .click();
    await expect(box(page, 'Payroll number')).toHaveValue('');
    await box(page, 'Payroll number').fill('TF/00417');
    await main(page).getByLabel('Last day').fill('2026-06-30');
    await press(page, 'Continue');
    await box(page, /^Payroll number at/).fill('H-22');
    await press(page, 'Propose change');
    await expect(mainText(page, /This is not the one on record/)).toBeVisible();
    await box(page, /^Payroll number at/).fill('h-220');
    await press(page, 'Propose change');
    await isProposed(page);
  });

  test('shares what a nominee receives again when another is taken off', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${RECORD}/related-parties`, { heading: 'Achieng Sample' });
    await main(page).getByRole('link', { name: 'Remove Adhiambo Sample' }).first().click();
    await expect(mainText(page, /Adhiambo Sample is taken off the record once/)).toBeVisible();
    await press(page, 'Continue');
    await expect(mainText(page, /Together they have to be 100.00%/)).toBeVisible();
    await box(page, /Share of Otieno Sample/).fill('100');
    await press(page, 'Continue');
    await box(page, 'Contact of Otieno Sample (next of kin)').fill('0700000102');
    await box(page, 'Contact of Otieno Sample (nominee)').fill('0700000102');
    await box(page, 'Identification number of Otieno Sample (nominee)').fill('22345678');
    await press(page, 'Propose change');
    await isProposed(page);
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
