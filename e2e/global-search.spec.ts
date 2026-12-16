import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { authenticate, selectMuiOption } from './support/auth';

/** The field sits in the bar from `xl` (1536 px); below it the icon opens the same box. */
const WIDE = { width: 1600, height: 900 };

async function enter(page: Page) {
  await page.goto('/admin');
  await selectMuiOption(page, 'Organisation', /Greenfield/);
  await selectMuiOption(page, 'Branch', /Head Office/);
  await page.goto('/admin');
}

const box = (page: Page) => page.getByRole('combobox', { name: 'Search the institution' }).first();

test.describe('header search', () => {
  test('finds a person and opens their record', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await page.setViewportSize(WIDE);
    await enter(page);
    await box(page).fill('gra');
    const list = page.getByRole('listbox');
    await expect(list.getByText('People')).toBeVisible();
    await expect(list.getByText('Members')).toBeVisible();
    await list
      .getByRole('option', { name: /Grace Achieng/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/admin\/users\/09000000-0000-4000-8000-000000000001$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Grace Achieng' })).toBeVisible();
  });

  test('a member hit resolves to the same record', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await page.setViewportSize(WIDE);
    await enter(page);
    await box(page).fill('gra');
    await page
      .getByRole('listbox')
      .getByRole('option', { name: /Grace Achieng/ })
      .last()
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Grace Achieng' })).toBeVisible();
  });

  test('says when nothing matches', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await page.setViewportSize(WIDE);
    await enter(page);
    await box(page).fill('qqqq');
    await expect(page.getByText('No matches')).toBeVisible();
  });

  test('works from the icon on a phone without horizontal scroll', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'roles');
    await page.setViewportSize({ width: 375, height: 700 });
    await enter(page);
    await page.getByRole('button', { name: 'Search the institution' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox').fill('gra');
    await expect(page.getByRole('listbox').getByText('People')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`has no serious accessibility violations (${scheme})`, async ({
      context,
      page,
    }, testInfo) => {
      await page.emulateMedia({ colorScheme: scheme });
      await authenticate(context, testInfo, 'roles');
      await page.setViewportSize(WIDE);
      await enter(page);
      await box(page).fill('gra');
      await expect(page.getByRole('listbox').getByText('People')).toBeVisible();
      const results = await new AxeBuilder({ page }).analyze();
      const serious = results.violations.filter(
        (violation) => violation.impact === 'serious' || violation.impact === 'critical',
      );
      expect(serious).toEqual([]);
    });
  }
});
