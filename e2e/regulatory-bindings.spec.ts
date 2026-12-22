import { expect, test, type Page } from '@playwright/test';
import {
  enterAdmin,
  expectNoSeriousOrCriticalViolations,
  mainText,
  openRecord,
  rowsOf,
  statusChip,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

async function openDirectory(page: Page) {
  // The platform operator has one branch, which selection picks by itself.
  await enterAdmin(page, '/platform-admin/tenants', {
    heading: 'SACCO institutions',
    organisation: /Platform/,
    branch: null,
  });
}

/** An institution's Regulatory pack tab, from its directory row. */
async function openPackTab(page: Page, institution: string) {
  await openDirectory(page);
  await openRecord(page, 'Institutions', institution);
  await page.getByRole('tab', { name: 'Regulatory pack' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Regulatory pack' })).toBeVisible();
}

// A destructive decision (reject) is an alertdialog; an approval is a dialog.
const dialogOf = (page: Page) => page.getByRole('alertdialog').or(page.getByRole('dialog'));

test.describe('regulatory pack bindings (platform #513)', () => {
  test('shows the institution history with its pack in force and the request button', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-bindings');
    await openPackTab(page, 'Pwani Fishermen SACCO');

    const history = page.getByRole('region', { name: 'Regulatory pack history table' });
    await expect(history).toBeVisible();
    await expect(rowsOf(page, 'Regulatory pack history')).toHaveCount(2); // header + 1
    await expect(history).toContainText('KE-SASRA-NWDT');
    await expect(statusChip(page, 'Approved')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Request a pack' })).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
  });

  test('requests a change that takes effect after the business date, and lists it awaiting approval', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-bindings');
    await openPackTab(page, 'Pwani Fishermen SACCO');

    await page.getByRole('link', { name: 'Request a pack' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Request a regulatory pack' }),
    ).toBeVisible();
    await selectMuiOption(page, 'Regulatory pack', /Kenya deposit-taking/);
    await page.getByRole('main').getByLabel('Takes effect from').fill('2027-03-01');
    await page.getByRole('button', { name: 'Request pack' }).click();

    await expect(page).toHaveURL(/\/platform-admin\/tenants\/[^/]+\/regulatory-pack$/);
    await expect(statusChip(page, 'Awaiting approval')).toBeVisible();
    await expect(mainText(page, 'A request is already awaiting approval.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Regulatory pack history table' })).toContainText(
      'KE-SASRA-DT',
    );
  });

  test('approves a request another person made, which comes into force', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-bindings');
    await openPackTab(page, 'Kilimo Bora SACCO');

    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    const dialog = dialogOf(page);
    await expect(dialog.getByText('Approve this pack?')).toBeVisible();
    await dialog.getByRole('button', { name: 'Approve', exact: true }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByRole('alert').filter({ hasText: 'Pack approved' })).toBeVisible();
    await expect(statusChip(page, 'Approved')).toBeVisible();
  });

  test('keeps the request button disabled while a request awaits its decision', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-bindings');
    await openPackTab(page, 'Kilimo Bora SACCO');

    const request = page.getByRole('button', { name: 'Request a pack' });
    await expect(request).toBeDisabled();
    await expect(mainText(page, 'A request is already awaiting approval.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Request a pack' })).toHaveCount(0);
  });

  test("shows a draft institution's pending pack with its decisions disabled, and no request", async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-bindings');
    await openPackTab(page, 'Umoja Teachers SACCO');

    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Reject', exact: true })).toBeDisabled();
    await expect(
      mainText(page, "Decided with the institution's own approval.").first(),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Request a pack' })).toHaveCount(0);
  });

  test('rejects a request with a reason, and keeps the reason on the record', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'regulatory-bindings');
    await openPackTab(page, 'Kilimo Bora SACCO');

    await page.getByRole('button', { name: 'Reject', exact: true }).click();
    const dialog = dialogOf(page);
    await dialog
      .getByRole('textbox', { name: /Reason for rejecting/ })
      .fill('Wrong licence class.');
    await dialog.getByRole('button', { name: 'Reject', exact: true }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByRole('alert').filter({ hasText: 'Pack rejected' })).toBeVisible();
    await expect(statusChip(page, 'Rejected')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Regulatory pack history table' })).toContainText(
      'Wrong licence class.',
    );
  });
});
