import { expect, test, type Page } from '@playwright/test';
import { SHARE_ACCOUNT_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const LIST = '/shares/behind';
const ACCOUNT = `/shares/accounts/${SHARE_ACCOUNT_IDS.daudi}`;
const main = (page: Page) => page.getByRole('main');
const behind = (page: Page) =>
  main(page).getByRole('table', { name: 'Members behind on shares', exact: true });

test.describe('members behind on shares', () => {
  test('lists who is behind, by how much, and narrows to a branch', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'shares-behind');
    await enterAdmin(page, LIST, { heading: 'Behind on shares' });
    await expect(behind(page).getByRole('row')).toHaveCount(4);
    const first = behind(page).getByRole('row').nth(1);
    await expect(first).toContainText('Esther Sample');
    await expect(first).toContainText(/1 Aug 2026.*The first part/);
    await expect(first).toContainText(/KES\s5,000\.00.*KES\s1,250\.00.*KES\s3,750\.00/);

    await main(page).getByRole('combobox', { name: 'Branch' }).click();
    await page.getByRole('option', { name: 'Westlands Branch' }).click();
    await expect(behind(page).getByRole('row')).toHaveCount(2);
    await expect(behind(page)).toContainText('Pendo Sample');
  });

  test('says when nobody is behind, and starts again from a link that no longer holds', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'share-accounts');
    await enterAdmin(page, LIST, { heading: 'Behind on shares' });
    await expect(mainText(page, 'Nobody is behind')).toBeVisible();
    await page.goto(`${LIST}?cursor=nonsense`);
    await expect(mainText(page, /no longer valid, so the first page is shown/)).toBeVisible();
  });

  test('shows what each nominee of a member who died receives', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'share-nominees');
    await enterAdmin(page, ACCOUNT, { heading: 'GF-000004-ORDINARY' });
    const nominees = main(page).getByRole('table', { name: 'Nominees', exact: true });
    await expect(nominees.getByRole('row').nth(1)).toContainText(
      /Neema Sample.*40\.00%.*KES\s8,000\.00/,
    );
    await expect(mainText(page, /^KES\s2,000\.00 goes to nobody/)).toBeVisible();
    await nominees.getByRole('link', { name: 'Transfer shares to Tumaini Sample' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Transfer shares' })).toBeVisible();
  });

  test('shows the parts to a reader of shares who cannot open the member', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'share-nominees-without-members');
    await enterAdmin(page, ACCOUNT, { heading: 'GF-000004-ORDINARY' });
    const nominees = main(page).getByRole('table', { name: 'Nominees', exact: true });
    await expect(nominees.getByRole('row').nth(1)).toContainText(/^Nominee .*KES\s8,000\.00/);
    // Nobody died on an account like any other: the platform says so, and the section stays away.
    await page.goto(`/shares/accounts/${SHARE_ACCOUNT_IDS.recorded}`);
    await expect(main(page).getByRole('region', { name: 'Movements', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Who receives these shares' })).toHaveCount(0);
  });
});

test.describe('members behind on shares: accessibility', () => {
  for (const a11yCase of A11Y_CASES) {
    for (const [scenario, path, heading] of [
      ['shares-behind', LIST, 'Behind on shares'],
      ['share-nominees', ACCOUNT, 'GF-000004-ORDINARY'],
    ] as const) {
      test(`${scenario}: no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
        context,
        page,
      }, testInfo) => {
        await authenticate(context, testInfo, scenario);
        await applyA11yCase(page, a11yCase);
        await enterAdmin(page, path, { heading });
        await expect(main(page).getByRole('table').first()).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);
      });
    }
  }
});
