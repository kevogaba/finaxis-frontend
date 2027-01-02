import { expect, test, type Page } from '@playwright/test';
import { APPLICATION_IDS } from './fake-api/scenarios.mts';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
  mainText,
} from './support/admin';
import { authenticate } from './support/auth';

const record = (id: string) => `/loans/applications/${id}`;
const main = (page: Page) => page.getByRole('main');
const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const link = (page: Page, name: string) => main(page).getByRole('link', { name, exact: true });
const way = (page: Page, name: string | RegExp) => main(page).getByRole('radio', { name });
const attach = async (page: Page) => {
  await main(page)
    .locator('input[type="file"]')
    .setInputFiles({
      name: 'agreement.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 signed agreement'),
    });
};
const SEEN = /^I saw the member sign/;

test.describe('loan agreements and payouts', () => {
  test('prints the agreement with the figures of the offer and no name', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-payouts');
    await enterAdmin(page, `${record(APPLICATION_IDS.offered)}/offer`, {
      heading: 'Application 106',
    });
    await expect(mainText(page, /KES.29,550\.00/).first()).toBeVisible();
    await page.evaluate(() => {
      window.print = () => {
        document.body.dataset.printed = 'yes';
      };
    });
    await button(page, 'Print the agreement').click();
    await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByText(/^Borrower: member GF-000001\./)).toBeVisible();
    await expect(page.getByText('Borrower: name', { exact: true })).toBeVisible();
  });

  test('records who signed for a group', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-payouts');
    await enterAdmin(page, record(APPLICATION_IDS.group), { heading: 'Application 111' });
    await link(page, 'Record the signing').click();
    await expect(h1(page)).toHaveText('Record the signing');
    await expect(mainText(page, /that cover 30% of the loan are kept back/)).toBeVisible();
    await button(page, 'Save as agreed').click();
    await expect(mainText(page, 'The signature has to be checked first.')).toBeVisible();

    await attach(page);
    const signed = main(page).getByRole('group', { name: 'Who signed' });
    await expect(signed.getByRole('checkbox')).toHaveCount(3); // never the suspended one
    await signed.getByRole('checkbox').nth(0).check();
    await main(page).getByRole('checkbox', { name: SEEN }).check();
    await button(page, 'Save as agreed').click();
    await expect(h1(page)).toHaveText('Record the signing');
    await signed.getByRole('checkbox').nth(1).check();
    await button(page, 'Save as agreed').click();
    await expect(h1(page)).toHaveText('Application 111');
    await expect(mainText(page, 'The member agreed. The money isn’t paid out yet.')).toBeVisible();
    await expect(link(page, 'Pay out')).toBeVisible();
  });

  test('pays a loan out after asking once more', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-payouts');
    await enterAdmin(page, record(APPLICATION_IDS.accepted), { heading: 'Application 107' });
    await link(page, 'Pay out').click();
    await expect(h1(page)).toHaveText('Pay out');
    await expect(mainText(page, /KES.19,700\.00/)).toBeVisible();
    await expect(way(page, /cash/i)).toHaveCount(0);
    await button(page, 'Pay out').click();
    await expect(mainText(page, 'Choose how the member gets the money.')).toBeVisible();
    await way(page, /^To their bank account/).check();
    await expect(mainText(page, /No such account is approved for this member/)).toBeVisible();
    await button(page, 'Pay out').click();
    const asking = page.getByRole('dialog', { name: /^Pay out KES.19,700\.00\?$/ });
    await asking.getByRole('button', { name: 'Pay it out', exact: true }).click();
    await expect(h1(page)).toHaveText(/^L-\d{6}$/);
    await expect(main(page).getByRole('table', { name: 'Payouts' }).getByRole('row')).toHaveCount(
      2,
    );
  });

  test('pays the next part of a loan', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-payouts');
    await enterAdmin(page, record(APPLICATION_IDS.inParts), { heading: 'Application 112' });
    await link(page, 'Pay the next part').click();
    const amount = main(page).getByRole('textbox', { name: 'Amount to pay out now (KES)' });
    await amount.fill('50000');
    await button(page, 'Check again').click();
    await expect(mainText(page, 'This is more than is left of the approved amount.')).toBeVisible();
    await amount.fill('15000');
    await button(page, 'Check again').click();
    await expect(mainText(page, /^KES.15,000\.00$/).first()).toBeVisible();
    await way(page, /^Into their savings/).check();
    await button(page, 'Pay out').click();
    await page
      .getByRole('dialog', { name: /^Pay out KES.15,000\.00\?$/ })
      .getByRole('button', { name: 'Pay it out', exact: true })
      .click();
    await expect(h1(page)).toHaveText('L-000112');
    await expect(main(page).getByRole('table', { name: 'Payouts' }).getByRole('row')).toHaveCount(
      3,
    );
  });

  test('says why somebody else, or another branch, has to pay it out', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-payouts');
    await enterAdmin(page, `${record(APPLICATION_IDS.approvedByJane)}/pay-out`, {
      heading: 'Pay out',
    });
    await expect(mainText(page, 'Somebody else has to pay this out')).toBeVisible();
    await expect(way(page, /savings/)).toHaveCount(0);
  });

  test('sends back to the branch that keeps the loan', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'loan-payouts');
    await enterAdmin(page, `${record(APPLICATION_IDS.accepted)}/pay-out`, {
      ...{ heading: 'Pay out', branch: /Westlands/ },
    });
    await expect(mainText(page, 'Select another branch first')).toBeVisible();
  });

  test('tells when the money came back, and can pay it again', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'loan-payouts');
    await enterAdmin(page, `${record(APPLICATION_IDS.cameBack)}/offer`, {
      heading: 'Application 114',
    });
    await expect(mainText(page, /The money was sent back on/)).toBeVisible();
    await expect(link(page, 'Pay out')).toBeVisible();
  });

  for (const a11yCase of A11Y_CASES) {
    test(`offer, signing and payout have no serious violations (${a11yCase.colorScheme}, ${a11yCase.label})`, async ({
      context,
      page,
    }, testInfo) => {
      await applyA11yCase(page, a11yCase);
      await authenticate(context, testInfo, 'loan-payouts');
      await enterAdmin(page, `${record(APPLICATION_IDS.offered)}/offer`, {
        heading: 'Application 106',
      });
      await expectA11yCaseApplied(page, a11yCase);
      await expectNoSeriousOrCriticalViolations(page);
      for (const [path, heading] of [
        [`${record(APPLICATION_IDS.group)}/sign`, 'Record the signing'],
        [`${record(APPLICATION_IDS.inParts)}/pay-out`, 'Pay out'],
      ] as const) {
        await page.goto(path);
        await expect(h1(page)).toHaveText(heading);
        await expectNoSeriousOrCriticalViolations(page);
      }
    });
  }
});
