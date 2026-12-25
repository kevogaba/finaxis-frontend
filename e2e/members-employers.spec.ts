import { expect, test, type Page } from '@playwright/test';
import { EMPLOYER_IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  headerMenuItem,
  mainText,
  rowsOf,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const PATH = '/members/employers';
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const section = (page: Page, name: string) => main(page).getByRole('region', { name });
const open = (page: Page, id: string, heading: string) =>
  enterAdmin(page, `${PATH}/${id}`, { heading });

test.describe('employers', () => {
  test('finds one by name, and lists what waits, in the URL', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, '/members', { heading: 'Register' });
    await page.getByRole('link', { name: 'Employers' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Employers' })).toBeVisible();
    await expect(mainText(page, '6 employers')).toBeVisible();
    await expect(rowsOf(page, 'Employers').nth(1)).toContainText('Sample Dairy');

    await selectMuiOption(page, 'Approval', /Waiting for approval/);
    await expect(page).toHaveURL(/pending=true/);
    await expect(rowsOf(page, 'Employers')).toHaveCount(4);
    await expect(rowsOf(page, 'Employers').nth(2)).toContainText('Deactivation');

    await page.getByRole('searchbox', { name: 'Search' }).fill('schools');
    await page.getByRole('searchbox', { name: 'Search' }).press('Enter');
    await expect(page).toHaveURL(/q=schools/);
    await expect(rowsOf(page, 'Employers')).toHaveCount(2);
    await main(page).getByRole('link', { name: 'Sample County Schools' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Sample County Schools' }),
    ).toBeVisible();
  });

  test('registers one, which only somebody else can approve', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, PATH, { heading: 'Employers' });
    await main(page).getByRole('link', { name: 'Register employer' }).click();
    await page.getByRole('textbox', { name: 'Code', exact: true }).fill('tea-01');
    await page.getByRole('textbox', { name: 'Name' }).fill('Sample Water Works');
    await button(page, 'Register employer').click();
    await expect(
      page.getByRole('textbox', { name: 'Code', exact: true }),
    ).toHaveAccessibleDescription('Another employer has this code.');

    await page.getByRole('textbox', { name: 'Code', exact: true }).fill('water 1');
    await button(page, 'Register employer').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sample Water Works' })).toBeVisible();
    await expect(mainText(page, 'WATER1').first()).toBeVisible();
    await expect(section(page, 'Waiting for approval')).toContainText('This employer is new.');
    await expect(
      mainText(page, 'You proposed this, so someone else must approve or reject it.'),
    ).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);

    await button(page, 'Withdraw').click();
    await page
      .getByRole('alertdialog', { name: 'Withdraw this registration?' })
      .getByRole('button', { name: 'Withdraw' })
      .click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Registration withdrawn' }),
    ).toBeVisible();
    await expect(section(page, 'Details')).toContainText('Withdrawn');
    await expect(button(page, 'Withdraw')).toHaveCount(0);
  });

  test('proposes a change, and keeps the approved details meanwhile', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await open(page, EMPLOYER_IDS.tea, 'Sample Tea Factory');
    await main(page).getByRole('link', { name: 'Edit' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Edit employer' })).toBeVisible();
    await button(page, 'Send for approval').click();
    await expect(mainText(page, /Nothing has changed\./)).toBeVisible();

    await page.getByRole('textbox', { name: 'Check-off code' }).fill('');
    await button(page, 'Send for approval').click();
    const waiting = section(page, 'Waiting for approval');
    await expect(waiting).toContainText('New name');
    await expect(waiting).toContainText('No change');
    await expect(waiting).toContainText('Removed');
    await expect(section(page, 'Details')).toContainText('TF/100');

    // Its form is closed while that waits, by its address too.
    await page.goto(`${PATH}/${EMPLOYER_IDS.tea}/edit`);
    await expect(mainText(page, "This employer can't be edited now")).toBeVisible();
  });

  test('approves what another person proposed, and rejects with a reason', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await open(page, EMPLOYER_IDS.schools, 'Sample County Schools');
    await expect(section(page, 'Waiting for approval')).toContainText('CS-7');
    await button(page, 'Approve').click();
    await page
      .getByRole('dialog', { name: 'Approve this change?' })
      .getByRole('button', { name: 'Approve' })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Sample County Schools Board' }),
    ).toBeVisible();
    await expect(section(page, 'Waiting for approval')).toHaveCount(0);

    await page.goto(`${PATH}/${EMPLOYER_IDS.dairy}`);
    await button(page, 'Reject').click();
    const dialog = page.getByRole('alertdialog', { name: 'Reject this registration?' });
    await dialog.getByRole('textbox', { name: /Reason for rejecting/ }).fill('Not\nknown here.');
    await dialog.getByRole('button', { name: 'Reject' }).click();
    await expect(section(page, 'Details')).toContainText('Not known here.');
    await expect(main(page).getByRole('link', { name: 'Edit' })).toHaveCount(0);
  });

  test('proposes to deactivate and to reactivate', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await open(page, EMPLOYER_IDS.tea, 'Sample Tea Factory');
    await headerMenuItem(page, 'Sample Tea Factory', 'Deactivate');
    await page
      .getByRole('alertdialog', { name: 'Deactivate this employer?' })
      .getByRole('button', { name: 'Deactivate' })
      .click();
    await expect(section(page, 'Waiting for approval')).toContainText('stays active until');

    await page.goto(`${PATH}/${EMPLOYER_IDS.inactive}`);
    await button(page, 'Reactivate').click();
    await page
      .getByRole('dialog', { name: 'Reactivate this employer?' })
      .getByRole('button', { name: 'Reactivate' })
      .click();
    await expect(section(page, 'Waiting for approval')).toContainText('stays inactive until');
  });

  test('opens for somebody who may only read employers, and nothing else does', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'employers-reader');
    await enterAdmin(page, '/members', { heading: 'Employers' });
    await expect(page).toHaveURL((url) => url.pathname === PATH);
    await expect(rowsOf(page, 'Employers')).toHaveCount(7);
    await expect(page.getByRole('link', { name: 'Register', exact: true })).toHaveCount(0);
    await expect(main(page).getByRole('link', { name: 'Register employer' })).toHaveCount(0);

    await page.goto(`${PATH}/${EMPLOYER_IDS.dairy}`);
    await expect(section(page, 'Waiting for approval')).toBeVisible();
    await expect(button(page, 'Approve')).toHaveCount(0);

    for (const path of ['/members/find', '/members/applications']) {
      await page.goto(path);
      await expect(mainText(page, "You don't have permission")).toBeVisible();
    }
    await page.goto(`/members/${MEMBER_IDS.recorded}`);
    await expect(mainText(page, "You don't have access to this member.")).toBeVisible();
  });

  test('reads them all with the view at one branch, and changes none', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'employers-branch-reader');
    await enterAdmin(page, PATH, { heading: 'Employers' });
    await expect(mainText(page, '6 employers')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Register employer' })).toHaveCount(0);
    await page.goto(`${PATH}/new`);
    await expect(mainText(page, "Your role doesn't let you register employers.")).toBeVisible();
  });

  test.describe('accessibility', () => {
    const PAGES = [
      ['the list', PATH, 'Employers'],
      ['a waiting change', `${PATH}/${EMPLOYER_IDS.schools}`, 'Sample County Schools'],
      ['the edit form', `${PATH}/${EMPLOYER_IDS.tea}/edit`, 'Edit employer'],
    ] as const;
    for (const a11yCase of A11Y_CASES) {
      for (const [name, path, heading] of PAGES) {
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
});
