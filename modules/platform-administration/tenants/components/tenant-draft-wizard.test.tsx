import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { act, screen, waitFor, within } from '@testing-library/react';
import { ownStyle } from '@/test/own-style';
import { renderWithProviders } from '@/test/test-utils';
import { UUID_PATTERN } from '@/lib/api/wire';
import type { PackLookup } from '../../regulatory/pack-actions';
import {
  EMPTY_TENANT_DRAFT,
  type TenantDraftValues,
  type TenantFormOptions,
} from '../tenant-rules';
import { TenantDraftWizard } from './tenant-draft-wizard';

const { amendTenantDraft, createTenantDraft, listPacksForCountry } = vi.hoisted(() => ({
  amendTenantDraft: vi.fn(),
  createTenantDraft: vi.fn(),
  listPacksForCountry: vi.fn(),
}));
vi.mock('../tenant-actions', () => ({
  amendTenantDraft: (...args: unknown[]) => amendTenantDraft(...args) as unknown,
  createTenantDraft: (...args: unknown[]) => createTenantDraft(...args) as unknown,
}));
vi.mock('../../regulatory/pack-actions', () => ({
  listPacksForCountry: (...args: unknown[]) => listPacksForCountry(...args) as unknown,
}));

type User = ReturnType<typeof userEvent.setup>;

const ORG_ID = '00000000-0000-0000-0000-000000000000';
const TENANT = '16000000-0000-4000-8000-000000000001';
const OPTIONS: TenantFormOptions = {
  countries: [
    { value: 'KE', label: 'Kenya' },
    { value: 'UG', label: 'Uganda' },
  ],
  currencies: [{ value: 'KES', label: 'KES · Kenyan Shilling' }],
  timeZones: [{ value: 'Africa/Nairobi', label: 'Africa/Nairobi' }],
};

async function pick(user: User, label: string, option: string) {
  await user.click(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

async function next(user: User, step: string) {
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByRole('heading', { level: 2, name: step });
}

async function fillAdministrator(user: User) {
  await user.type(screen.getByRole('textbox', { name: 'Email' }), 'amina@tujenge.example');
  await user.type(screen.getByRole('textbox', { name: 'Username' }), 'amina.otieno');
  await user.type(screen.getByRole('textbox', { name: 'Full name' }), 'Amina Otieno');
  await user.type(screen.getByRole('textbox', { name: 'Phone' }), '+254712000140');
}

describe('TenantDraftWizard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("summarises a step's invalid fields and focuses the first one", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <TenantDraftWizard canReadPacks={false} defaults={EMPTY_TENANT_DRAFT} options={OPTIONS} />,
    );

    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByText(
        'Check these fields: Tenant code, Display name, Country, Base currency, Timezone.',
      ),
    ).toBeInTheDocument();
    const code = screen.getByRole('textbox', { name: 'Tenant code' });
    expect(code).toHaveFocus();
    expect(code).toHaveAccessibleDescription('Use 3–32 lowercase letters, digits or hyphens.');
    expect(createTenantDraft).not.toHaveBeenCalled();
  });

  it("clears a refused field's error as soon as it is fixed, not on a later blur", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <TenantDraftWizard canReadPacks={false} defaults={EMPTY_TENANT_DRAFT} options={OPTIONS} />,
    );

    await user.click(screen.getByRole('button', { name: 'Continue' }));
    // The blur that clears a stale error would land on Continue and shift the page under the click.
    await user.type(screen.getByRole('textbox', { name: 'Tenant code' }), 'acme');
    expect(
      await screen.findByText(
        'Check these fields: Display name, Country, Base currency, Timezone.',
      ),
    ).toBeInTheDocument();

    await pick(user, 'Country', 'Kenya');
    expect(
      await screen.findByText('Check these fields: Display name, Base currency, Timezone.'),
    ).toBeInTheDocument();
  });

  it('adds no error line on a blur, so a click on Continue never lands on a moved page', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <TenantDraftWizard canReadPacks={false} defaults={EMPTY_TENANT_DRAFT} options={OPTIONS} />,
    );

    await user.click(screen.getByRole('textbox', { name: 'Tenant code' }));
    await user.tab();
    await user.click(screen.getByRole('combobox', { name: 'Country' }));
    await user.tab();

    // Nothing is validated until Continue: an error line added by a blur would shift the page.
    expect(screen.getByRole('textbox', { name: 'Tenant code' })).not.toHaveAccessibleDescription(
      'Use 3–32 lowercase letters, digits or hyphens.',
    );
    expect(screen.queryByText('Choose a country.')).toBeNull();
  });

  it("shows an invalid choice's error right after the choice, and a valid choice clears it", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <TenantDraftWizard canReadPacks={false} defaults={EMPTY_TENANT_DRAFT} options={OPTIONS} />,
    );

    await pick(user, 'Country', 'Kenya');
    expect(screen.queryByText('Choose a country.')).toBeNull();
    // Emptying a required choice is a choice too: its refusal appears at once, before any blur.
    await user.clear(screen.getByRole('combobox', { name: 'Country' }));
    expect(await screen.findByText('Choose a country.')).toBeInTheDocument();

    await pick(user, 'Country', 'Uganda');
    await waitFor(() => {
      expect(screen.queryByText('Choose a country.')).toBeNull();
    });
  });

  it('disables the review Edit buttons while the save is pending', async () => {
    const user = userEvent.setup();
    // Always settled in `finally`: a save left pending would hold React's global action queue and
    // starve the tests after this one.
    let settle: (result: unknown) => void = () => undefined;
    createTenantDraft.mockReturnValueOnce(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    renderWithProviders(
      <TenantDraftWizard
        canReadPacks={false}
        defaults={{
          ...EMPTY_TENANT_DRAFT,
          tenantCode: 'acme',
          displayName: 'Tujenge Traders SACCO',
          countryCode: 'KE',
          baseCurrencyCode: 'KES',
          timezone: 'Africa/Nairobi',
          adminEmail: 'amina@tujenge.example',
          adminUsername: 'amina.otieno',
          adminDisplayName: 'Amina Otieno',
          adminPhone: '+254712000140',
        }}
        options={OPTIONS}
      />,
    );

    await next(user, 'First administrator');
    await next(user, 'Initial settings');
    await next(user, 'Review');
    expect(screen.getByRole('button', { name: 'Edit institution' })).toBeEnabled();
    try {
      await user.click(screen.getByRole('button', { name: 'Create draft' }));
      await waitFor(() => {
        expect(createTenantDraft).toHaveBeenCalledTimes(1);
      });
      for (const name of [
        'Edit institution',
        'Edit first administrator',
        'Edit initial settings',
      ]) {
        expect(screen.getByRole('button', { name })).toBeDisabled();
      }
    } finally {
      settle({
        ok: false,
        formError: 'The platform did not respond.',
        fieldErrors: {},
        code: null,
        requestId: null,
      });
    }
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Edit institution' })).toBeEnabled();
    });
  });

  it("shows the review's unset answers muted and in regular weight, apart from real values", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <TenantDraftWizard
        canReadPacks={false}
        defaults={{
          ...EMPTY_TENANT_DRAFT,
          tenantCode: 'acme',
          displayName: 'Tujenge Traders SACCO',
          countryCode: 'KE',
          baseCurrencyCode: 'KES',
          timezone: 'Africa/Nairobi',
          adminEmail: 'amina@tujenge.example',
          adminUsername: 'amina.otieno',
          adminDisplayName: 'Amina Otieno',
          adminPhone: '+254712000140',
        }}
        options={OPTIONS}
      />,
    );

    await next(user, 'First administrator');
    await next(user, 'Initial settings');
    await next(user, 'Review');

    // Legal name, registration number, the regulatory pack (none chosen), and the two optional settings.
    const unset = screen.getAllByText('Not set');
    expect(unset).toHaveLength(5);
    for (const element of unset) {
      expect(ownStyle(element, 'color')).toContain('--finaxis-palette-text-secondary');
      expect(ownStyle(element, 'font-weight')).toBe('400');
    }
  });

  it('walks every step, returns to a taken code, and retries the create with the same key', async () => {
    const user = userEvent.setup();
    createTenantDraft
      .mockResolvedValueOnce({
        ok: false,
        formError: 'This tenant code is already in use. Choose another.',
        fieldErrors: { tenantCode: 'This code is already in use.' },
        code: 'tenant_code_taken',
        requestId: null,
      })
      .mockResolvedValueOnce({
        ok: false,
        formError: "The platform didn't respond as expected. Try again in a moment.",
        fieldErrors: {},
        code: null,
        requestId: 'req-5',
      });
    renderWithProviders(
      <TenantDraftWizard
        canReadPacks={false}
        defaults={EMPTY_TENANT_DRAFT}
        options={OPTIONS}
        contextOrganisationId={ORG_ID}
      />,
    );

    await user.type(screen.getByRole('textbox', { name: 'Tenant code' }), 'acme');
    await user.type(screen.getByRole('textbox', { name: 'Display name' }), 'Tujenge Traders SACCO');
    await pick(user, 'Country', 'Kenya');
    await pick(user, 'Base currency', 'KES · Kenyan Shilling');
    await pick(user, 'Timezone', 'Africa/Nairobi');
    await next(user, 'First administrator');
    await fillAdministrator(user);
    await user.click(screen.getByRole('checkbox', { name: 'Send application invite' }));
    await next(user, 'Initial settings');
    await user.type(screen.getByRole('textbox', { name: 'Audit retention (days)' }), '3650');
    await next(user, 'Review');
    expect(screen.getByRole('region', { name: 'Institution' })).toHaveTextContent('Kenya');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));

    // BG-07: the duplicate-code refusal returns the wizard to the code, focused.
    const code = await screen.findByRole('textbox', { name: 'Tenant code' });
    await waitFor(() => {
      expect(code).toHaveFocus();
    });
    expect(code).toHaveAccessibleDescription('This code is already in use.');
    expect(Object.fromEntries(createTenantDraft.mock.calls[0]?.[1] as FormData)).toEqual({
      idempotencyKey: expect.stringMatching(UUID_PATTERN) as unknown,
      contextOrganisationId: ORG_ID,
      tenantCode: 'acme',
      displayName: 'Tujenge Traders SACCO',
      legalName: '',
      registrationNumber: '',
      countryCode: 'KE',
      baseCurrencyCode: 'KES',
      timezone: 'Africa/Nairobi',
      // Always sent on create (the action's schema requires the key); empty when none is chosen.
      regulatoryPackCode: '',
      businessDate: '',
      adminEmail: 'amina@tujenge.example',
      adminUsername: 'amina.otieno',
      adminDisplayName: 'Amina Otieno',
      adminPhone: '+254712000140',
      adminSendApplicationInvite: 'true',
      defaultTimezoneSetting: '',
      auditRetentionDays: '3650',
    });

    await user.clear(code);
    await user.type(code, 'tujenge-traders');
    await next(user, 'First administrator');
    await next(user, 'Initial settings');
    await next(user, 'Review');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));

    // Nothing to return to: the failure's Alert takes focus, with its reference.
    const failed = (await screen.findByText(/Reference: req-5/)).closest('[role="alert"]');
    await waitFor(() => {
      expect(failed).toHaveFocus();
    });
    const [first, second] = createTenantDraft.mock.calls.map((call) => call[1] as FormData);
    // One key per wizard: the retry replays safely (index item 2).
    expect(second?.get('idempotencyKey')).toBe(first?.get('idempotencyKey'));
    expect(second?.get('tenantCode')).toBe('tujenge-traders');
  });

  it('returns to the institution after a currency refusal', async () => {
    const user = userEvent.setup();
    const refused = "The platform can't settle in this currency.";
    createTenantDraft.mockResolvedValueOnce({
      ok: false,
      formError: `${refused} Choose another base currency.`,
      fieldErrors: { baseCurrencyCode: refused },
      code: 'accounting.currency_invalid',
      requestId: null,
    });
    renderWithProviders(
      <TenantDraftWizard
        canReadPacks={false}
        defaults={{
          ...EMPTY_TENANT_DRAFT,
          tenantCode: 'acme',
          displayName: 'Tujenge Traders SACCO',
          countryCode: 'KE',
          baseCurrencyCode: 'KES',
          timezone: 'Africa/Nairobi',
          adminEmail: 'amina@tujenge.example',
          adminUsername: 'amina.otieno',
          adminDisplayName: 'Amina Otieno',
          adminPhone: '+254712000140',
        }}
        options={OPTIONS}
      />,
    );

    await next(user, 'First administrator');
    await next(user, 'Initial settings');
    await next(user, 'Review');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));

    // The earliest marked step, with its field marked.
    expect(await screen.findByRole('heading', { level: 2, name: 'Institution' })).toBeVisible();
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Base currency' })).toHaveAccessibleDescription(
        refused,
      );
    });
  });

  it("asks for no base currency setting (it follows the institution's) and bounds retention", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <TenantDraftWizard
        canReadPacks={false}
        defaults={{
          ...EMPTY_TENANT_DRAFT,
          tenantCode: 'acme',
          displayName: 'Tujenge Traders SACCO',
          countryCode: 'KE',
          baseCurrencyCode: 'KES',
          timezone: 'Africa/Nairobi',
          adminEmail: 'amina@tujenge.example',
          adminUsername: 'amina.otieno',
          adminDisplayName: 'Amina Otieno',
          adminPhone: '+254712000140',
        }}
        options={OPTIONS}
      />,
    );

    await next(user, 'First administrator');
    await next(user, 'Initial settings');
    expect(screen.queryByRole('combobox', { name: /Base currency/ })).toBeNull();
    const retention = screen.getByRole('textbox', { name: 'Audit retention (days)' });
    await user.type(retention, '365');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByText('Check these fields: Audit retention (days).'),
    ).toBeInTheDocument();
    expect(retention).toHaveAccessibleDescription('Enter 2555 to 36500 days.');

    await user.clear(retention);
    await user.type(retention, '2555');
    await next(user, 'Review');
    expect(screen.getByRole('region', { name: 'Initial settings' })).not.toHaveTextContent(
      'Base currency',
    );
  });

  it('focuses a refused choice field, and Edit on the review returns to its step with the answers kept', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <TenantDraftWizard canReadPacks={false} defaults={EMPTY_TENANT_DRAFT} options={OPTIONS} />,
    );

    await user.type(screen.getByRole('textbox', { name: 'Tenant code' }), 'acme');
    await user.type(screen.getByRole('textbox', { name: 'Display name' }), 'Tujenge Traders SACCO');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByText('Check these fields: Country, Base currency, Timezone.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Country' })).toHaveFocus();

    await pick(user, 'Country', 'Kenya');
    await pick(user, 'Base currency', 'KES · Kenyan Shilling');
    await pick(user, 'Timezone', 'Africa/Nairobi');
    await next(user, 'First administrator');
    await fillAdministrator(user);
    await next(user, 'Initial settings');
    await next(user, 'Review');
    await user.click(screen.getByRole('button', { name: 'Edit institution' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Institution' })).toHaveFocus();
    expect(screen.getByRole('textbox', { name: 'Tenant code' })).toHaveValue('acme');
    expect(screen.getByRole('combobox', { name: 'Country' })).toHaveValue('Kenya');
  });

  it('shows a safe message, never the error text, when the action itself rejects', async () => {
    const user = userEvent.setup();
    createTenantDraft.mockRejectedValueOnce(new Error('socket hang up'));
    renderWithProviders(
      <TenantDraftWizard
        canReadPacks={false}
        defaults={{
          ...EMPTY_TENANT_DRAFT,
          tenantCode: 'acme',
          displayName: 'Tujenge Traders SACCO',
          countryCode: 'KE',
          baseCurrencyCode: 'KES',
          timezone: 'Africa/Nairobi',
          adminEmail: 'amina@tujenge.example',
          adminUsername: 'amina.otieno',
          adminDisplayName: 'Amina Otieno',
          adminPhone: '+254712000140',
        }}
        options={OPTIONS}
      />,
    );

    await next(user, 'First administrator');
    await next(user, 'Initial settings');
    await next(user, 'Review');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));

    const alert = (await screen.findByText(/We couldn't confirm this change/)).closest(
      '[role="alert"]',
    );
    await waitFor(() => {
      expect(alert).toHaveFocus();
    });
    expect(screen.queryByText(/socket hang up/)).toBeNull();
  });

  describe('amend (BG-14)', () => {
    // As tenantAmendDefaults builds them from a draft the platform returned whole.
    const DRAFT: TenantDraftValues = {
      ...EMPTY_TENANT_DRAFT,
      tenantCode: 'umoja-teachers',
      displayName: 'Umoja Teachers SACCO',
      legalName: 'Umoja Teachers Co-operative Society Ltd',
      registrationNumber: 'CS/2019/0042',
      countryCode: 'KE',
      baseCurrencyCode: 'KES',
      timezone: 'Africa/Nairobi',
      adminEmail: 'amina@umoja.example',
      adminUsername: 'amina.otieno',
      adminDisplayName: 'Amina Otieno',
      adminPhone: '+254712000140',
      adminSendApplicationInvite: 'true',
    };
    const REQUIRED = {
      tenantCode: 'umoja-teachers',
      displayName: 'Umoja Teachers SACCO',
      countryCode: 'KE',
      baseCurrencyCode: 'KES',
      timezone: 'Africa/Nairobi',
    };
    const sent = (call: number) =>
      Object.fromEntries((amendTenantDraft.mock.calls[call]?.[1] as FormData | undefined) ?? []);
    const renderAmend = () =>
      renderWithProviders(
        <TenantDraftWizard
          canReadPacks={false}
          tenantId={TENANT}
          defaults={DRAFT}
          options={OPTIONS}
          contextOrganisationId={ORG_ID}
        />,
      );

    it('opens pre-filled in three steps, with the code read-only and an optional business date', async () => {
      const user = userEvent.setup();
      amendTenantDraft.mockResolvedValueOnce({ ok: true });
      renderAmend();

      expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(3);
      expect(screen.getByRole('textbox', { name: 'Tenant code' })).toHaveAttribute('readonly');
      expect(screen.getByRole('textbox', { name: 'Legal name' })).toHaveValue(
        'Umoja Teachers Co-operative Society Ltd',
      );
      expect(screen.getByRole('textbox', { name: 'Registration number' })).toHaveValue(
        'CS/2019/0042',
      );
      // The platform applies a business date but never returns one: offered, never pre-filled.
      const date = screen.getByLabelText('First business date');
      expect(date).toHaveValue('');
      expect(date).toHaveAccessibleDescription(
        "Optional. Leave it empty to keep the draft's date, or today in the institution's timezone at approval if it has none.",
      );
      expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
        'href',
        `/platform-admin/tenants/${TENANT}`,
      );

      await next(user, 'First administrator');
      expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue('amina@umoja.example');
      expect(screen.getByRole('textbox', { name: 'Phone' })).toHaveValue('+254712000140');
      expect(screen.getByRole('checkbox', { name: 'Send application invite' })).toBeChecked();
      await next(user, 'Review');
      expect(screen.queryByRole('region', { name: 'Initial settings' })).toBeNull();
      expect(screen.getByRole('region', { name: 'Institution' })).toHaveTextContent('Unchanged');
      expect(screen.getByText("Saving keeps anything you didn't change.")).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Save draft' }));

      // Nothing optional changed: the five fields the PATCH requires, and nothing else.
      await waitFor(() => {
        expect(amendTenantDraft).toHaveBeenCalledTimes(1);
      });
      expect(sent(0)).toEqual({
        idempotencyKey: expect.stringMatching(UUID_PATTERN) as unknown,
        tenantId: TENANT,
        // The cross-tab guard (07's I2): a dropped forward would silently disable it.
        contextOrganisationId: ORG_ID,
        ...REQUIRED,
      });
      expect(createTenantDraft).not.toHaveBeenCalled();
    });

    it('sends a cleared field, the whole administrator and a business date, and retries with the same key', async () => {
      const user = userEvent.setup();
      amendTenantDraft
        .mockResolvedValueOnce({
          ok: false,
          formError: "The platform didn't respond as expected. Try again in a moment.",
          fieldErrors: {},
          code: null,
          requestId: 'req-6',
        })
        .mockResolvedValueOnce({ ok: true });
      renderAmend();

      await user.clear(screen.getByRole('textbox', { name: 'Registration number' }));
      await user.type(screen.getByLabelText('First business date'), '2026-10-05');
      await next(user, 'First administrator');
      const phone = screen.getByRole('textbox', { name: 'Phone' });
      await user.clear(phone);
      await user.type(phone, '+254712000141');
      await next(user, 'Review');
      expect(screen.getByRole('region', { name: 'Institution' })).toHaveTextContent(
        'Monday, 5 October 2026',
      );
      await user.click(screen.getByRole('button', { name: 'Save draft' }));

      expect(await screen.findByText(/Reference: req-6/)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Save draft' }));
      await waitFor(() => {
        expect(amendTenantDraft).toHaveBeenCalledTimes(2);
      });
      const expected = {
        idempotencyKey: expect.stringMatching(UUID_PATTERN) as unknown,
        tenantId: TENANT,
        contextOrganisationId: ORG_ID,
        ...REQUIRED,
        // Cleared: sent empty, which the action sends as null.
        registrationNumber: '',
        businessDate: '2026-10-05',
        // One administrator field changed, so all five go: the platform replaces it whole.
        adminEmail: 'amina@umoja.example',
        adminUsername: 'amina.otieno',
        adminDisplayName: 'Amina Otieno',
        adminPhone: '+254712000141',
        adminSendApplicationInvite: 'true',
      };
      expect(sent(0)).toEqual(expected);
      // Review Focus 2: the same body under the key minted on mount, so a retry replays.
      expect(sent(1)).toEqual(sent(0));
    });

    // A draft with no bootstrap record: the platform returns no administrator and would discard one
    // sent, so the step says so, asks nothing, and the PATCH carries no `admin`.
    it('says the platform keeps no administrator for a draft without one, and sends none', async () => {
      const user = userEvent.setup();
      amendTenantDraft.mockResolvedValueOnce({ ok: true });
      const empty = {
        adminEmail: '',
        adminUsername: '',
        adminDisplayName: '',
        adminPhone: '',
        adminSendApplicationInvite: 'false',
      } as const;
      renderWithProviders(
        <TenantDraftWizard
          canReadPacks={false}
          tenantId={TENANT}
          withoutAdministrator
          defaults={{ ...DRAFT, ...empty }}
          options={OPTIONS}
          contextOrganisationId={ORG_ID}
        />,
      );
      const NOTE =
        "The platform keeps no draft administrator for this institution, so there's none to change here.";

      expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(3);
      await next(user, 'First administrator');
      expect(screen.getByText(NOTE)).toBeInTheDocument();
      expect(screen.queryByRole('textbox', { name: 'Email' })).toBeNull();
      await next(user, 'Review');
      const card = screen.getByRole('region', { name: 'First administrator' });
      expect(card).toHaveTextContent(NOTE);
      expect(within(card).queryByRole('button', { name: 'Edit first administrator' })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Save draft' }));

      await waitFor(() => {
        expect(amendTenantDraft).toHaveBeenCalledTimes(1);
      });
      expect(sent(0)).toEqual({
        idempotencyKey: expect.stringMatching(UUID_PATTERN) as unknown,
        tenantId: TENANT,
        contextOrganisationId: ORG_ID,
        ...REQUIRED,
      });
    });
  });
});

describe('TenantDraftWizard regulatory pack', () => {
  const KENYA: PackLookup = {
    kind: 'ready',
    options: [
      { value: 'KE-SASRA-DT', label: 'SASRA deposit-taking (KE-SASRA-DT)' },
      { value: 'KE-SASRA-NWDT', label: 'SASRA non-deposit-taking (KE-SASRA-NWDT)' },
    ],
    more: false,
  };
  const UGANDA: PackLookup = {
    kind: 'ready',
    options: [{ value: 'UG-TIER3', label: 'Tier 3 (UG-TIER3)' }],
    more: false,
  };
  const NONE: PackLookup = { kind: 'ready', options: [], more: false };
  const UNAVAILABLE: PackLookup = { kind: 'unavailable' };
  const PACK_REQUIRED = 'Choose a regulatory pack.';
  const LOADING = 'Packs are still loading';
  const RETIRED = 'The pack is no longer available; choose another';
  const NO_ACCESS = "You can't list regulatory packs, so none can be chosen here.";

  const DRAFT: TenantDraftValues = {
    ...EMPTY_TENANT_DRAFT,
    tenantCode: 'umoja-teachers',
    displayName: 'Umoja Teachers SACCO',
    countryCode: 'KE',
    baseCurrencyCode: 'KES',
    timezone: 'Africa/Nairobi',
    regulatoryPackCode: 'KE-SASRA-DT',
    adminEmail: 'amina@umoja.example',
    adminUsername: 'amina.otieno',
    adminDisplayName: 'Amina Otieno',
    adminPhone: '+254712000140',
    adminSendApplicationInvite: 'true',
  };

  const renderCreate = (canReadPacks = true) =>
    renderWithProviders(
      <TenantDraftWizard
        canReadPacks={canReadPacks}
        defaults={EMPTY_TENANT_DRAFT}
        options={OPTIONS}
        contextOrganisationId={ORG_ID}
      />,
    );

  const renderAmend = (defaults: TenantDraftValues, canReadPacks: boolean, initial?: PackLookup) =>
    renderWithProviders(
      <TenantDraftWizard
        canReadPacks={canReadPacks}
        tenantId={TENANT}
        defaults={defaults}
        options={OPTIONS}
        contextOrganisationId={ORG_ID}
        initialPacks={initial}
      />,
    );

  async function fillInstitutionExceptCountry(user: User) {
    await user.type(screen.getByRole('textbox', { name: 'Tenant code' }), 'acme');
    await user.type(screen.getByRole('textbox', { name: 'Display name' }), 'Tujenge Traders SACCO');
    await pick(user, 'Base currency', 'KES · Kenyan Shilling');
    await pick(user, 'Timezone', 'Africa/Nairobi');
  }

  const pack = () => screen.getByRole('combobox', { name: 'Regulatory pack' });

  beforeEach(() => {
    vi.clearAllMocks();
    listPacksForCountry.mockResolvedValue(NONE);
  });

  it('keeps the pack disabled until a country is chosen, and asks only for the Country', async () => {
    const user = userEvent.setup();
    renderCreate();

    expect(pack()).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByText(
        'Check these fields: Tenant code, Display name, Country, Base currency, Timezone.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(LOADING)).toBeNull();
    expect(screen.queryByText(PACK_REQUIRED)).toBeNull();
    expect(listPacksForCountry).not.toHaveBeenCalled();
  });

  it('says packs are loading, announces it, and blocks Continue until they arrive', async () => {
    const user = userEvent.setup();
    let settle: (lookup: PackLookup) => void = () => undefined;
    listPacksForCountry.mockReturnValueOnce(
      new Promise<PackLookup>((resolve) => {
        settle = resolve;
      }),
    );
    renderCreate();
    await fillInstitutionExceptCountry(user);
    await pick(user, 'Country', 'Kenya');

    expect(await screen.findByText('Loading packs…')).toHaveAttribute('role', 'status');
    expect(listPacksForCountry).toHaveBeenCalledWith('KE');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText(LOADING)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Institution' })).toBeInTheDocument();

    act(() => {
      settle(KENYA);
    });
    await waitFor(() => {
      expect(screen.queryByText(LOADING)).toBeNull();
    });
    // Loaded, with packs to choose from: Continue still needs one.
    await pick(user, 'Regulatory pack', 'SASRA deposit-taking (KE-SASRA-DT)');
    await next(user, 'First administrator');
  });

  it('requires a pack when the country has some, and clears the error once one is chosen', async () => {
    const user = userEvent.setup();
    listPacksForCountry.mockResolvedValueOnce(KENYA);
    renderCreate();
    await fillInstitutionExceptCountry(user);
    await pick(user, 'Country', 'Kenya');

    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText(PACK_REQUIRED)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Institution' })).toBeInTheDocument();

    await pick(user, 'Regulatory pack', 'SASRA deposit-taking (KE-SASRA-DT)');
    await waitFor(() => {
      expect(screen.queryByText(PACK_REQUIRED)).toBeNull();
    });
    await next(user, 'First administrator');
  });

  it('blocks Continue when the country has no active pack', async () => {
    const user = userEvent.setup();
    listPacksForCountry.mockResolvedValueOnce(NONE);
    renderCreate();
    await fillInstitutionExceptCountry(user);
    await pick(user, 'Country', 'Kenya');

    expect(
      await screen.findByText('No regulatory pack is active for this country.'),
    ).toHaveAttribute('role', 'status');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Check these fields: Regulatory pack.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Institution' })).toBeInTheDocument();
  });

  it('without pack access, leaves the pack optional and says so, and reads nothing', async () => {
    const user = userEvent.setup();
    renderCreate(false);
    await fillInstitutionExceptCountry(user);
    await pick(user, 'Country', 'Kenya');

    expect(pack()).toBeDisabled();
    expect(await screen.findByText(NO_ACCESS)).toBeInTheDocument();
    expect(listPacksForCountry).not.toHaveBeenCalled();
    await next(user, 'First administrator');
  });

  it('after a failed read the pack is optional, and Retry asks again and lists the packs', async () => {
    const user = userEvent.setup();
    listPacksForCountry.mockResolvedValueOnce(UNAVAILABLE).mockResolvedValueOnce(KENYA);
    renderCreate();
    await fillInstitutionExceptCountry(user);
    await pick(user, 'Country', 'Kenya');

    expect(
      await screen.findByText("The packs for this country couldn't be loaded."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(listPacksForCountry).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(screen.queryByText("The packs for this country couldn't be loaded.")).toBeNull();
    });
    await user.click(pack());
    expect(
      await screen.findByRole('option', { name: 'SASRA deposit-taking (KE-SASRA-DT)' }),
    ).toBeInTheDocument();
  });

  it('a rejected read (offline, a redeploy) shows Retry instead of loading forever, and Continue works', async () => {
    const user = userEvent.setup();
    listPacksForCountry.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderCreate();
    await fillInstitutionExceptCountry(user);
    await pick(user, 'Country', 'Kenya');

    expect(
      await screen.findByText("The packs for this country couldn't be loaded."),
    ).toBeInTheDocument();
    expect(screen.queryByText(LOADING)).toBeNull();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    await next(user, 'First administrator');
  });

  it('a failed read never blocks Continue', async () => {
    const user = userEvent.setup();
    listPacksForCountry.mockResolvedValueOnce(UNAVAILABLE);
    renderCreate();
    await fillInstitutionExceptCountry(user);
    await pick(user, 'Country', 'Kenya');
    await next(user, 'First administrator');
  });

  it('a country change clears the pack, and returning to the stored country restores it', async () => {
    const user = userEvent.setup();
    listPacksForCountry.mockResolvedValueOnce(UGANDA);
    renderAmend(DRAFT, true, KENYA);

    expect(pack()).toHaveValue('SASRA deposit-taking (KE-SASRA-DT)');
    await pick(user, 'Country', 'Uganda');
    expect(pack()).toHaveValue('');
    await pick(user, 'Regulatory pack', 'Tier 3 (UG-TIER3)');

    await pick(user, 'Country', 'Kenya');
    expect(pack()).toHaveValue('SASRA deposit-taking (KE-SASRA-DT)');
    expect(listPacksForCountry).toHaveBeenCalledTimes(1);
  });

  it('ignores an answer for a country no longer chosen', async () => {
    const user = userEvent.setup();
    let settleKenya: (lookup: PackLookup) => void = () => undefined;
    listPacksForCountry
      .mockReturnValueOnce(
        new Promise<PackLookup>((resolve) => {
          settleKenya = resolve;
        }),
      )
      .mockResolvedValueOnce(UGANDA);
    renderCreate();
    await fillInstitutionExceptCountry(user);
    await pick(user, 'Country', 'Kenya');
    await pick(user, 'Country', 'Uganda');
    await waitFor(() => {
      expect(listPacksForCountry).toHaveBeenCalledTimes(2);
    });

    act(() => {
      settleKenya(KENYA);
    });
    await user.click(pack());
    expect(await screen.findByRole('option', { name: 'Tier 3 (UG-TIER3)' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'SASRA deposit-taking (KE-SASRA-DT)' })).toBeNull();
  });

  it('a retired stored pack shows an error at once and must be replaced before Continue', async () => {
    const user = userEvent.setup();
    renderAmend({ ...DRAFT, regulatoryPackCode: 'KE-RETIRED' }, true, KENYA);

    expect(await screen.findByText(RETIRED)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Institution' })).toBeInTheDocument();

    await pick(user, 'Regulatory pack', 'SASRA non-deposit-taking (KE-SASRA-NWDT)');
    await waitFor(() => {
      expect(screen.queryByText(RETIRED)).toBeNull();
    });
    await next(user, 'First administrator');
    await next(user, 'Review');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => {
      expect(amendTenantDraft).toHaveBeenCalledTimes(1);
    });
    expect(
      Object.fromEntries(amendTenantDraft.mock.calls[0]?.[1] as FormData).regulatoryPackCode,
    ).toBe('KE-SASRA-NWDT');
  });

  it('a stored pack beyond a capped list is not read as retired', async () => {
    const user = userEvent.setup();
    renderAmend({ ...DRAFT, regulatoryPackCode: 'KE-BEYOND' }, true, { ...KENYA, more: true });

    expect(pack()).toHaveValue('KE-BEYOND');
    expect(screen.queryByText(RETIRED)).toBeNull();
    await next(user, 'First administrator');
  });

  it('blocks Continue on an amend whose country moved to one whose packs failed to load, pointing to Retry or the stored country', async () => {
    const user = userEvent.setup();
    listPacksForCountry.mockResolvedValueOnce(UNAVAILABLE);
    renderAmend(DRAFT, true, KENYA);
    await pick(user, 'Country', 'Uganda');
    expect(
      await screen.findByText("The packs for this country couldn't be loaded."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByText('Retry the packs for this country, or change Country back to Kenya.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Institution' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Country' })).toHaveFocus();
  });

  it('blocks Continue on an amend whose country moved to one whose packs are forbidden, pointing to the stored country', async () => {
    const user = userEvent.setup();
    listPacksForCountry.mockResolvedValueOnce({ kind: 'forbidden' });
    renderAmend(DRAFT, true, KENYA);
    await pick(user, 'Country', 'Uganda');
    expect(await screen.findByText(NO_ACCESS)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByText('Change Country back to Kenya: its regulatory pack is kept.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Institution' })).toBeInTheDocument();
  });

  it('locks the Country on an amend whose stored pack list is forbidden, so the stored pack stays', async () => {
    const user = userEvent.setup();
    renderAmend(DRAFT, true, { kind: 'forbidden' });

    expect(screen.getByRole('combobox', { name: 'Country' })).toHaveAttribute('readonly');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { level: 2, name: 'First administrator' });
  });

  it('focuses the pack when it alone blocks Continue', async () => {
    const user = userEvent.setup();
    listPacksForCountry.mockResolvedValueOnce(KENYA);
    renderCreate();
    await fillInstitutionExceptCountry(user);
    await pick(user, 'Country', 'Kenya');

    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText(PACK_REQUIRED)).toBeInTheDocument();
    expect(pack()).toHaveFocus();
  });

  it('keeps Retry mounted while the packs reload, and moves focus to the pack once they arrive', async () => {
    const user = userEvent.setup();
    let settle: (lookup: PackLookup) => void = () => undefined;
    listPacksForCountry.mockResolvedValueOnce(UNAVAILABLE).mockReturnValueOnce(
      new Promise<PackLookup>((resolve) => {
        settle = resolve;
      }),
    );
    renderCreate();
    await fillInstitutionExceptCountry(user);
    await pick(user, 'Country', 'Kenya');
    await user.click(await screen.findByRole('button', { name: 'Retry' }));

    const retry = screen.getByRole('button', { name: 'Retry' });
    expect(retry).toHaveAttribute('aria-disabled', 'true');
    expect(retry).toHaveFocus();

    act(() => {
      settle(KENYA);
    });
    await waitFor(() => {
      expect(pack()).toHaveFocus();
    });
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('without pack access, a stored pack is read-only and the Country is locked', () => {
    renderAmend(DRAFT, false);

    expect(screen.getByRole('textbox', { name: 'Regulatory pack' })).toHaveValue('KE-SASRA-DT');
    expect(screen.getByRole('textbox', { name: 'Regulatory pack' })).toHaveAttribute('readonly');
    expect(screen.getByRole('combobox', { name: 'Country' })).toHaveAttribute('readonly');
    expect(listPacksForCountry).not.toHaveBeenCalled();
  });

  it('without pack access and no stored pack, the Country stays free', () => {
    renderAmend({ ...DRAFT, regulatoryPackCode: '' }, false);

    expect(screen.getByRole('combobox', { name: 'Country' })).not.toHaveAttribute('readonly');
  });

  it('a refused pack returns the wizard to the Institution step with the refusal on the pack', async () => {
    const user = userEvent.setup();
    const message = 'The pack is no longer available; choose another';
    listPacksForCountry.mockResolvedValueOnce(KENYA);
    createTenantDraft.mockResolvedValueOnce({
      ok: false,
      formError: 'The pack is no longer available; choose another',
      fieldErrors: { regulatoryPackCode: message },
      code: 'regulatory.binding_pack_retired',
      requestId: null,
    });
    renderCreate();
    await fillInstitutionExceptCountry(user);
    await pick(user, 'Country', 'Kenya');
    await pick(user, 'Regulatory pack', 'SASRA deposit-taking (KE-SASRA-DT)');
    await next(user, 'First administrator');
    await fillAdministrator(user);
    await next(user, 'Initial settings');
    await next(user, 'Review');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Institution' }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(pack()).toHaveAccessibleDescription(message);
    });
  });

  it('the review shows the chosen pack by its name and code', async () => {
    const user = userEvent.setup();
    listPacksForCountry.mockResolvedValueOnce(KENYA);
    renderCreate();
    await fillInstitutionExceptCountry(user);
    await pick(user, 'Country', 'Kenya');
    await pick(user, 'Regulatory pack', 'SASRA deposit-taking (KE-SASRA-DT)');
    await next(user, 'First administrator');
    await fillAdministrator(user);
    await next(user, 'Initial settings');
    await next(user, 'Review');

    expect(screen.getByRole('region', { name: 'Institution' })).toHaveTextContent(
      'SASRA deposit-taking (KE-SASRA-DT)',
    );
  });
});
