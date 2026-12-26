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

const LIST = '/members/applications';
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const press = (page: Page, name: string) => main(page).getByRole('button', { name }).click();
const rows = (page: Page) =>
  main(page).getByRole('table', { name: 'Signatories' }).getByRole('row');

async function startGroup(page: Page) {
  await page.goto(`${LIST}/new`);
  await selectMuiOption(page, 'Member type', /Group/);
  await main(page).getByRole('textbox', { name: /^Name/ }).fill('Umoja Group');
  await main(page)
    .getByRole('combobox', { name: /Home branch/ })
    .fill('Head');
  await page.getByRole('option', { name: 'Head Office' }).click();
  await press(page, 'Start application');
  await expect(heading(page, 'Umoja Group')).toBeVisible();
}

async function find(page: Page, sought: string, name: RegExp) {
  await main(page)
    .getByRole('textbox', { name: /Find the person/ })
    .fill(sought);
  await press(page, 'Search');
  await main(page).getByRole('radio', { name }).check();
}

test.describe('signatories', () => {
  test('a group records who signs for it and how many have to', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, LIST, { heading: 'Applications' });
    await startGroup(page);

    await main(page).getByRole('link', { name: 'Add signatories' }).first().click();
    await expect(heading(page, 'Add signatory')).toBeVisible();
    await find(page, 'GF-000001', /Achieng Sample/);
    await main(page).getByRole('textbox', { name: /Role/ }).fill('Chairperson');
    await selectMuiOption(page, 'Who has to sign', /Any two signatories/);
    await press(page, 'Add signatory');

    await expect(page.getByRole('tab', { name: 'Signatories', selected: true })).toBeVisible();
    await expect(rows(page).filter({ hasText: 'Achieng Sample' })).toContainText('Yes');
    await expect(main(page).getByRole('note')).toContainText(
      'At least 2 signatories are needed, and 1 can sign now.',
    );

    // The rule is known, so a second one is a person and a role.
    await main(page).getByRole('link', { name: 'Add signatory' }).click();
    await expect(heading(page, 'Add signatory')).toBeVisible();
    await expect(main(page).getByRole('combobox')).toHaveCount(0);
    await find(page, 'draftee', /Amina Draftee/);
    await main(page).getByRole('textbox', { name: /Role/ }).fill('Tresurer');
    await press(page, 'Add signatory');
    const second = rows(page).filter({ hasText: 'Amina Draftee' });
    // Still an applicant, so they can't sign yet.
    await expect(second).toContainText('Not now');

    await main(page).getByRole('link', { name: 'Edit Amina Draftee' }).click();
    await expect(heading(page, "Edit signatory's role")).toBeVisible();
    await main(page).getByRole('textbox', { name: /Role/ }).fill('Treasurer');
    await press(page, 'Save changes');
    await expect(second).toContainText('Treasurer');

    await main(page).getByRole('link', { name: 'Edit signing rule' }).click();
    await selectMuiOption(page, 'Who has to sign', /Any one signatory/);
    await press(page, 'Save changes');
    await expect(mainText(page, 'Any one signatory')).toBeVisible();
    await expect(main(page).getByRole('note')).toHaveCount(0);

    await press(page, 'Remove Amina Draftee');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
    await expect(second).toHaveCount(0);

    // The person's own record says whom they sign for.
    await main(page).getByRole('link', { name: 'Achieng Sample', exact: true }).click();
    await expect(heading(page, 'Achieng Sample')).toBeVisible();
    await openSection(page, 'Profile', 'Signs for');
    await expect(
      main(page).getByRole('table', { name: 'Signs for' }).getByRole('row'),
    ).toContainText([
      'Member number',
      'Nuru Example',
      'Umoja Example Traders Ltd',
      /Umoja Group.*Chairperson.*Any one signatory/,
    ]);
  });

  test('refuses somebody who already signs', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, LIST, { heading: 'Applications' });
    await startGroup(page);
    const record = new URL(page.url()).pathname;
    for (const attempt of [1, 2]) {
      await page.goto(`${record}/edit/signatories/new`);
      await find(page, 'achieng', /Achieng Sample/);
      await main(page).getByRole('textbox', { name: /Role/ }).fill('Chairperson');
      if (attempt === 1) await selectMuiOption(page, 'Who has to sign', /All signatories/);
      await press(page, 'Add signatory');
      if (attempt === 1) await expect(rows(page)).toHaveCount(2);
    }
    await expect(main(page).getByText(/^This person is already a signatory/)).toBeVisible();
  });

  test('finds somebody on a later page of the results', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, LIST, { heading: 'Applications' });
    await startGroup(page);
    const address = `${new URL(page.url()).pathname}/edit/signatories/new`;
    await page.goto(address);
    await main(page)
      .getByRole('textbox', { name: /Find the person/ })
      .fill('sample');
    await press(page, 'Search');
    const people = main(page).getByRole('radio');
    await expect(people.first()).toBeVisible();
    const first = await main(page).getByRole('radiogroup').innerText();
    await main(page)
      .getByRole('button', { name: /next page/i })
      .click();
    await expect(
      main(page).getByRole('navigation', { name: 'Pages of people found' }),
    ).toContainText('21–24 of 24');
    expect(await main(page).getByRole('radiogroup').innerText()).not.toBe(first);
    await people.last().check();
    await main(page).getByRole('textbox', { name: /Role/ }).fill('Secretary');
    await selectMuiOption(page, 'Who has to sign', /All signatories/);
    // Nothing that was typed is in the address.
    await expect(page).toHaveURL((url) => url.pathname === address && url.search === '');
    await press(page, 'Add signatory');
    await expect(rows(page).filter({ hasText: 'Secretary' })).toHaveCount(1);
  });

  test('names nobody of a branch the reader can’t view', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-branch-scoped');
    await enterAdmin(page, '/members', { heading: 'Register' });
    await page.goto(`/members/${MEMBER_IDS.exiting}/signatories`);
    await expect(rows(page).filter({ hasText: 'A member of another branch' })).toContainText(
      'Holder',
    );
    await expect(main(page).getByRole('link', { name: 'Achieng Sample' })).toBeVisible();
    // Nothing to change on a member who is not this reader's draft.
    await expect(main(page).getByRole('link', { name: 'Edit signing rule' })).toHaveCount(0);

    await page.goto(`/members/${MEMBER_IDS.recorded}/signs-for`);
    await expect(main(page).getByRole('link', { name: 'Nuru Example' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Umoja Example Traders Ltd' })).toHaveCount(0);
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious or critical violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members');
      await enterAdmin(page, LIST, { heading: 'Applications' });
      const check = async () => {
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      };
      await startGroup(page);
      const record = new URL(page.url()).pathname;
      await page.goto(`${record}/edit/signatories/new`);
      await find(page, 'sample', /Achieng Sample/);
      await check();
      await main(page).getByRole('textbox', { name: /Role/ }).fill('Chairperson');
      await selectMuiOption(page, 'Who has to sign', /Any two signatories/);
      await press(page, 'Add signatory');
      await expect(rows(page)).toHaveCount(2);
      await check();
      await page.goto(`${record}/edit/signatories/rule`);
      await expect(heading(page, 'Edit signing rule')).toBeVisible();
      await check();
      await page.goto(`/members/${MEMBER_IDS.recorded}/signs-for`);
      await expect(main(page).getByRole('table', { name: 'Signs for' })).toBeVisible();
      await check();
    });
  }
});
