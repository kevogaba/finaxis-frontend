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
    await expect(mainText(page, 'Not started')).toHaveCount(9);
    await expect(
      mainText(
        page,
        'Needs a photo, an identity document and proof that the entrance fee was paid.',
      ),
    ).toBeVisible();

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

    // The platform still asks for two of them, so the section is not done.
    await expect(mainText(page, 'Needs a marital status and an occupation.')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Edit personal details' })).toHaveCount(2);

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
    await expect(mainText(page, 'Not started')).toHaveCount(7);

    await main(page).getByRole('link', { name: 'Add identity and contacts' }).click();
    await expect(heading(page, 'Edit identity and contacts')).toBeVisible();
    await field(page, /^National ID$/).fill('9876-5432');
    await main(page).getByLabel('National ID expiry date').fill('2031-12-31');
    await field(page, /^Phone/).fill('0700 000 199');
    await main(page).getByRole('button', { name: 'Save changes' }).click();
    await expect(heading(page, 'Neema Asha Example')).toBeVisible();
    await expect(mainText(page, 'Not started')).toHaveCount(6);
    await expect(mainText(page, 'Needs a tax number.')).toBeVisible();
    await main(page).getByRole('tab', { name: 'Identity and contacts' }).click();
    await expect(rowsOf(page, 'Identity and contacts')).toHaveCount(3);
    await expect(mainText(page, '98765432')).toBeVisible();
    await expect(mainText(page, '+254700000199')).toBeVisible();

    await main(page).getByRole('link', { name: 'Back to applications' }).click();
    await expect(rowsOf(page, 'Applications')).toHaveCount(4);
    await expect(rowsOf(page, 'Applications').nth(3)).toContainText('Westlands Branch');
  });

  test('says when everything needed is recorded', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-ready');
    await enterAdmin(page, OWN, { heading: 'Amina Draftee' });
    await expect(mainText(page, 'Everything needed is recorded.')).toBeVisible();
    await expect(mainText(page, 'Not started, optional')).toHaveCount(3);
  });

  test('says when the institution’s own rules leave something unchecked', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-kyc-unset');
    await enterAdmin(page, OWN, { heading: 'Amina Draftee' });
    await expect(main(page).getByRole('note')).toContainText(
      "More may be needed than is listed here: no by-laws are in force and the regulatory pack doesn't say which identity details and documents a member needs.",
    );
    await page.goto(`${LIST}/new`);
    await expect(main(page).getByRole('note')).toHaveText(
      'No by-laws are in force, so only an individual can apply for now.',
    );
    await expect(main(page).getByLabel(/Member type/)).toHaveCount(0);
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
    const reload = main(page).getByRole('link', { name: 'Reload without saving' });
    await expect(reload).toHaveCSS('text-decoration-line', 'underline');
    await reload.click();
    await expect(field(page, /Occupation/)).toHaveValue('Farmer');

    await field(page, /Occupation/).fill('Teacher');
    await main(page).getByRole('button', { name: 'Save changes' }).click();
    await expect(heading(page, 'Amina Draftee')).toBeVisible();
    await expect(mainText(page, 'Teacher')).toBeVisible();
  });

  test('names whom the platform refuses, when it is not the person on the page', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-minor-nominee');
    await enterAdmin(page, `${OWN}/edit/related-parties/next-of-kin/new`, {
      heading: 'Add next of kin',
    });
    await main(page)
      .getByLabel(/^Full name/)
      .fill('Otieno Sample');
    await main(page)
      .getByLabel(/^Relationship/)
      .fill('Spouse');
    await main(page).getByRole('button', { name: 'Add next of kin' }).click();
    await expect(
      mainText(page, /^Baraka Sample is under 18 now, so they need a guardian first\./),
    ).toBeVisible();
    await expect(main(page).getByLabel(/^Full name/)).toHaveValue('Otieno Sample');
  });

  test('records a next of kin and nominees one at a time, a child with a guardian', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${OWN}/related-parties`, { heading: 'Amina Draftee' });
    const fill = async (values: Record<string, string>) => {
      for (const [label, value] of Object.entries(values)) {
        await main(page)
          .getByLabel(new RegExp(`^${label}`))
          .fill(value);
      }
    };
    const press = (name: string) => main(page).getByRole('button', { name, exact: true }).click();
    await main(page).getByRole('link', { name: 'Add nominee' }).click();
    await expect(heading(page, 'Add nominee')).toBeVisible();
    await fill({
      'Full name': 'Baraka Sample',
      Relationship: 'Son',
      'Date of birth': '2015-09-09',
      "Guardian's name": 'Otieno Sample',
      "Guardian's contact": '0700 000 102',
    });
    await press('Continue');
    await expect(page.getByRole('heading', { name: 'Share and contact' })).toBeFocused();
    await fill({ 'Share \\(%\\)': '60', Contact: '0700 000 103' });
    await press('Add nominee');

    // Saved, and not finished: the shares are short of 100.00.
    await expect(rowsOf(page, 'Nominees')).toHaveCount(2);
    await expect(mainText(page, 'Shares come to 60.00%.')).toBeVisible();
    await page.getByRole('tab', { name: 'Overview' }).click();
    await expect(mainText(page, "The nominees' shares have to come to 100.00%.")).toBeVisible();

    await main(page).getByRole('link', { name: 'Add next of kin' }).click();
    await expect(heading(page, 'Add next of kin')).toBeVisible();
    await fill({ 'Full name': 'Otieno Sample', Relationship: 'Spouse' });
    await press('Add next of kin');
    await expect(rowsOf(page, 'Next of kin')).toHaveCount(2);

    await main(page).getByRole('link', { name: 'Add nominee' }).click();
    await fill({ 'Full name': 'Otieno Sample', Relationship: 'Spouse' });
    await fill({ 'Date of birth': '1985-05-02' });
    await press('Continue');
    await fill({ 'Share \\(%\\)': '40.01', Contact: '0700 000 102' });
    await press('Add nominee');
    await expect(
      mainText(page, 'The shares come to 100.01%. Together they can be at most 100.00%.'),
    ).toBeVisible();
    await fill({ 'Share \\(%\\)': '30' });
    await press('Add nominee');
    await expect(rowsOf(page, 'Nominees')).toHaveCount(3);

    // Afterwards each part is a small form of its own.
    await main(page).getByRole('link', { name: 'Edit share and contact of Otieno Sample' }).click();
    await expect(heading(page, "Edit nominee's share and contact")).toBeVisible();
    await fill({ 'Share \\(%\\)': '40' });
    await press('Save changes');
    await expect(mainText(page, 'Shares come to 100.00%.')).toBeVisible();
    await expect(rowsOf(page, 'Nominees').filter({ hasText: 'Baraka Sample' })).toContainText(
      'Otieno Sample, +254700000102',
    );
    // Nothing is left to give another nominee, said before anybody types a page of details.
    await expect(mainText(page, /shares already come to 100/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Add nominee' })).toHaveCount(0);
    await page.goto(`${OWN}/edit/related-parties/nominee/new`);
    await expect(mainText(page, 'Nobody can be added now')).toBeVisible();
    await page.goto(`${OWN}/related-parties`);
    await main(page).getByRole('link', { name: 'Edit Baraka Sample', exact: true }).click();
    await expect(heading(page, 'Edit nominee')).toBeVisible();
    await fill({ Relationship: 'Grandson' });
    await press('Save changes');
    await expect(rowsOf(page, 'Nominees').filter({ hasText: 'Grandson' })).toContainText('60.00%');

    await main(page).getByRole('button', { name: 'Remove Baraka Sample' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
    await expect(rowsOf(page, 'Nominees')).toHaveCount(2);
    await expect(heading(page, 'Amina Draftee')).toBeFocused();
    await expect(mainText(page, 'Shares come to 40.00%.')).toBeVisible();
  });

  test('leads to who is recorded when the person was changed on another page', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${OWN}/edit/related-parties/next-of-kin/new`, {
      heading: 'Add next of kin',
    });
    await main(page)
      .getByLabel(/^Full name/)
      .fill('Otieno Sample');
    await main(page)
      .getByLabel(/^Relationship/)
      .fill('Spouse');
    await main(page).getByRole('button', { name: 'Add next of kin' }).click();
    await main(page).getByRole('link', { name: 'Edit Otieno Sample' }).click();
    await expect(heading(page, 'Edit next of kin')).toBeVisible();
    const address = page.url();

    const save = async (tab: Page, relationship: string) => {
      await main(tab)
        .getByLabel(/^Relationship/)
        .fill(relationship);
      await main(tab).getByRole('button', { name: 'Save changes' }).click();
    };
    const other = await context.newPage();
    await other.goto(address);
    await save(other, 'Husband');
    await expect(rowsOf(other, 'Next of kin').filter({ hasText: 'Husband' })).toHaveCount(1);

    await save(page, 'Partner');
    await expect(mainText(page, /changed after you opened this page/)).toBeVisible();
    await main(page).getByRole('link', { name: 'See who is recorded' }).click();
    await expect(rowsOf(page, 'Next of kin').filter({ hasText: 'Husband' })).toHaveCount(1);
    // The change gave the person a new id: the old address still leads somewhere useful.
    await page.goto(address);
    await expect(rowsOf(page, 'Next of kin').filter({ hasText: 'Husband' })).toHaveCount(1);
  });

  test('refuses a phone number of another length at its field, and saves nothing', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${OWN}/edit/identity`, { heading: 'Edit identity and contacts' });
    const held = await field(page, /^National ID$/).inputValue();
    await field(page, /^National ID$/).fill('');
    await field(page, /^Phone/).fill('256 772 123 456');
    await main(page).getByRole('button', { name: 'Save changes' }).click();
    await expect(field(page, /^Phone/)).toHaveAccessibleDescription(
      'Enter a valid phone number. Check the country code and the number of digits.',
    );
    await expect(field(page, /^Phone/)).toBeFocused();
    await expect(field(page, /^Phone/)).toHaveValue('256 772 123 456');
    await page.goto(`${OWN}/edit/identity`);
    await expect(field(page, /^National ID$/)).toHaveValue(held);
  });

  test('narrows the drafts to the reader’s own, and by type, in the URL', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, LIST, { heading: 'Applications' });
    await expect(rowsOf(page, 'Applications')).toHaveCount(3);
    await selectMuiOption(page, 'Started by', /Me/);
    await expect(page).toHaveURL(/captured_by_me=true/);
    await expect(rowsOf(page, 'Applications')).toHaveCount(2);
    await expect(rowsOf(page, 'Applications').nth(1)).toContainText('Amina Draftee');
    await expect(rowsOf(page, 'Applications').nth(1)).toContainText('5 Jan 2026');

    await selectMuiOption(page, 'Type', /Joint/);
    await expect(mainText(page, 'No drafts match these filters.')).toBeVisible();
    await main(page).getByRole('link', { name: 'Clear filters' }).click();
    await expect(rowsOf(page, 'Applications')).toHaveCount(3);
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
    await expect(page.getByRole('combobox', { name: 'Started by' })).toHaveCount(0);
    await page.goto(START);
    await expect(mainText(page, "Your role doesn't let you start applications.")).toBeVisible();
  });

  // Two halves: one scan of all twelve pages comes too near the limit of a test on a busy machine.
  const PAGES = {
    'the draft': [
      [LIST, 'Applications'],
      [START, 'Start application'],
      [OWN, 'Amina Draftee'],
      [`${OWN}/edit/personal`, 'Edit personal details'],
      [`${OWN}/edit/name`, 'Edit name and membership'],
      [`${OWN}/addresses`, 'Amina Draftee'],
    ],
    'its sections': [
      [`${OWN}/edit/addresses`, 'Add addresses'],
      [`${OWN}/edit/addresses/postal`, 'Edit postal address'],
      [`${OWN}/edit/identity`, 'Edit identity and contacts'],
      [`${OWN}/related-parties`, 'Amina Draftee'],
      [`${OWN}/edit/related-parties/next-of-kin/new`, 'Add next of kin'],
      [`${OWN}/edit/related-parties/nominee/new`, 'Add nominee'],
    ],
  } as const;
  for (const a11yCase of A11Y_CASES) {
    for (const [part, pages] of Object.entries(PAGES)) {
      test(`has no serious accessibility violation: ${part} (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await applyA11yCase(page, a11yCase);
        await authenticate(context, testInfo, 'members');
        await enterAdmin(page, LIST, { heading: 'Applications' });
        for (const [path, title] of pages) {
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
  }

  test('submits a complete application, which then waits for its checks', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-ready');
    await enterAdmin(page, OWN, { heading: 'Amina Draftee' });
    await expect(mainText(page, 'Everything needed is recorded.')).toBeVisible();
    await main(page).getByRole('button', { name: 'Submit application' }).click();
    const dialog = page.getByRole('dialog', { name: 'Submit this application?' });
    await dialog.getByRole('button', { name: 'Submit application' }).click();
    await expect(dialog).toBeHidden();
    await expect(mainText(page, 'Submitted', { exact: true }).first()).toBeVisible();
    await expect(main(page).getByRole('link', { name: /^(Add|Edit) / })).toHaveCount(0);

    await main(page).getByRole('link', { name: 'Back to applications' }).click();
    await expect(page).toHaveURL(/\/members\/applications\/to-verify$/);
    await expect(rowsOf(page, 'Applications')).toHaveCount(2);
    await expect(rowsOf(page, 'Applications').nth(1)).toContainText('Amina Draftee');
  });

  test('says which number another member already has, and submits nothing', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-ready');
    await enterAdmin(page, `${OWN}/edit/identity`, { heading: 'Edit identity and contacts' });
    await field(page, /^National ID$/).fill('11234567');
    await main(page).getByRole('button', { name: 'Save changes' }).click();
    await expect(heading(page, 'Amina Draftee')).toBeVisible();
    await main(page).getByRole('button', { name: 'Submit application' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Submit application' }).click();
    await expect(dialog.getByRole('alert')).toContainText(
      'Another member already has this national ID. Nothing was submitted.',
    );
  });

  test('offers no Submit while something is missing or can’t be checked', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-kyc-unset');
    await enterAdmin(page, OWN, { heading: 'Amina Draftee' });
    await expect(mainText(page, /can't be submitted until your administrator/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Submit application' })).toHaveCount(0);
  });

  test('lists the applications of each stage, the longest waiting first', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-queue');
    await enterAdmin(page, LIST, { heading: 'Applications' });
    const rows = rowsOf(page, 'Applications');
    await expect(rows).toHaveCount(3);
    const open = async (tab: string) => {
      await main(page).getByRole('tab', { name: tab }).click();
      await expect(main(page).getByRole('tab', { name: tab })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    };
    await open('To verify');
    await expect(rows.nth(1)).toContainText('Zawadi Applicant');
    await expect(rows.nth(1)).toContainText('1 Sep 2026');
    await expect(rows.nth(2)).toContainText('Faraja Applicant');
    await selectMuiOption(page, 'Started by', /^Me$/);
    await expect(rows).toHaveCount(2);
    for (const [tab, name] of [
      ['To decide', 'Halima Applicant'],
      ['To admit', 'Ismail Applicant'],
      ['Rejected', 'Juma Applicant'],
    ] as const) {
      await open(tab);
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(1)).toContainText(name);
    }
    await open('Withdrawn');
    await expect(mainText(page, 'No application was withdrawn.')).toBeVisible();
    await page.goto(`${LIST}/nowhere`);
    await expect(heading(page, "We couldn't find that page")).toBeVisible();
  });

  test('checks the identity numbers of an application, and completes the checks', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-queue');
    const record = `/members/${MEMBER_IDS.submitted}`;
    await enterAdmin(page, record, { heading: 'Faraja Applicant' });
    await main(page).getByRole('link', { name: 'Check identity numbers' }).click();
    await expect(page).toHaveURL(/\/identity$/);
    const numbers = rowsOf(page, 'Identity and contacts');
    const dialog = page.getByRole('dialog');
    const check = async (label: string, number: string) => {
      await main(page)
        .getByRole('button', { name: `Check ${label}` })
        .click();
      await dialog.getByRole('textbox', { name: 'Number on the document' }).fill(number);
      await dialog.getByRole('button', { name: 'Record check' }).click();
    };
    await check('National ID', '30000041');
    await expect(
      dialog.getByText('This is not the number recorded on the application.'),
    ).toBeVisible();
    // What was typed stays, to be read again.
    await expect(dialog.getByRole('textbox')).toHaveValue('30000041');
    await dialog.getByRole('textbox').fill('30000040');
    await dialog.getByRole('button', { name: 'Record check' }).click();
    await expect(dialog).toBeHidden();
    await expect(numbers.filter({ hasText: 'National ID' })).toContainText('Verified');

    await main(page).getByRole('button', { name: 'Check Tax number' }).click();
    await dialog.getByRole('radio', { name: /doesn’t match/ }).click();
    await dialog.getByRole('button', { name: 'Record check' }).click();
    await expect(dialog).toBeHidden();
    await expect(numbers.filter({ hasText: 'Tax number' })).toContainText('Not verified');
    await expect(mainText(page, /send it back to be corrected/)).toBeVisible();
    await check('Tax number', 'A003000040C');
    await expect(dialog).toBeHidden();

    await main(page).getByRole('link', { name: 'Checks of Tax number' }).click();
    const checks = rowsOf(page, 'Checks');
    await expect(checks).toHaveCount(3);
    await expect(checks.nth(1)).toContainText('Verified');
    await expect(checks.nth(1)).toContainText('Tax certificate');
    await expect(checks.nth(1)).toContainText('You');

    await main(page).getByRole('button', { name: 'Complete checks' }).click();
    await dialog.getByRole('button', { name: 'Complete checks' }).click();
    await expect(dialog).toBeHidden();
    await main(page).getByRole('link', { name: 'Back to applications' }).click();
    await expect(page).toHaveURL(/\/to-decide$/);
    await expect(rowsOf(page, 'Applications').filter({ hasText: 'Faraja' })).toHaveCount(1);
  });

  test('leaves the checks of an application to somebody else than who submitted it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-queue');
    await enterAdmin(page, `/members/${MEMBER_IDS.ownSubmitted}/identity`, {
      heading: 'Zawadi Applicant',
    });
    await expect(rowsOf(page, 'Identity and contacts')).toHaveCount(4);
    await expect(page.getByRole('button', { name: /^Check / })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Check identity numbers' })).toHaveCount(0);
  });

  test('approves an application, then admits the applicant', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-queue');
    await enterAdmin(page, `${LIST}/to-decide`, { heading: 'Applications' });
    await rowsOf(page, 'Applications').getByRole('link', { name: 'Halima Applicant' }).click();
    await expect(heading(page, 'Halima Applicant')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Reject' })).toBeVisible();
    const dialog = page.getByRole('dialog');
    await main(page).getByRole('button', { name: 'Approve' }).click();
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(dialog).toBeHidden();

    await main(page).getByRole('button', { name: 'Admit as a member' }).click();
    await dialog.getByRole('button', { name: 'Admit as a member' }).click();
    await expect(dialog).toBeHidden();
    await expect(mainText(page, /GF-000030/).first()).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Back to the register' })).toBeVisible();
    await main(page).getByRole('tab', { name: 'History' }).click();
    await expect(rowsOf(page, 'History').nth(1)).toContainText('Admitted');
  });

  test('says what an admission posts, and shows it on the record', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-queue-journals');
    await enterAdmin(page, `/members/${MEMBER_IDS.approved}`, { heading: 'Ismail Applicant' });
    await expect(mainText(page, /500\.00, posted to the accounts at admission/)).toBeVisible();
    await main(page).getByRole('button', { name: 'Admit as a member' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(/The entrance fee of KES.500\.00 is posted/)).toBeVisible();
    await expect(dialog.getByText(/has the same payment reference/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Admit as a member' }).click();
    await expect(dialog).toBeHidden();
    await expect(main(page).getByRole('link', { name: 'JE-000030' })).toHaveAttribute(
      'href',
      /^\/accounting\/journals\/[0-9a-f-]{36}$/,
    );
  });

  test('admits nobody while the entrance fee can’t be posted', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-queue-no-fee-rule');
    await enterAdmin(page, `/members/${MEMBER_IDS.approved}`, { heading: 'Ismail Applicant' });
    await main(page).getByRole('button', { name: 'Admit as a member' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Admit as a member' }).click();
    await expect(
      dialog.getByText(/^Nobody was admitted: the entrance fee can't be posted/),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(main(page).getByRole('button', { name: 'Admit as a member' })).toBeVisible();
  });

  test('sends an application back with what has to be corrected', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-queue');
    await enterAdmin(page, `/members/${MEMBER_IDS.underReview}`, { heading: 'Halima Applicant' });
    await main(page).getByRole('button', { name: 'More actions for Halima Applicant' }).click();
    await page.getByRole('menuitem', { name: 'Send back to be corrected' }).click();
    const dialog = page.getByRole('dialog');
    await dialog
      .getByRole('textbox', { name: 'What has to be corrected' })
      .fill('The photo is dark.');
    await dialog.getByRole('button', { name: 'Send back to be corrected' }).click();
    await expect(dialog).toBeHidden();
    await expect(mainText(page, 'Sent back because')).toBeVisible();
    await expect(mainText(page, 'The photo is dark.')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
  });

  test('rejects an application for good', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-queue');
    await enterAdmin(page, `/members/${MEMBER_IDS.underReview}`, { heading: 'Halima Applicant' });
    await main(page).getByRole('button', { name: 'Reject' }).click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('textbox', { name: 'Reason' }).fill('Outside the area.');
    await dialog.getByRole('button', { name: 'Reject' }).click();
    await expect(dialog).toBeHidden();
    await expect(mainText(page, 'Rejected because')).toBeVisible();
    await main(page).getByRole('link', { name: 'Back to applications' }).click();
    await expect(page).toHaveURL(/\/rejected$/);
  });

  test('withdraws an application with a reason, and keeps its history', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-returned');
    await enterAdmin(page, OWN, { heading: 'Amina Draftee' });
    await expect(mainText(page, 'Sent back because')).toBeVisible();

    await main(page).getByRole('button', { name: 'More actions for Amina Draftee' }).click();
    await page.getByRole('menuitem', { name: 'Withdraw application' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Withdraw this application?' });
    await dialog.getByRole('textbox', { name: /Reason/ }).fill('The applicant moved away.');
    await dialog.getByRole('button', { name: 'Withdraw application' }).click();
    await expect(dialog).toBeHidden();
    await expect(mainText(page, 'Withdrawn because')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Back to applications' })).toBeVisible();
    await expect(main(page).getByRole('button', { name: /Withdraw/ })).toHaveCount(0);

    await main(page).getByRole('tab', { name: 'History' }).click();
    const rows = rowsOf(page, 'History');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(1)).toContainText('Withdrawn');
    await expect(rows.nth(1)).toContainText('The applicant moved away.');
    await expect(rows.nth(1)).toContainText('You');
    await expect(rows.nth(2)).toContainText('Sent back to be corrected');
    await expect(rows.nth(2)).toContainText('Second Checker');
    await expect(rows.nth(2)).toContainText('The photo is too dark');
    await expect(rows.nth(3)).toContainText('Submitted for checking');
  });

  test('has no history to show for a draft nobody submitted', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${OWN}/history`, { heading: 'Amina Draftee' });
    await expect(mainText(page, 'Nothing has happened yet')).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`the history and a stage have no serious accessibility violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members-returned');
      await enterAdmin(page, `${OWN}/history`, { heading: 'Amina Draftee' });
      await expect(rowsOf(page, 'History')).toHaveCount(3);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(`${LIST}/to-verify`);
      await expect(
        mainText(page, 'No application is waiting for its identity checks.'),
      ).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });

    test(`checking an identity number has no serious accessibility violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members-queue');
      await enterAdmin(page, `/members/${MEMBER_IDS.submitted}/identity`, {
        heading: 'Faraja Applicant',
      });
      await main(page).getByRole('button', { name: 'Check National ID' }).click();
      await expect(page.getByRole('dialog').getByRole('textbox')).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
      await main(page).getByRole('link', { name: 'Checks of National ID' }).click();
      await expect(mainText(page, 'Not checked yet')).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
