import { expect, test, type Page } from '@playwright/test';
import { BUSINESS_CALENDAR_IDS } from './fake-api/scenarios.mts';
import { enterAdmin, expectNoSeriousOrCriticalViolations, mainText } from './support/admin';
import { authenticate } from './support/auth';

const PATH = '/admin/business-calendar';
const enter = (page: Page) => enterAdmin(page, PATH, { heading: 'Business calendar' });
const WESTLANDS_CLOSURE = `${PATH}/closures/${BUSINESS_CALENDAR_IDS.westlands}`;
const HEAD_OFFICE_CLOSURE = `${PATH}/closures/${BUSINESS_CALENDAR_IDS.headOffice}`;

test.describe('business calendar (list and record)', () => {
  test('lists the closures by date, with the scope, reason, status and proposer', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar');
    await enter(page);

    await expect(
      page
        .getByRole('navigation', { name: 'Administration' })
        .getByRole('link', { name: 'Business calendar' }),
    ).toBeVisible();
    await expect(mainText(page, '3 closures')).toBeVisible();
    const table = page
      .getByRole('main')
      .getByRole('region', { name: 'Business calendar closures table' })
      .getByRole('table', { name: 'Business calendar closures' });
    await expect(table.getByRole('row')).toHaveCount(4);

    const rows = table.getByRole('row');
    await expect(rows.nth(1)).toContainText('5 Oct 2026');
    await expect(rows.nth(1)).toContainText('Whole institution');
    await expect(rows.nth(1)).toContainText('Systems migration weekend');
    await expect(rows.nth(1)).toContainText('Approved');
    await expect(rows.nth(2)).toContainText('Westlands Branch');
    await expect(rows.nth(2)).toContainText('Branch refurbishment');
    await expect(rows.nth(2)).toContainText('Second Checker');
    await expect(rows.nth(3)).toContainText('Rejected');
  });

  test('shows the holidays on their own tab, read only, with the ACTIVE ones of the market', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar');
    await enter(page);

    await page.getByRole('main').getByRole('tab', { name: 'Holidays' }).click();
    await expect(page).toHaveURL(/\/admin\/business-calendar\/holidays$/);
    const table = page
      .getByRole('main')
      .getByRole('region', { name: 'Public holidays table' })
      .getByRole('table', { name: 'Public holidays' });
    await expect(table.getByRole('row')).toHaveCount(8);
    await expect(table).toContainText("New Year's Day");
    await expect(table).toContainText('25 Dec 2027');
    await expect(table).not.toContainText('Independence Day');
    await expect(table).not.toContainText('Withdrawn fixture holiday');
  });

  test('still opens the holidays from their earlier address, with its filters', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar');
    await enter(page);
    await page.goto(`${PATH}?tab=holidays&from=2027-12-01`);

    await expect(page).toHaveURL(/\/admin\/business-calendar\/holidays\?from=2027-12-01$/);
    await expect(
      page.getByRole('main').getByRole('table', { name: 'Public holidays' }),
    ).toContainText('25 Dec 2027');
  });

  test('keeps a status filter in the URL and lists only the matching closures', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar');
    await enter(page);
    await page.goto(`${PATH}?status=PENDING`);
    await expect(page.getByRole('heading', { level: 1, name: 'Business calendar' })).toBeVisible();

    const table = page.getByRole('main').getByRole('table', { name: 'Business calendar closures' });
    await expect(table.getByRole('row')).toHaveCount(2);
    await expect(table).toContainText('Branch refurbishment');
    await expect(table).not.toContainText('Audit inspection');
  });

  test('says when a window ends before it starts, and lists nothing for it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar');
    await enter(page);
    await page.goto(`${PATH}?from=2026-12-01&to=2026-11-01`);
    await expect(mainText(page, 'The end date falls before the start date.')).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('table', { name: 'Business calendar closures' }),
    ).toHaveCount(0);
  });

  test('opens a closure record with its scope, decision and proposer', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar');
    await enter(page);

    await page.getByRole('main').getByRole('link', { name: '12 Oct 2026' }).click();
    await expect(page).toHaveURL(new RegExp(`/closures/${BUSINESS_CALENDAR_IDS.westlands}$`));
    await expect(
      page.getByRole('heading', { level: 1, name: 'Closure on 12 Oct 2026' }),
    ).toBeVisible();

    const main = page.getByRole('main');
    await expect(main.getByText('Branch refurbishment')).toBeVisible();
    await expect(main.getByText('Westlands Branch', { exact: true })).toHaveCount(2); // header, Details
    await expect(main.getByText('Second Checker')).toBeVisible();
    await expect(main.getByRole('heading', { level: 2, name: 'Details' })).toBeVisible();
    await expectNoSeriousOrCriticalViolations(page);
  });

  test('shows the scoped note and its own count to a branch-scoped viewer, and forbids a closure it cannot see', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar-branch-scoped');
    await enterAdmin(page, PATH, { heading: 'Business calendar', branch: /Westlands/ });

    await expect(mainText(page, '2 closures you can view')).toBeVisible();
    await expect(
      mainText(
        page,
        'Only closures for branches you can view, and institution-wide closures, are shown.',
      ),
    ).toBeVisible();
    const table = page.getByRole('main').getByRole('table', { name: 'Business calendar closures' });
    await expect(table.getByRole('row')).toHaveCount(3);
    await expect(table).not.toContainText('Audit inspection');

    await page.goto(HEAD_OFFICE_CLOSURE);
    await expect(page.getByRole('main').getByText("You don't have permission")).toBeVisible();
    await page.goto(WESTLANDS_CLOSURE);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Closure on 12 Oct 2026' }),
    ).toBeVisible();
  });

  test('says a closure is not found for an unknown id', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar');
    await enterAdmin(page, `${PATH}/closures/1a7fffff-0000-4000-8000-00000000ffff`, {
      heading: 'Business calendar closure',
    });
    await expect(mainText(page, 'Closure not found')).toBeVisible();
  });

  test('says there are no closures for an empty calendar', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar-empty');
    await enter(page);
    await expect(mainText(page, 'No closures')).toBeVisible();
  });

  test('shows the forbidden state, and hides the nav item, without business_calendar.view', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-calendar-denied');
    await enter(page);

    await expect(page.getByRole('main').getByText("You don't have permission")).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Administration' })
        .getByRole('link', { name: 'Business calendar' }),
    ).toHaveCount(0);
  });
});
