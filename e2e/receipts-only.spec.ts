import { expect, test, type Page } from '@playwright/test';
import { MEMBER_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const SETTINGS = '/admin/settings/payments';
const settings = (page: Page) => enterAdmin(page, SETTINGS, { heading: 'Settings' });
const row = (page: Page, name: string) => page.getByRole('main').getByRole('group', { name });
const ONLY = 'Payments through receipts only';

async function turnOn(page: Page) {
  await row(page, ONLY).getByRole('switch', { name: ONLY }).click();
  const dialog = page.getByRole('dialog', { name: /^Turn on payments through receipts only/ });
  await expect(dialog).toContainText("This can't be undone.");
  await dialog.getByRole('button', { name: 'Turn on' }).click();
  return dialog;
}

test.describe('Payment settings', () => {
  test('sets what tills need, then turns receipts on for good', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'settings-payments');
    await settings(page);

    // The platform wants the mapping set first.
    const early = await turnOn(page);
    await expect(early).toContainText('Choose the payments mapping set first.');
    await early.getByRole('button', { name: 'Cancel' }).click();

    await row(page, 'Payments mapping set').getByRole('button', { name: 'Edit' }).click();
    const set = page.getByRole('dialog', { name: 'Edit payments mapping set' });
    await set.getByRole('combobox', { name: 'Mapping set' }).click();
    await page.getByRole('option', { name: 'PAYMENTS · Tills and receipts' }).click();
    await set.getByRole('button', { name: 'Save' }).click();
    await expect(row(page, 'Payments mapping set')).toContainText('PAYMENTS · Tills and receipts');

    await row(page, 'Notes and coins').getByRole('button', { name: 'Edit' }).click();
    const notes = page.getByRole('dialog', { name: 'Edit notes and coins' });
    await notes.getByRole('textbox', { name: 'Notes and coins' }).fill('1000 and 500');
    await notes.getByRole('button', { name: 'Save' }).click();
    await expect(notes.getByRole('textbox', { name: 'Notes and coins' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await notes.getByRole('textbox', { name: 'Notes and coins' }).fill('1000,500,200,100,50');
    await notes.getByRole('button', { name: 'Save' }).click();
    await expect(row(page, 'Notes and coins')).toContainText('1000,500,200,100,50');

    const dialog = await turnOn(page);
    await expect(dialog).toBeHidden();
    const only = row(page, ONLY);
    await expect(only).toContainText('On');
    await expect(only.getByRole('switch')).toHaveCount(0);
    await expect(only.getByRole('button')).toHaveCount(0);
  });

  test('says what is not ready yet', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'settings-payments-not-ready');
    await settings(page);
    await row(page, 'Payments mapping set').getByRole('button', { name: 'Edit' }).click();
    const set = page.getByRole('dialog', { name: 'Edit payments mapping set' });
    await set.getByRole('combobox', { name: 'Mapping set' }).click();
    await page.getByRole('option', { name: 'PAYMENTS · Tills and receipts' }).click();
    await set.getByRole('button', { name: 'Save' }).click();
    await expect(set).toBeHidden();
    await expect(await turnOn(page)).toContainText('at least one doesn’t yet');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(row(page, ONLY)).toContainText('Off');
  });
});

test.describe('With payments through receipts only', () => {
  test('a payment for shares starts as a receipt', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'receipts-only');
    await enterAdmin(page, '/shares/accounts', {
      heading: 'Share accounts',
      branch: /Head Office/,
    });
    await page.goto(`/shares/accounts/pay?member=${MEMBER_IDS.daudi}`);
    await expect(mainText(page, 'Payments for shares are taken as receipts')).toBeVisible();
    await page.getByRole('main').getByRole('link', { name: 'Record money received' }).click();
    // The payer is known, so the form asks for neither a name nor a number.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Record money received');
    await expect(page.getByRole('textbox', { name: 'Member number' })).toHaveCount(0);
    await expect(page.getByRole('main')).toContainText('Daudi');
    await page.getByRole('link', { name: 'Somebody else paid' }).click();
    await expect(page.getByRole('textbox', { name: 'Member number' })).toBeVisible();

    await page.goto(`/shares/accounts/pay?member=${MEMBER_IDS.daudi}`);
    await page.getByRole('main').getByRole('link', { name: 'Take cash' }).click();
    await expect(page).toHaveURL(new RegExp(`/payments/till/take\\?member=${MEMBER_IDS.daudi}$`));
  });

  test('an applicant is admitted once their fee was received', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'receipts-only');
    const record = `/members/${MEMBER_IDS.approved}`;
    await enterAdmin(page, '/members', { heading: 'Register', branch: /Head Office/ });
    await page.goto(record);
    await expect(mainText(page, /their entrance fee hasn’t been received/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Admit' })).toHaveCount(0);

    await page.goto(`${record}/payments`);
    await page.getByRole('main').getByRole('link', { name: 'Take cash' }).click();
    await page.getByRole('textbox', { name: /^Amount received/ }).fill('1500');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: /^Take / }).click();
    await expect(page).toHaveURL(/\/payments\/receipts\/.*taken=1/);

    await page.goto(record);
    await page.getByRole('button', { name: 'Admit' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Admit' }).click();
    await expect(mainText(page, /^GF-/).first()).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'receipts-only');
      await settings(page);
      await expectA11yCaseApplied(page, a11yCase);
      await expect(row(page, ONLY)).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(`/shares/accounts/pay?member=${MEMBER_IDS.daudi}`);
      await expect(mainText(page, 'Payments for shares are taken as receipts')).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
      await page.goto(`/payments/receipts/new?from=member&id=${MEMBER_IDS.daudi}`);
      await expect(page.getByRole('link', { name: 'Somebody else paid' })).toBeVisible();
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
