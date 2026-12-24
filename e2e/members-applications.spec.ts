import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  rowsOf,
} from './support/admin';
import { authenticate, clickMuiOption, selectMuiOption } from './support/auth';

const LIST = '/members/applications';
const START = `${LIST}/new`;
const OWN = `/members/${MEMBER_IDS.draft}`;
const main = (page: Page) => page.getByRole('main');
const field = (page: Page, name: RegExp) => main(page).getByRole('textbox', { name });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

async function pick(page: Page, label: RegExp, typed: string, option: string): Promise<void> {
  await main(page).getByRole('combobox', { name: label }).fill(typed);
  await clickMuiOption(page.getByRole('option', { name: option, exact: true }));
}

/** The market's country is filled in where the institution's pack can be read. */
async function setCountry(page: Page, country: string): Promise<void> {
  const shown = main(page).getByRole('combobox', { name: 'Country' });
  if ((await shown.inputValue()) === '') await pick(page, /Country/, country, country);
}

test.describe('member applications', () => {
  test('starts an application, and fills it in section by section', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, LIST, { heading: 'Applications' });
    await expect(rowsOf(page, 'Applications')).toHaveCount(3);
    await main(page).getByRole('link', { name: 'Start application' }).click();
    await expect(heading(page, 'Start application')).toBeVisible();

    await field(page, /First name/).fill('Neema');
    await field(page, /Last name/).fill('Example');
    await pick(page, /Home branch/, 'West', 'Westlands Branch');
    await selectMuiOption(page, 'Preferred language', /Swahili/);
    await main(page).getByRole('button', { name: 'Start application' }).click();

    await expect(heading(page, 'Neema Example')).toBeVisible();
    await expect(page).toHaveTitle(/^Member record/);
    await expect(mainText(page, 'Not started')).toHaveCount(3);

    await main(page).getByRole('link', { name: 'Add personal details' }).first().click();
    await expect(heading(page, 'Edit personal details')).toBeVisible();
    // The day alone: the browser reports it as no date at all.
    const birth = main(page).getByLabel(/Date of birth/);
    await birth.focus();
    await page.keyboard.type('12');
    await main(page).getByRole('button', { name: 'Save changes' }).click();
    await expect(birth).toHaveAccessibleDescription('Enter the whole date, or clear it.');
    await expect(birth).toBeFocused();
    await birth.fill('1990-02-01');
    await selectMuiOption(page, 'Gender', /Female/);
    await pick(page, /Nationality/, 'Ken', 'Kenya');
    await main(page).getByRole('button', { name: 'Save changes' }).click();

    await expect(heading(page, 'Neema Example')).toBeVisible();
    await expect(mainText(page, '1 Feb 1990')).toBeVisible();
    await main(page).getByRole('link', { name: 'Edit name and membership' }).click();
    await expect(field(page, /First name/)).toHaveValue('Neema');
    await field(page, /Middle name/).fill('Asha');
    await main(page).getByRole('button', { name: 'Save changes' }).click();
    await expect(heading(page, 'Neema Asha Example')).toBeVisible();
    await expect(mainText(page, '1 Feb 1990')).toBeVisible();

    // The addresses never hold an application up: they are offered in the list only.
    await main(page).getByRole('link', { name: 'Add addresses' }).click();
    await expect(heading(page, 'Add addresses')).toBeVisible();
    await field(page, /Line 1/).fill('1 Example Lane');
    await setCountry(page, 'Kenya');
    await main(page).getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: 'Postal address' })).toBeFocused();
    await expect(field(page, /Line 1/)).toHaveValue('');
    await main(page).getByRole('button', { name: 'Save addresses' }).click();

    await expect(page.getByRole('tab', { name: 'Addresses', selected: true })).toBeVisible();
    await expect(mainText(page, '1 Example Lane')).toBeVisible();
    // From here on each address is a small form of its own.
    await main(page).getByRole('link', { name: 'Add postal address' }).click();
    await expect(heading(page, 'Edit postal address')).toBeVisible();
    await field(page, /Line 1/).fill('P.O. Box 1');
    await setCountry(page, 'Kenya');
    await main(page).getByRole('button', { name: 'Save changes' }).click();
    await expect(mainText(page, 'P.O. Box 1')).toBeVisible();
    await expect(mainText(page, '1 Example Lane')).toBeVisible();

    await page.getByRole('tab', { name: 'Overview' }).click();
    // Saving the addresses kept the person.
    await expect(mainText(page, '1 Feb 1990')).toBeVisible();
    await expect(mainText(page, 'Not started')).toHaveCount(1);

    // The main button now leads to what is left.
    await main(page).getByRole('link', { name: 'Add identity and contacts' }).first().click();
    await expect(heading(page, 'Edit identity and contacts')).toBeVisible();
    await field(page, /^National ID$/).fill('9876-5432');
    await main(page).getByLabel('National ID expiry date').fill('2031-12-31');
    await field(page, /^Phone/).fill('0700 000 199');
    await main(page).getByRole('button', { name: 'Save changes' }).click();
    await expect(heading(page, 'Neema Asha Example')).toBeVisible();
    await expect(mainText(page, 'Not started')).toHaveCount(0);
    await main(page).getByRole('tab', { name: 'Identity and contacts' }).click();
    await expect(rowsOf(page, 'Identity and contacts')).toHaveCount(3);
    await expect(mainText(page, '98765432')).toBeVisible();
    await expect(mainText(page, '+254700000199')).toBeVisible();

    await main(page).getByRole('link', { name: 'Back to applications' }).click();
    await expect(rowsOf(page, 'Applications')).toHaveCount(4);
    await expect(rowsOf(page, 'Applications').nth(3)).toContainText('Westlands Branch');
  });

  test('refuses a save on a page that is out of date, and reloads it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${OWN}/edit/personal`, { heading: 'Edit personal details' });
    const other = await context.newPage();
    await other.goto(`${OWN}/edit/personal`);
    await field(other, /Occupation/).fill('Farmer');
    await main(other).getByRole('button', { name: 'Save changes' }).click();
    await expect(heading(other, 'Amina Draftee')).toBeVisible();

    await field(page, /Occupation/).fill('Teacher');
    await main(page).getByRole('button', { name: 'Save changes' }).click();
    await expect(
      mainText(page, /This application changed after you opened this page\. Nothing was saved\./),
    ).toBeVisible();
    await expect(field(page, /Occupation/)).toHaveValue('Teacher');
    await main(page).getByRole('link', { name: 'Reload without saving' }).click();
    await expect(field(page, /Occupation/)).toHaveValue('Farmer');

    await field(page, /Occupation/).fill('Teacher');
    await main(page).getByRole('button', { name: 'Save changes' }).click();
    await expect(heading(page, 'Amina Draftee')).toBeVisible();
    await expect(mainText(page, 'Teacher')).toBeVisible();
  });

  test('takes a phone number of another length to its field, and saves nothing', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${OWN}/edit/identity`, { heading: 'Edit identity and contacts' });
    const held = await field(page, /^National ID$/).inputValue();
    await field(page, /^National ID$/).fill('');
    await field(page, /^Phone/).fill('256 772 123 456');
    await main(page).getByRole('button', { name: 'Save changes' }).click();
    await expect(
      mainText(page, "The phone number wasn't accepted. Nothing was saved."),
    ).toBeVisible();
    await expect(field(page, /^Phone/)).toBeFocused();
    await expect(field(page, /^Phone/)).toHaveValue('256 772 123 456');
    await page.goto(`${OWN}/edit/identity`);
    await expect(field(page, /^National ID$/)).toHaveValue(held);
  });

  test('keeps another person’s draft closed', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    const theirs = `/members/${MEMBER_IDS.checkerDraft}`;
    await enterAdmin(page, theirs, { heading: 'Bakari Draftee' });
    await expect(
      mainText(page, 'Only the person who started this application can change it.'),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: /^(Add|Edit) / })).toHaveCount(0);
    await page.goto(`${theirs}/addresses`);
    await expect(mainText(page, 'Postal address')).toBeVisible();
    await expect(page.getByRole('link', { name: /^(Add|Edit) / })).toHaveCount(0);
    await page.goto(`${theirs}/edit/addresses/postal`);
    await expect(mainText(page, "This application isn't yours to change")).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
  });

  test('has a branch-scoped person choose their branch first', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-branch-capturer');
    // At All branches the platform's own check of the route would refuse (BG-03).
    await enterAdmin(page, LIST, {
      heading: 'Applications',
      branch: /All branches/,
    });
    await expect(page.getByRole('link', { name: 'Start application' })).toHaveCount(0);
    await page.goto(START);
    await expect(mainText(page, 'Choose your branch first')).toBeVisible();
  });

  test('lets a branch-scoped person start one at their branch', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-branch-capturer');
    await enterAdmin(page, START, { heading: 'Start application' });
    await field(page, /First name/).fill('Neema');
    await field(page, /Last name/).fill('Example');
    await pick(page, /Home branch/, 'Head', 'Head Office');
    await main(page).getByRole('button', { name: 'Start application' }).click();
    await expect(heading(page, 'Neema Example')).toBeVisible();
    await main(page).getByRole('link', { name: 'Add addresses' }).click();
    await expect(heading(page, 'Add addresses')).toBeVisible();
  });

  test('offers nothing to a reader without the code', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-branch-scoped');
    await enterAdmin(page, LIST, { heading: 'Applications' });
    await expect(mainText(page, 'Only members of branches you can view are shown.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Start application' })).toHaveCount(0);
    await page.goto(START);
    await expect(mainText(page, "Your role doesn't let you start applications.")).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious accessibility violation (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members');
      await enterAdmin(page, LIST, { heading: 'Applications' });
      for (const [path, title] of [
        [LIST, 'Applications'],
        [START, 'Start application'],
        [OWN, 'Amina Draftee'],
        [`${OWN}/edit/personal`, 'Edit personal details'],
        [`${OWN}/edit/name`, 'Edit name and membership'],
        [`${OWN}/addresses`, 'Amina Draftee'],
        [`${OWN}/edit/addresses`, 'Add addresses'],
        [`${OWN}/edit/addresses/postal`, 'Edit postal address'],
        [`${OWN}/edit/identity`, 'Edit identity and contacts'],
      ] as const) {
        await page.goto(path);
        await expect(heading(page, title)).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBeLessThanOrEqual(0);
      }
    });
  }
});
