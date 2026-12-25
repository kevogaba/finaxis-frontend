import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { PermissionHolder } from '@/auth/permissions';
import type { TenantSetting } from '../settings-contract';

vi.mock('../settings-actions', () => ({ updateSetting: vi.fn(), resetSetting: vi.fn() }));

const CLOSE = 'require_maker_checker_for_period_close';
const CLOSE_LABEL = 'Require a second person to close a fiscal period';

const { SettingsCatalogue } = await import('./settings-catalogue');

function setting(
  key: string,
  label: string | null,
  group: string | null,
  overrides: Partial<TenantSetting> = {},
): TenantSetting {
  return {
    key,
    value: null,
    redacted: false,
    valueType: 'STRING',
    isDefault: true,
    label,
    description: label && `What ${label.toLowerCase()} does.`,
    group,
    ...overrides,
  };
}

// The platform's list order: sorted by key, not by group.
const SETTINGS: TenantSetting[] = [
  setting('audit_retention_days', 'Audit retention (days)', 'Audit', {
    redacted: true,
    valueType: 'INT',
  }),
  setting('base_currency', 'Base currency', 'General', {
    value: 'KES',
    valueType: 'CURRENCY',
    isDefault: false,
  }),
  setting(
    'business_date_auto_advance_enabled',
    'Advance the business date automatically',
    'Business date',
    {
      value: 'false',
      valueType: 'BOOLEAN',
    },
  ),
  setting('default_timezone', 'Default time zone', 'General', {
    value: 'Africa/Nairobi',
    valueType: 'TIMEZONE',
    isDefault: false,
  }),
  setting('legacy.operational_profile', null, null, { value: 'x'.repeat(200) }),
  setting(
    'require_maker_checker_for_branch_creation',
    'Require maker-checker for branch creation',
    'Approvals',
    {
      value: 'false',
      valueType: 'BOOLEAN',
      isDefault: false,
    },
  ),
  setting(
    'require_maker_checker_for_user_invites',
    'Require maker-checker for user invitations',
    'Approvals',
    {
      value: 'true',
      valueType: 'BOOLEAN',
    },
  ),
];

const tenantWide = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
});
const ADMIN = tenantWide(
  'settings.view',
  'settings.update',
  'business_date.view',
  'business_date.advance',
);
const row = (name: string) => screen.getByRole('group', { name });
const RESET = { name: 'Reset to default' };

describe('SettingsCatalogue', () => {
  it("files the catalogue under the platform's groups, in page order, with its labels", () => {
    renderWithProviders(<SettingsCatalogue settings={SETTINGS} truncated={false} holder={ADMIN} />);

    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(['General', 'Approvals', 'Business date', 'Audit', 'Other stored settings (1)']);
    const general = within(screen.getByRole('region', { name: 'General' })).getAllByRole('group');
    expect(general).toHaveLength(2);
    expect(general[0]).toHaveAccessibleName('Base currency');
    expect(general[1]).toHaveAccessibleName('Default time zone');
    expect(row('Default time zone')).toHaveTextContent('What default time zone does.');
    expect(row('Default time zone')).toHaveTextContent('Africa/Nairobi');
    expect(screen.queryByText('***REDACTED***')).toBeNull();
  });

  it('shows base currency and retention read-only, with their notes', () => {
    renderWithProviders(<SettingsCatalogue settings={SETTINGS} truncated={false} holder={ADMIN} />);

    expect(row('Base currency')).toHaveTextContent('KES · Kenyan Shilling');
    expect(row('Base currency')).toHaveTextContent(
      "Set from the institution's currency. It can't be changed here.",
    );
    expect(row('Base currency')).toHaveTextContent('Read-only');
    // is_default is always false here, yet nothing is offered.
    expect(within(row('Base currency')).queryByRole('button')).toBeNull();
    expect(row('Audit retention (days)')).toHaveTextContent('Managed by the platform');
    expect(row('Audit retention (days)')).toHaveTextContent('Hidden');
    expect(within(row('Audit retention (days)')).queryByRole('button')).toBeNull();
  });

  it('renders each switch with its state, and Reset only where a value is stored', () => {
    renderWithProviders(<SettingsCatalogue settings={SETTINGS} truncated={false} holder={ADMIN} />);

    const invites = screen.getByRole('switch', {
      name: 'Require maker-checker for user invitations',
    });
    expect(invites).toBeChecked();
    expect(invites).toBeEnabled();
    expect(row('Require maker-checker for user invitations')).toHaveTextContent('On');
    expect(
      within(row('Require maker-checker for user invitations')).queryByRole('button', RESET),
    ).toBeNull();

    expect(
      screen.getByRole('switch', { name: 'Require maker-checker for branch creation' }),
    ).not.toBeChecked();
    expect(row('Require maker-checker for branch creation')).toHaveTextContent('Off');
    expect(
      within(row('Require maker-checker for branch creation')).getByRole('button', RESET),
    ).toBeEnabled();

    expect(
      screen.getByRole('switch', { name: 'Advance the business date automatically' }),
    ).toBeEnabled();
    expect(within(row('Default time zone')).getByRole('button', { name: 'Edit' })).toBeEnabled();
    expect(within(row('Default time zone')).getByRole('button', RESET)).toBeEnabled();
  });

  it('explains why automatic advance cannot be turned on without business_date.advance', () => {
    renderWithProviders(
      <SettingsCatalogue
        settings={SETTINGS}
        truncated={false}
        holder={tenantWide('settings.view', 'settings.update')}
      />,
    );

    const advance = row('Advance the business date automatically');
    expect(within(advance).queryByRole('switch')).toBeNull();
    expect(advance).toHaveTextContent('Off');
    expect(advance).toHaveTextContent(
      'Turning on automatic advance needs permission to advance the business date.',
    );
    // The maker-checker switches only need settings.update.
    expect(
      screen.getByRole('switch', { name: 'Require maker-checker for user invitations' }),
    ).toBeEnabled();
  });

  // A masked value is no value: a redacted switch reads Hidden, never Off, and nothing offers to
  // change or reset it.
  it('shows a redacted switch or time zone as Hidden, with nothing to change', () => {
    const redacted = SETTINGS.map((entry) =>
      entry.key === 'require_maker_checker_for_branch_creation' || entry.key === 'default_timezone'
        ? { ...entry, value: null, redacted: true }
        : entry,
    );
    renderWithProviders(<SettingsCatalogue settings={redacted} truncated={false} holder={ADMIN} />);

    const branchCreation = row('Require maker-checker for branch creation');
    expect(branchCreation).toHaveTextContent('Hidden');
    expect(branchCreation).not.toHaveTextContent('Off');
    expect(
      screen.queryByRole('switch', { name: 'Require maker-checker for branch creation' }),
    ).toBeNull();
    expect(within(branchCreation).queryByRole('button')).toBeNull();
    expect(row('Default time zone')).toHaveTextContent('Hidden');
    expect(within(row('Default time zone')).queryByRole('button')).toBeNull();
    // The other switches are untouched.
    expect(
      screen.getByRole('switch', { name: 'Require maker-checker for user invitations' }),
    ).toBeEnabled();
  });

  it('offers no changes without settings.update held tenant-wide, and captions a truncated read', () => {
    renderWithProviders(
      <SettingsCatalogue
        settings={SETTINGS}
        truncated
        holder={{
          permissions: ['settings.view', 'settings.update'],
          tenantPermissions: ['settings.view'],
        }}
      />,
    );

    expect(screen.queryAllByRole('button', { name: /^(Edit|Reset to default)$/ })).toHaveLength(0);
    // Their state is still shown; the missing permission isn't something they can act on here.
    expect(screen.queryByRole('switch')).toBeNull();
    expect(row('Require maker-checker for user invitations')).toHaveTextContent(/On|Off/);
    expect(row('Advance the business date automatically')).not.toHaveTextContent(
      'needs permission',
    );
    expect(screen.getByText('Showing the first 100 settings.')).toBeInTheDocument();
  });

  it('collapses stored keys outside the catalogue, read-only', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SettingsCatalogue settings={SETTINGS} truncated={false} holder={ADMIN} />);

    const others = screen.getByRole('button', { name: 'Other stored settings (1)' });
    expect(others).toHaveAttribute('aria-expanded', 'false');
    await user.click(others);
    expect(row('legacy.operational_profile')).toHaveTextContent('x'.repeat(200));
    expect(within(row('legacy.operational_profile')).queryByRole('button')).toBeNull();
  });

  // Platform #416: the opposite polarity, so the default (unset, "false") reads Off with no Reset.
  it('renders the period-close switch off while unset, and on only for a stored true', () => {
    const close = (overrides: Partial<TenantSetting>) =>
      setting(CLOSE, CLOSE_LABEL, 'Approvals', { valueType: 'BOOLEAN', ...overrides });
    const { unmount } = renderWithProviders(
      <SettingsCatalogue settings={[close({ value: 'false' })]} truncated={false} holder={ADMIN} />,
    );
    expect(screen.getByRole('switch', { name: CLOSE_LABEL })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: CLOSE_LABEL })).toBeEnabled();
    expect(within(row(CLOSE_LABEL)).queryByRole('button', RESET)).toBeNull();
    unmount();

    renderWithProviders(
      <SettingsCatalogue
        settings={[close({ value: 'true', isDefault: false })]}
        truncated={false}
        holder={ADMIN}
      />,
    );
    expect(screen.getByRole('switch', { name: CLOSE_LABEL })).toBeChecked();
    expect(within(row(CLOSE_LABEL)).getByRole('button', RESET)).toBeInTheDocument();
  });

  describe('the entrance fee’s mapping set', () => {
    const ID = '4b000000-0000-4000-8000-000000000001';
    const LABEL = 'Entrance fee mapping set';
    const choices = { sets: [{ id: ID, code: 'FEES', name: 'Member fees' }], truncated: false };
    const show = (value: string | null, mappingSets: typeof choices | null) => {
      renderWithProviders(
        <SettingsCatalogue
          settings={[
            setting('member_fee_mapping_set_id', LABEL, 'Members', {
              value,
              isDefault: value === null,
            }),
          ]}
          truncated={false}
          holder={ADMIN}
          mappingSets={mappingSets}
        />,
      );
    };

    it('is shown and chosen by name', async () => {
      const user = userEvent.setup();
      show(ID, choices);
      expect(row(LABEL)).toHaveTextContent('FEES · Member fees');
      await user.click(within(row(LABEL)).getByRole('button', { name: 'Edit' }));
      const dialog = within(await screen.findByRole('dialog'));
      await user.click(dialog.getByRole('combobox', { name: /Mapping set/ }));
      expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
        'FEES · Member fees',
      ]);
    });

    it('is not chosen by somebody who can’t see the sets, nor where none is approved', () => {
      show(ID, null);
      expect(row(LABEL)).not.toHaveTextContent('Member fees');
      expect(within(row(LABEL)).queryByRole('button', { name: 'Edit' })).toBeNull();
      expect(within(row(LABEL)).getByRole('button', RESET)).toBeInTheDocument();
    });

    it('offers no choice where no set is approved', () => {
      show(null, { sets: [], truncated: false });
      expect(within(row(LABEL)).queryByRole('button')).toBeNull();
    });
  });
});
