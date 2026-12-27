import { expect, test, type Page } from '@playwright/test';
import {
  A11Y_CASES,
  applyA11yCase,
  enterAdmin,
  expectA11yCaseApplied,
  expectNoSeriousOrCriticalViolations,
} from './support/admin';
import { authenticate } from './support/auth';

const enter = (page: Page, path = '/admin/settings') =>
  enterAdmin(page, path, { heading: 'Settings' });
const APPROVALS = '/admin/settings/approvals';
const MEMBERS = '/admin/settings/members';
const openTab = (page: Page, name: string) => page.getByRole('tab', { name }).click();
const region = (page: Page, name: string) => page.getByRole('main').getByRole('region', { name });
const row = (page: Page, name: string) => page.getByRole('group', { name });
const toggle = (page: Page, name: string) => page.getByRole('switch', { name });
const toast = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text });

const INVITES = 'Require maker-checker for user invitations';
const CLOSE = 'Require a second person to close a fiscal period';
const ADVANCE = 'Advance the business date automatically';
// The app's copy, repeated here: Playwright can't resolve the app's `@/` imports.
const ADVANCE_NEEDS_PERMISSION =
  'Turning on automatic advance needs permission to advance the business date.';

test.describe('settings', () => {
  test('shows the settings by tab, with read-only base currency and retention', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page);

    await expect(
      page
        .getByRole('navigation', { name: 'Administration' })
        .getByRole('link', { name: 'Settings' }),
    ).toBeVisible();
    for (const group of ['General', 'Business date', 'Audit']) {
      await expect(region(page, group)).toBeVisible();
    }
    await expect(region(page, 'Approvals')).toHaveCount(0);
    await expect(row(page, 'Default time zone')).toContainText('Africa/Nairobi');
    await expect(row(page, 'Base currency')).toContainText('KES · Kenyan Shilling');
    await expect(row(page, 'Base currency')).toContainText(
      "Set from the institution's currency. It can't be changed here.",
    );
    await expect(row(page, 'Base currency')).toContainText('Read-only');
    await expect(row(page, 'Base currency').getByRole('button')).toHaveCount(0);
    await expect(row(page, 'Audit retention (days)')).toContainText('Managed by the platform');
    await expect(row(page, 'Audit retention (days)').getByRole('button')).toHaveCount(0);
    await expect(toggle(page, ADVANCE)).not.toBeChecked();
    await expect(page.getByText('***REDACTED***')).toHaveCount(0);

    await page.getByRole('button', { name: 'Other stored settings (1)' }).click();
    await expect(row(page, 'legacy.operational_profile')).toBeVisible();
    await expect(row(page, 'legacy.operational_profile').getByRole('button')).toHaveCount(0);

    await openTab(page, 'Approvals');
    await expect(region(page, 'Approvals')).toBeVisible();
    await expect(toggle(page, INVITES)).toBeChecked();
    await expect(toggle(page, 'Require maker-checker for branch creation')).toBeChecked();
    await expect(region(page, 'General')).toHaveCount(0);

    await openTab(page, 'Members');
    await expect(region(page, 'Members')).toBeVisible();
    await expect(row(page, 'Member number digits')).toContainText('6 digits');
    await expect(page.getByRole('button', { name: /Other stored settings/ })).toHaveCount(0);
  });

  test('chooses the mapping set of the entrance fee by its name', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'settings-fee-mapping');
    await enter(page, MEMBERS);
    const setting = row(page, 'Entrance fee mapping set');
    await expect(setting).toContainText('Not set');
    await setting.getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit entrance fee mapping set' });
    await edit.getByRole('combobox', { name: 'Mapping set' }).click();
    await page.getByRole('option', { name: 'MEMBER-FEES · Member fees' }).click();
    await edit.getByRole('button', { name: 'Save' }).click();
    await expect(edit).toBeHidden();
    await expect(setting).toContainText('MEMBER-FEES · Member fees');
    await setting.getByRole('button', { name: 'Reset to default' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reset to default' }).click();
    await expect(setting).toContainText('Not set');
  });

  test('edits the time zone from the IANA list, then resets it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page);

    await row(page, 'Default time zone').getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit default time zone' });
    const zone = edit.getByRole('combobox', { name: 'Time zone' });
    await zone.fill('Kampala');
    await page.getByRole('option', { name: 'Africa/Kampala' }).click();
    await edit.getByRole('button', { name: 'Save' }).click();
    await expect(edit).toBeHidden();
    await expect(toast(page, 'Default time zone updated')).toBeVisible();
    await expect(row(page, 'Default time zone')).toContainText('Africa/Kampala');

    await row(page, 'Default time zone').getByRole('button', { name: 'Reset to default' }).click();
    const reset = page.getByRole('dialog', { name: 'Reset default time zone?' });
    await reset
      .getByRole('textbox', { name: 'Reason (optional)' })
      .fill('Use the platform default');
    await reset.getByRole('button', { name: 'Reset to default' }).click();
    await expect(reset).toBeHidden();
    await expect(toast(page, 'Default time zone reset to default')).toBeVisible();
    // I3: the Reset button is gone, so focus lands on Edit, never <body>.
    await expect(
      row(page, 'Default time zone').getByRole('button', { name: 'Edit' }),
    ).toBeFocused();
    await expect(row(page, 'Default time zone')).toContainText('Not set');
    await expect(
      row(page, 'Default time zone').getByRole('button', { name: 'Reset to default' }),
    ).toHaveCount(0);
  });

  // Platform #532 (ADR 0062 P7): how a new member's number is written.
  test('sets how member numbers are written, refusing a prefix the platform would', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page, MEMBERS);

    const prefix = row(page, 'Member number prefix');
    await expect(prefix).toContainText('Not set');
    await prefix.getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit member number prefix' });
    const input = edit.getByRole('textbox', { name: 'Prefix' });
    await input.fill('green');
    await edit.getByRole('button', { name: 'Save' }).click();
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(edit).toContainText("Use one to six capital letters, digits, '/' or '-'.");
    await input.fill('GF/');
    await edit.getByRole('button', { name: 'Save' }).click();
    await expect(edit).toBeHidden();
    await expect(toast(page, 'Member number prefix updated')).toBeVisible();
    await expect(prefix).toContainText('GF/');

    const digits = row(page, 'Member number digits');
    await expect(digits).toContainText('6 digits');
    await digits.getByRole('button', { name: 'Edit' }).click();
    const editDigits = page.getByRole('dialog', { name: 'Edit member number digits' });
    await expect(editDigits.getByRole('textbox', { name: 'Digits' })).toHaveValue('6');
    await editDigits.getByRole('textbox', { name: 'Digits' }).fill('8');
    await editDigits.getByRole('button', { name: 'Save' }).click();
    await expect(editDigits).toBeHidden();
    await expect(digits).toContainText('8 digits');
    await expect(digits.getByRole('button', { name: 'Reset to default' })).toBeVisible();

    const BRANCH = 'Include the branch code in member numbers';
    await expect(toggle(page, BRANCH)).not.toBeChecked();
    await toggle(page, BRANCH).click();
    const on = page.getByRole('dialog', { name: 'Turn on the branch code in member numbers?' });
    await expect(on).toContainText("Existing numbers don't change.");
    await on.getByRole('button', { name: 'Turn on' }).click();
    await expect(on).toBeHidden();
    await expect(toggle(page, BRANCH)).toBeChecked();
  });

  // Platform #834 (ADR 0066): a second-person check goes on at once, and off only by a request.
  test('turns the period-close check on, then asks to turn it off', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page, APPROVALS);

    // Platform #416: the one check that starts off.
    await expect(toggle(page, CLOSE)).not.toBeChecked();
    await toggle(page, CLOSE).click();
    const on = page.getByRole('dialog', { name: 'Turn this check on?' });
    await on.getByRole('button', { name: 'Turn on' }).click();
    await expect(on).toBeHidden();
    await expect(toast(page, 'Check turned on')).toBeVisible();
    await expect(toggle(page, CLOSE)).toBeChecked();
    await expect(row(page, CLOSE).getByRole('button', { name: 'Reset to default' })).toHaveCount(0);

    await toggle(page, CLOSE).click();
    const off = page.getByRole('dialog', { name: 'Ask to turn this check off?' });
    await off.getByRole('textbox', { name: 'Reason' }).fill('Closes are routine');
    await off.getByRole('button', { name: 'Send request' }).click();
    await expect(off).toBeHidden();
    await expect(
      row(page, CLOSE).getByRole('link', { name: /Waiting for approval to turn off/ }),
    ).toBeVisible();
    await expect(row(page, CLOSE).getByText('On', { exact: true })).toBeVisible();
  });

  // Platform V112: once an ordinary switch that was off by default.
  test('asks somebody else before the check on share reversals goes off', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page, APPROVALS);
    const check = 'Require a second person to reverse a share movement';
    await expect(toggle(page, check)).toBeChecked();
    await toggle(page, check).click();
    const off = page.getByRole('dialog', { name: 'Ask to turn this check off?' });
    await off.getByRole('textbox', { name: 'Reason' }).fill('One officer at this branch');
    await off.getByRole('button', { name: 'Send request' }).click();
    await expect(off).toBeHidden();
    await expect(
      row(page, check).getByRole('link', { name: /Waiting for approval to turn off/ }),
    ).toBeVisible();
  });

  test('explains why automatic advance needs the advance permission', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-date-read-only');
    await enter(page);

    await expect(toggle(page, ADVANCE)).toHaveCount(0);
    await expect(row(page, ADVANCE)).toContainText('Off');
    await expect(row(page, ADVANCE)).toContainText(ADVANCE_NEEDS_PERMISSION);
  });

  test('offers no changes without settings.update', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'settings-read-only');
    await enter(page);

    await expect(row(page, 'Base currency')).toContainText('KES');
    await expect(
      page.getByRole('main').getByRole('button', { name: /^(Edit|Reset to default)$/ }),
    ).toHaveCount(0);
    // The state still shows, as text.
    await expect(row(page, ADVANCE).getByText('Off', { exact: true })).toBeVisible();
    await expect(page.getByRole('switch')).toHaveCount(0);
    await expect(page.getByText(ADVANCE_NEEDS_PERMISSION)).toHaveCount(0);
    await openTab(page, 'Approvals');
    await expect(row(page, INVITES).getByText('On', { exact: true })).toBeVisible();
    await expect(page.getByRole('switch')).toHaveCount(0);
  });

  test('shows the forbidden state and no nav entry without settings.view', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'no-settings-permission');
    await enter(page);

    await expect(page.getByRole('main').getByText("You don't have permission")).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Administration' })
        .getByRole('link', { name: 'Settings' }),
    ).toHaveCount(0);
  });

  test.describe('accessibility', () => {
    for (const a11yCase of A11Y_CASES) {
      test(`has no serious a11y violations (${a11yCase.colorScheme}, ${a11yCase.label}; extras and dialog open)`, async ({
        context,
        page,
      }, testInfo) => {
        await applyA11yCase(page, a11yCase);
        await authenticate(context, testInfo);
        await enter(page);

        // Expanded, so the long stored value is on screen for the 375 px no-scroll check.
        await page.getByRole('button', { name: /Other stored settings/ }).click();
        await expect(row(page, 'legacy.operational_profile')).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);

        await openTab(page, 'Members');
        await expect(region(page, 'Members')).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await expectNoSeriousOrCriticalViolations(page);

        await openTab(page, 'Approvals');
        await expect(region(page, 'Approvals')).toBeVisible();
        await expectA11yCaseApplied(page, a11yCase);
        await toggle(page, INVITES).click();
        const dialog = page.getByRole('dialog', {
          name: 'Ask to turn this check off?',
        });
        await expect(dialog).toBeVisible();
        // MUI's Fade sets `opacity` directly on the dialog's transition container; axe blends
        // ancestor opacity into color-contrast, so scanning mid-fade can intermittently report a
        // false contrast violation (the same Fade wait in business-date.spec and context.spec).
        await expect(page.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');
        await expectNoSeriousOrCriticalViolations(page);
      });
    }
  });
});
