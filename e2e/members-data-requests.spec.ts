import { expect, test, type Page } from '@playwright/test';
import { DATA_REQUEST_IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  headerMenuItem,
  mainText,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const PATH = '/members/data-requests';
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const rows = (page: Page, table: string) =>
  main(page).getByRole('table', { name: table }).getByRole('row');

test.describe('data requests', () => {
  test('records a request from the member’s record, and answers it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `/members/${MEMBER_IDS.recorded}`, { heading: 'Achieng Sample' });
    await headerMenuItem(page, 'Achieng Sample', 'Record a data request');
    await expect(heading(page, 'Record a data request')).toBeVisible();
    await selectMuiOption(page, 'What they ask for', /Correction/);
    await main(page).getByRole('button', { name: 'Record request' }).click();
    // The regulations here set no period, so the officer states the date.
    await expect(mainText(page, 'Enter the last day to answer.')).toBeVisible();
    await main(page)
      .getByLabel(/^Due on/)
      .fill('2026-10-05');
    await main(page).getByRole('button', { name: 'Record request' }).click();

    await expect(heading(page, 'Correction')).toBeVisible();
    await expect(main(page).getByRole('link', { name: /Achieng Sample/ })).toBeVisible();
    await main(page).getByRole('button', { name: 'Complete' }).click();
    const dialog = page.getByRole('dialog', { name: 'Complete this request?' });
    await dialog.getByRole('combobox', { name: /How it ended/ }).click();
    await page.getByRole('option', { name: 'Done in full' }).click();
    await dialog.getByRole('button', { name: 'Complete' }).click();
    await expect(mainText(page, 'Done in full')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Refuse' })).toHaveCount(0);
  });

  test('lists the open ones first, and the overdue ones alone', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, PATH, { heading: 'Data requests' });
    await expect(mainText(page, '4 requests')).toBeVisible();
    await expect(rows(page, 'Data requests').nth(1)).toContainText('Overdue');
    await selectMuiOption(page, 'Status', /Overdue/);
    await expect(rows(page, 'Data requests')).toHaveCount(2);
    await selectMuiOption(page, 'Status', /Refused/);
    await main(page).getByRole('link', { name: 'Objection to a use' }).click();
    await expect(mainText(page, 'The statements are required by law.')).toBeVisible();
  });

  test('downloads what is held about a member', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${PATH}/${DATA_REQUEST_IDS.access}`, {
      heading: 'Copy of their data',
    });
    const saved = page.waitForEvent('download');
    await main(page)
      .getByRole('button', { name: /^Download/ })
      .click();
    expect((await saved).suggestedFilename()).toBe(`data-export-${DATA_REQUEST_IDS.access}.json`);
  });

  test('erases somebody by a second person, who types their name', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members');
    await enterAdmin(page, `${PATH}/${DATA_REQUEST_IDS.currentErasure}`, { heading: 'Erasure' });
    await expect(mainText(page, /A current member's details can't be erased/)).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Approve erasure' })).toHaveCount(0);

    await page.goto(`${PATH}/${DATA_REQUEST_IDS.erasure}`);
    await main(page).getByRole('button', { name: 'Approve erasure' }).click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('textbox', { name: /Their name/ }).fill('Bakari');
    await dialog.getByRole('button', { name: 'Approve erasure' }).click();
    await expect(dialog.getByText(/does not match/)).toBeVisible();
    await dialog.getByRole('textbox', { name: /Their name/ }).fill('Bakari Draftee');
    await dialog.getByRole('button', { name: 'Approve erasure' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(mainText(page, 'Details erased')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Refuse' })).toHaveCount(0);
  });

  test('starts the erasure of a record kept past its time', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-expired');
    await enterAdmin(page, PATH, { heading: 'Data requests' });
    await page.getByRole('tab', { name: 'Records to erase' }).click();
    await expect(rows(page, 'Records to erase')).toHaveCount(3);
    await main(page)
      .getByRole('link', { name: 'Record an erasure request for Zuri Applicant' })
      .click();
    await expect(heading(page, 'Record a data request')).toBeVisible();
    await expect(main(page).getByRole('combobox', { name: /What they ask for/ })).toHaveText(
      'Erasure',
    );
  });

  test('names the members for somebody who can’t open their records', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'members-data-officer');
    // The workspace opens on the one list they may read.
    await enterAdmin(page, '/members', { heading: 'Data requests' });
    await expect(page).toHaveURL((url) => url.pathname === PATH);
    await expect(rows(page, 'Data requests')).toHaveCount(5);
    await expect(main(page).getByText(/^Member [0-9a-f]{8}$/)).toHaveCount(0);
    // A name, and no link to a record they may not open.
    await expect(rows(page, 'Data requests').nth(1).getByRole('link')).toHaveCount(1);
  });

  test('asks for no due date where the regulations set it', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'members-requests-dated');
    await enterAdmin(page, `/members/${MEMBER_IDS.recorded}/data-requests/new`, {
      heading: 'Record a data request',
    });
    await expect(mainText(page, /due 30 days later/)).toBeVisible();
    await expect(main(page).getByLabel(/Due on/)).toHaveCount(0);
    await main(page)
      .getByRole('combobox', { name: /What they ask for/ })
      .click();
    await page.getByRole('option', { name: 'Copy of their data' }).click();
    await main(page).getByRole('button', { name: 'Record request' }).click();
    await expect(heading(page, 'Copy of their data')).toBeVisible();
    await expect(mainText(page, /^Due \d/)).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`has no serious or critical violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'members');
      await enterAdmin(page, PATH, { heading: 'Data requests' });
      await expect(rows(page, 'Data requests')).toHaveCount(5);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(`${PATH}/${DATA_REQUEST_IDS.erasure}`);
      await main(page).getByRole('button', { name: 'Approve erasure' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(`/members/${MEMBER_IDS.recorded}/data-requests/new`);
      await expect(heading(page, 'Record a data request')).toBeVisible();
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
