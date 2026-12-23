import { expect, test, type Page } from '@playwright/test';
import {
  enterAdmin,
  expectNoSeriousOrCriticalViolations,
  mainText,
  notFoundHeading,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const PATH = '/platform-admin/regulatory-packs';
const NWDT = '18000000-0000-4000-8000-000000000004';
const NWDT_PATH = `${PATH}/${NWDT}`;
const NWDT_APPROVED = `${NWDT_PATH}/versions/18100000-0000-4000-8000-000000000402`;
const NWDT_FIRST = `${NWDT_PATH}/versions/18100000-0000-4000-8000-000000000401`;

const enter = (page: Page, path = PATH, heading = 'Regulatory packs') =>
  enterAdmin(page, path, { heading, organisation: /Platform/, branch: null });

/** The list's table, scoped to `main` (AGENTS.md: a shown-text check names its container). */
const packTable = (page: Page) =>
  page
    .getByRole('main')
    .getByRole('region', { name: 'Regulatory packs table' })
    .getByRole('table', { name: 'Regulatory packs' });

const versionTable = (page: Page) =>
  page
    .getByRole('main')
    .getByRole('region', { name: 'Pack versions table' })
    .getByRole('table', { name: 'Pack versions' });

const changesTable = (page: Page) =>
  page
    .getByRole('main')
    .getByRole('region', { name: 'Changes table' })
    .getByRole('table', { name: 'Changes from the previous version' });

const parametersTable = (page: Page) =>
  page
    .getByRole('main')
    .getByRole('region', { name: 'Parameters table' })
    .getByRole('table', { name: 'Parameters' });

test.describe('platform regulatory packs (#513, ADR 0060 W1, W2)', () => {
  test('lists the packs by code with their market and status, from the navigation', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-packs');
    await enter(page);

    await expect(
      page.getByRole('navigation', { name: 'Platform Administration' }).getByRole('link', {
        name: 'Regulatory packs',
      }),
    ).toBeVisible();
    await expect(mainText(page, '4 packs')).toBeVisible();
    const table = packTable(page);
    await expect(table.getByRole('row')).toHaveCount(5);
    const rows = table.getByRole('row');
    await expect(rows.nth(1)).toContainText('KE-SASRA-DT');
    await expect(rows.nth(1)).toContainText('KE · Kenya');
    await expect(rows.nth(2)).toContainText('KE-SASRA-NWDT');
    await expect(rows.nth(2)).toContainText('Kenya specified non-deposit-taking Sacco societies');
    await expect(rows.nth(4)).toContainText('TZ-TCDC-TIER3B');
    await expectNoSeriousOrCriticalViolations(page);
  });

  test('filters by market and keeps the filter in the URL', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-packs');
    await enter(page);

    await selectMuiOption(page, 'Market', /Tanzania/);
    await expect(page).toHaveURL(/market_code=TZ/);
    await expect(mainText(page, '2 packs')).toBeVisible();
    const table = packTable(page);
    await expect(table).toContainText('TZ-TCDC-TIER3A');
    await expect(table).not.toContainText('KE-SASRA-NWDT');
  });

  test('opens a pack, lists its versions newest first, and filters them by status', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-packs');
    await enter(page);

    await packTable(page).getByRole('link', { name: 'KE-SASRA-NWDT', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${NWDT_PATH}$`));
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Kenya specified non-deposit-taking Sacco societies (LN 82 of 2020)',
      }),
    ).toBeVisible();
    await expect(mainText(page, '3 versions')).toBeVisible();
    const table = versionTable(page);
    await expect(table.getByRole('row')).toHaveCount(4);
    const rows = table.getByRole('row');
    await expect(rows.nth(1)).toContainText('Awaiting approval');
    await expect(rows.nth(2)).toContainText('Approved');
    await expect(rows.nth(2)).toContainText('Open');
    await expect(rows.nth(3)).toContainText('Superseded');

    await selectMuiOption(page, 'Status', /^Superseded$/);
    await expect(page).toHaveURL(/status=SUPERSEDED/);
    await expect(mainText(page, '1 version')).toBeVisible();
    await expect(versionTable(page).getByRole('row')).toHaveCount(2);
    await expectNoSeriousOrCriticalViolations(page);
  });

  test('shows a version with its changes from the one before it and its parameters', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-packs');
    await enter(page, NWDT_APPROVED, 'Version 2');

    await expect(
      page.getByRole('main').getByText('Kenya specified non-deposit-taking'),
    ).toBeVisible();
    const changes = changesTable(page);
    await expect(changes.getByRole('row')).toHaveCount(3);
    const changed = changes.getByRole('row').nth(1);
    await expect(changed).toContainText('Min core capital amount');
    await expect(changed).toContainText('Changed');
    await expect(changed).toContainText('KES 5,000,000.00');
    await expect(changed).toContainText('KES 6,000,000.00');
    const added = changes.getByRole('row').nth(2);
    await expect(added).toContainText('Weekend days');
    await expect(added).toContainText('Added');

    const parameters = parametersTable(page);
    await expect(parameters.getByRole('row')).toHaveCount(5);
    await expect(parameters.getByRole('row').nth(3)).toContainText('KES 6,000,000.00');
    await expect(parameters.getByRole('row').nth(4)).toContainText('Weekend days');
    await expectNoSeriousOrCriticalViolations(page);
  });

  test('says every parameter is new for the first version of a pack', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-packs');
    await enter(page, NWDT_FIRST, 'Version 1');

    await expect(
      mainText(page, 'No approved version came before this one, so every parameter is new.'),
    ).toBeVisible();
    const changes = changesTable(page);
    await expect(changes.getByRole('row')).toHaveCount(4);
    for (const row of [1, 2, 3]) {
      await expect(changes.getByRole('row').nth(row)).toContainText('Added');
    }
  });

  test('shows a pending version with its proposal and no approval', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-packs');
    await enter(page, `${NWDT_PATH}/versions/18100000-0000-4000-8000-000000000403`, 'Version 3');

    const changes = changesTable(page);
    await expect(changes.getByRole('row')).toHaveCount(2);
    await expect(changes.getByRole('row').nth(1)).toContainText('Min liquidity ratio pct');
    await expect(changes.getByRole('row').nth(1)).toContainText('12%');
    await expect(mainText(page, 'Awaiting approval', { exact: true })).toBeVisible();
  });

  test('shows the forbidden state, with no read, to a caller without the view', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-packs-denied');
    await enter(page);

    await expect(mainText(page, "You don't have permission")).toBeVisible();
    await expect(packTable(page)).toHaveCount(0);
  });

  test('answers not found for a malformed pack id before any read', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-packs');
    await enter(page);
    await page.goto(`${PATH}/not-a-uuid`);

    await expect(notFoundHeading(page)).toBeVisible();
  });
});
