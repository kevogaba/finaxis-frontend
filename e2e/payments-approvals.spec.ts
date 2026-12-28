import { expect, test, type Page } from '@playwright/test';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
  rowsOf,
} from './support/admin';
import { authenticate, selectMuiOption } from './support/auth';

const PATH = '/payments/approvals';
const LIST = 'Waiting for a decision';
const rows = (page: Page) => rowsOf(page, LIST);

test.describe('payment approvals', () => {
  test('lists every kind: who stands at a counter, then the oldest', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'payment-approvals');
    await enterAdmin(page, PATH, { heading: 'Approvals' });
    // The heading row, and one of each kind but two at a teller's limit.
    await expect(rows(page)).toHaveCount(13);
    await expect(mainText(page, '12 waiting')).toBeVisible();
    for (const [index, text] of [
      [1, /Cash above a teller’s limit.*4 minutes/],
      [3, /Bank account or float.*2 days/],
      [4, /Where a member is paid.*1 day/],
      [5, /Payment file.*3 hours|Who is unpaid.*3 hours/],
      [6, /Payment file.*3 hours|Who is unpaid.*3 hours/],
      [7, /Whose money it is.*2 hours|Payout in cash or by cheque.*2 hours/],
      [8, /Whose money it is.*2 hours|Payout in cash or by cheque.*2 hours/],
      [9, /Undo a receipt.*R00000107.*4,000\.00.*1 hour/],
      [10, /To or from the bank.*40 minutes/],
      [11, /Cash between tills.* to .*25 minutes/],
      [12, /Till difference.*(short|over).*20 minutes/],
    ] as const) {
      await expect(rows(page).nth(index)).toContainText(text);
    }
  });

  test('opens each request where it is decided', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payment-approvals');
    await enterAdmin(page, PATH, { heading: 'Approvals' });
    for (const [kind, address] of [
      ['Till difference', /\/payments\/tills\/[^/]+$/],
      ['Undo a receipt', /\/payments\/receipts\//],
      ['Who is unpaid', /\/payments\/check-off\/[^/]+\/files\//],
      ['Where a member is paid', /\/members\/[^/]+\/payout-accounts\//],
    ] as const) {
      await page.getByRole('table', { name: LIST }).getByRole('link', { name: kind }).click();
      await expect(page).toHaveURL(address);
      await expect(
        page.getByRole('main').getByRole('button', { name: /^(Approve|Accept)/ }),
      ).toBeVisible();
      await page.goto(PATH);
    }
  });

  test('is narrowed by kind, by branch and to one’s own', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payment-approvals');
    await enterAdmin(page, PATH, { heading: 'Approvals' });
    await selectMuiOption(page, 'What', /^Payment file$/);
    await expect(rows(page)).toHaveCount(2);
    await page.goto(`${PATH}?own=true`);
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).nth(1)).toContainText('You');
    await expect(mainText(page, /^A colleague decides what you asked for/)).toBeVisible();
    await selectMuiOption(page, 'What', /^Till difference$/);
    await expect(mainText(page, 'Nothing is waiting')).toBeVisible();
  });

  test('is of the reader’s own branches', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payment-approvals-one-branch');
    await enterAdmin(page, PATH, { heading: 'Approvals' });
    await expect(mainText(page, /^Only what is of the branches/)).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText('Payment file');
    await expect(rows(page).nth(1)).toBeVisible();
    await page.getByRole('link', { name: 'Where a member is paid' }).click();
    await expect(page.getByRole('main').getByRole('button', { name: /^Approve/ })).toBeVisible();
  });

  test('is not offered to who decides nothing', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'payment-approvals-none');
    await enterAdmin(page, '/payments/tills', { heading: 'Tills and cash' });
    await expect(page.getByRole('link', { name: 'Approvals', exact: true })).toHaveCount(0);
    await page.goto(PATH);
    await expect(rows(page)).toHaveCount(0);
  });

  for (const a11yCase of A11Y_CASES) {
    test(`is accessible (${a11yCase.label}, ${a11yCase.colorScheme})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'payment-approvals');
      await enterAdmin(page, PATH, { heading: 'Approvals' });
      await expect(rows(page)).toHaveCount(13);
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
    });
  }
});
