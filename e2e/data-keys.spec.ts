import { expect, test, type Page } from '@playwright/test';
import {
  enterAdmin,
  expectNoSeriousOrCriticalViolations,
  mainText,
  openRecord,
} from './support/admin';
import { authenticate } from './support/auth';

async function openDirectory(page: Page) {
  // The platform operator has one branch, which selection picks by itself.
  await enterAdmin(page, '/platform-admin/tenants', {
    heading: 'SACCO institutions',
    organisation: /Platform/,
    branch: null,
  });
}

/** An institution's Data keys tab, from its directory row. */
async function openKeysTab(page: Page, institution: string) {
  await openDirectory(page);
  await openRecord(page, 'Institutions', institution);
  await page.getByRole('tab', { name: 'Data keys' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Data keys' })).toBeVisible();
}

test.describe('institution data keys (platform #505, ADR 0060 W6)', () => {
  test('shows the key versions in UTC, with the rotate control enabled', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'data-keys');
    await openKeysTab(page, 'Pwani Fishermen SACCO');

    const keys = page.getByRole('region', { name: 'Data key versions table' });
    await expect(keys).toBeVisible();
    const table = keys.getByRole('table', { name: 'Data key versions' });
    await expect(table.getByRole('row')).toHaveCount(2); // header + 1
    await expect(table).toContainText('Version 1');
    await expect(table).toContainText('config:local1');
    await expect(table).toContainText('1,204');
    await expect(table).toContainText('UTC');
    await expect(table.getByRole('row', { name: /Version 1\b/ })).toContainText('Active');
    await expect(page.getByRole('main').getByRole('button', { name: 'Rotate key' })).toBeEnabled();
    await expectNoSeriousOrCriticalViolations(page);
  });

  test('rotates the key, names both versions on the tab, and keeps the old one decrypting', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'data-keys');
    await openKeysTab(page, 'Pwani Fishermen SACCO');

    await page.getByRole('main').getByRole('button', { name: 'Rotate key' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Rotate the key for Pwani Fishermen SACCO?')).toBeVisible();
    await expect(dialog).toContainText('makes version 2 the active key');
    await expect(dialog).toContainText('retires version 1 to decrypt only');
    await dialog.getByRole('textbox', { name: 'Reason for rotating' }).fill('Quarterly rotation');
    await expectNoSeriousOrCriticalViolations(page);
    await dialog.getByRole('button', { name: 'Rotate key', exact: true }).click();

    await expect(dialog).toBeHidden();
    await expect(
      mainText(page, 'Key rotated. Version 2 is now active, and version 1 only decrypts.'),
    ).toBeVisible();
    const table = page
      .getByRole('region', { name: 'Data key versions table' })
      .getByRole('table', { name: 'Data key versions' });
    await expect(table.getByRole('row')).toHaveCount(3); // header + 2
    await expect(table.getByRole('row', { name: /Version 1\b/ })).toContainText('Decrypt only');
    await expect(table.getByRole('row', { name: /Version 2\b/ })).toContainText('Active');
  });

  test('a reader sees the versions but no rotate control', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'data-keys-read-only');
    await openKeysTab(page, 'Pwani Fishermen SACCO');

    await expect(page.getByRole('region', { name: 'Data key versions table' })).toBeVisible();
    await expect(page.getByRole('main').getByRole('button', { name: 'Rotate key' })).toHaveCount(0);
  });

  test('a draft institution holds no key yet, and says why it cannot rotate', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'data-keys');
    await openKeysTab(page, 'Umoja Teachers SACCO');

    await expect(page.getByRole('main').getByText('No data key', { exact: true })).toBeVisible();
    await expect(
      mainText(page, 'The institution holds no live data, so it has no data key.'),
    ).toBeVisible();
    await expect(page.getByRole('main').getByRole('button', { name: 'Rotate key' })).toHaveCount(0);
  });

  test('an eligible institution with no key says it is created in the background and cannot rotate', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'data-keys-no-active');
    await openKeysTab(page, 'Pwani Fishermen SACCO');

    await expect(page.getByRole('main').getByText('No data key', { exact: true })).toBeVisible();
    await expect(
      mainText(
        page,
        'The key is created automatically in the background. This can take up to an hour.',
      ),
    ).toBeVisible();
    await expect(mainText(page, 'The institution has no active key to rotate.')).toBeVisible();
    await expect(page.getByRole('main').getByRole('button', { name: 'Rotate key' })).toHaveCount(0);
  });

  test('a notice names only a rotation that is the active version now', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'data-keys');
    await openKeysTab(page, 'Pwani Fishermen SACCO');
    const tab = page.url();

    // Crafted: version 5 is not the active one (version 1 is), so nothing is claimed.
    await page.goto(`${tab}?rotated=5&previous=4`);
    await expect(page.getByRole('heading', { level: 2, name: 'Data keys' })).toBeVisible();
    await expect(mainText(page, 'Key rotated.')).toHaveCount(0);

    // Malformed: not positive integers.
    await page.goto(`${tab}?rotated=1.5&previous=-1`);
    await expect(page.getByRole('heading', { level: 2, name: 'Data keys' })).toBeVisible();
    await expect(mainText(page, 'Key rotated.')).toHaveCount(0);
  });

  test('a holder without the view sees no Data keys tab', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'data-keys-denied');
    await openDirectory(page);
    await openRecord(page, 'Institutions', 'Pwani Fishermen SACCO');

    // The record opens (its Overview tab shows), and the key tab is absent for the missing view.
    await expect(page.getByRole('tab', { name: 'Overview' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Data keys' })).toHaveCount(0);
  });
});
