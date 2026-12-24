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

  test('a draft institution holds no key, says why, and offers no rotation', async ({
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

  test('an eligible institution with no key says it is created in the background and offers no rotation', async ({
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

  test('destroys a retired version with nothing under it, once its number is typed', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'data-keys-retired');
    await openKeysTab(page, 'Pwani Fishermen SACCO');

    const region = page.getByRole('region', { name: 'Data key versions table' });
    // Version 2 still has items under it and version 3 is active, so only version 1 offers it.
    await expect(region.getByRole('button', { name: /^Destroy version/ })).toHaveCount(1);
    await region.getByRole('button', { name: 'Destroy version 1' }).click();

    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Destroy version 1 for Pwani Fishermen SACCO?');
    await expect(dialog).toContainText("This can't be undone.");
    await dialog.getByRole('textbox', { name: 'Type 1 to confirm' }).fill('2');
    await dialog.getByRole('textbox', { name: 'Reason for destroying' }).fill('Re-encryption done');
    await dialog.getByRole('button', { name: 'Destroy version', exact: true }).click();
    await expect(dialog.getByText('Type the version number exactly as shown.')).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);

    await dialog.getByRole('textbox', { name: 'Type 1 to confirm' }).fill('1');
    await dialog.getByRole('button', { name: 'Destroy version', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(region.getByRole('row', { name: /^Version 1\b/ })).toContainText('Destroyed');
    await expect(region.getByRole('button', { name: /^Destroy version/ })).toHaveCount(0);
    await expect(region).toBeFocused();
    await expectNoSeriousOrCriticalViolations(page);
  });

  test('re-wraps the keys of every institution, a batch at a time', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'data-keys-retired');
    await openDirectory(page);
    await page.getByRole('link', { name: 'Encryption keys' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Encryption keys' })).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);

    const run = async (label: string) => {
      await page.getByRole('main').getByRole('button', { name: label }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: 'Reason for re-wrapping' }).fill('New key');
      await dialog.getByRole('button', { name: label, exact: true }).click();
      await expect(dialog).toBeHidden();
    };
    await run('Re-wrap keys');
    await expect(
      mainText(page, '2 keys re-wrapped. 1 still uses an earlier key-encryption key.'),
    ).toBeVisible();
    await run('Re-wrap next batch');
    await expect(
      mainText(page, '1 key re-wrapped. Every key now uses the current key-encryption key.'),
    ).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
  });

  test('the Encryption keys page refuses a reader and is not in their navigation', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'data-keys-read-only');
    await openDirectory(page);
    await expect(page.getByRole('link', { name: 'Encryption keys' })).toHaveCount(0);
    await page.goto('/platform-admin/encryption-keys');
    await expect(page.getByRole('heading', { level: 1, name: 'Encryption keys' })).toBeVisible();
    await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);
  });
});
