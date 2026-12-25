import { expect, test, type Page } from '@playwright/test';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import {
  authenticate,
  clickInMuiPopover,
  clickMuiOption,
  expectHydrated,
  selectMuiOption,
} from './support/auth';

const main = (page: Page) => page.getByRole('main');
const card = (page: Page, name: string) =>
  main(page).getByRole('link', { name: new RegExp(`^${name} `) });
const arrow = (page: Page, name: string) =>
  main(page).getByRole('button', { name: `Quick links for ${name}` });
const links = (page: Page, name: string) =>
  main(page).getByRole('group', { name: `Quick links for ${name}` });

test.describe('Home', () => {
  test('greets the person and lists the modules they can open, with the work waiting', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'home');
    await enterAdmin(page, '/home', { heading: 'Welcome, Backend' });

    await expect(
      mainText(page, "You're working in Head Office at Greenfield SACCO."),
    ).toBeVisible();
    await expect(mainText(page, /Business day: .*7 September 2026, open/)).toBeVisible();
    await expect(
      main(page).getByRole('list', { name: 'Where would you like to work?' }).getByRole('listitem'),
    ).toHaveText([/^Members/, /^Accounting/, /^Administration/]);
    await expect(card(page, 'Members')).toContainText(/\d+ drafts? you started/);
    await expect(card(page, 'Accounting')).toContainText(/\d+ approvals? waiting/);
    await expect(card(page, 'Administration')).toContainText('Institution controls');

    // Home has no rail, and its header offers search because this person administers.
    await expect(page.getByRole('button', { name: 'Open navigation' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Collapse navigation' })).toHaveCount(0);
  });

  test('opens one card at a time, and a quick link from it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'home');
    await enterAdmin(page, '/home', { heading: 'Welcome, Backend' });

    await expectHydrated(arrow(page, 'Members'));
    await arrow(page, 'Members').press('Enter');
    await expect(links(page, 'Members')).toBeVisible();
    await arrow(page, 'Accounting').click();
    await expect(links(page, 'Members')).toHaveCount(0);
    await expect(links(page, 'Accounting').getByRole('link').first()).toHaveText(
      'Review approvals',
    );

    await links(page, 'Accounting').getByRole('link', { name: 'Review approvals' }).click();
    await expect(page).toHaveURL(/\/accounting\/approvals$/);
    // Every module's menu leads back.
    await page
      .getByRole('navigation', { name: 'Accounting' })
      .getByRole('link', { name: 'Home', exact: true })
      .click();
    await expect(page).toHaveURL(/\/home$/);

    await card(page, 'Members').click();
    await expect(page).toHaveURL(/\/members$/);
    await page.getByRole('link', { name: /^Finaxis home/ }).click();
    await expect(page).toHaveURL(/\/home$/);
  });

  test('opens the platform from its own card, and the switcher offers it too', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'home');
    await enterAdmin(page, '/home', { heading: 'Welcome, Backend' });

    const outside = main(page).getByRole('region', { name: 'Outside this SACCO' });
    const platformCard = outside.getByRole('button', { name: /^Platform administration/ });
    await expect(platformCard).toBeVisible();

    await page.getByRole('button', { name: 'Switch application', exact: true }).click();
    await expect(
      page.getByRole('dialog').getByRole('button', { name: /^Platform administration/ }),
    ).toBeVisible();
    await page.keyboard.press('Escape');

    await expectHydrated(platformCard);
    await platformCard.click();
    await expect(page).toHaveURL(/\/platform-admin$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Platform overview' })).toBeVisible();
  });

  test('sends someone with one module straight into it, with Home a click away', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-approver');
    await page.goto('/start');
    await selectMuiOption(page, 'Organisation', /Greenfield/);
    await expect(page).toHaveURL(/\/accounting$/);

    await page
      .getByRole('navigation', { name: 'Accounting' })
      .getByRole('link', { name: 'Home', exact: true })
      .click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(card(page, 'Accounting')).toBeVisible();
    await expect(main(page).getByRole('listitem')).toHaveCount(1);

    await page.getByRole('button', { name: 'Switch application', exact: true }).click();
    await clickInMuiPopover(page.getByRole('dialog').getByRole('button', { name: /^Accounting/ }));
    await expect(page).toHaveURL(/\/accounting$/);
  });

  test('tells someone without permissions what to ask for', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'accounting-as-no-accounting');
    await page.goto('/start');
    await selectMuiOption(page, 'Organisation', /Greenfield/);
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Welcome, Nia' })).toBeVisible();

    const note = main(page).getByRole('region', { name: /You just need permissions/ });
    await expect(note).toContainText('Nobody has given you permissions at Greenfield SACCO yet');
    await expect(note).toContainText(
      'Tell them you sign in as no-accounting.e2e@greenfield.example.',
    );
    await expect(main(page).getByRole('listitem')).toHaveCount(0);
    await expectNoSeriousOrCriticalViolations(page);
  });

  test('lands on Home after switching organisation', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'home');
    await enterAdmin(page, '/admin/branches', { heading: 'Branches' });

    const contextButton = page.getByRole('button', { name: /switch organisation or branch/i });
    await expectHydrated(contextButton);
    await contextButton.click();
    const dialog = page.getByRole('dialog', { name: /switch working context/i });
    await dialog.getByRole('combobox', { name: 'Organisation' }).click();
    await clickMuiOption(page.getByRole('option', { name: /Platform/ }));
    await dialog.getByRole('combobox', { name: 'Branch' }).click();
    await clickMuiOption(page.getByRole('option', { name: /Platform Operations/ }));
    await expect(page).toHaveURL(/\/platform-admin$/);

    await expectHydrated(contextButton);
    await contextButton.click();
    await dialog.getByRole('combobox', { name: 'Organisation' }).click();
    await clickMuiOption(page.getByRole('option', { name: /Greenfield/ }));
    await dialog.getByRole('combobox', { name: 'Branch' }).click();
    await clickMuiOption(page.getByRole('option', { name: /All branches/ }));
    await expect(page).toHaveURL(/\/home$/);
    await expect(
      mainText(page, "You're working across all branches of Greenfield SACCO."),
    ).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious accessibility violations with a card open (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'home');
      await enterAdmin(page, '/home', { heading: 'Welcome, Backend' });
      await expect(card(page, 'Accounting')).toContainText(/waiting/);
      await expectHydrated(arrow(page, 'Accounting'));
      await arrow(page, 'Accounting').click();
      await expect(links(page, 'Accounting')).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
