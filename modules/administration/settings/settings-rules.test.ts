import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { TenantSetting } from './settings-contract';
import {
  AUTO_ADVANCE_NEEDS_PERMISSION,
  BASE_CURRENCY_NOTE,
  canUpdateSettings,
  EDITABLE_KEYS,
  RETENTION_NOTE,
  groupSettings,
  settingActions,
  settingsOf,
  settingNote,
  settingValueLabel,
  settingValueProblem,
  switchChange,
  resetTurnsOff,
  resetWarning,
  switchChecked,
  type SettingsSection,
} from './settings-rules';

function setting(key: string, overrides: Partial<TenantSetting> = {}): TenantSetting {
  return {
    key,
    value: null,
    redacted: false,
    valueType: 'STRING',
    isDefault: true,
    label: key,
    description: `About ${key}`,
    group: 'General',
    ...overrides,
  };
}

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
const NONE = { edit: false, reset: false, blocked: null };

describe('settings rules', () => {
  // TenantSettingsService checks settings.update and settings.view tenant-wide (BG-33).
  it('updates only with settings.update and settings.view tenant-wide', () => {
    const codes = ['settings.view', 'settings.update'];
    expect(canUpdateSettings({ permissions: codes, tenantPermissions: codes })).toBe(true);
    expect(canUpdateSettings({ permissions: codes, tenantPermissions: ['settings.update'] })).toBe(
      false,
    );
    expect(canUpdateSettings({ permissions: codes, tenantPermissions: ['settings.view'] })).toBe(
      false,
    );
  });

  it("files the key-sorted list under the platform's groups in page order, leaving extras out", () => {
    const groups = groupSettings([
      setting('audit_retention_days', { group: 'Audit' }),
      setting('base_currency'),
      setting('business_date_auto_advance_enabled', { group: 'Business date' }),
      setting('default_timezone'),
      setting('legacy.operational_profile', { group: null, label: null, description: null }),
      setting('member_number_padding', { group: 'Members' }),
      setting('new_key', { group: 'Security' }),
      setting('require_maker_checker_for_branch_creation', { group: 'Approvals' }),
      setting('require_maker_checker_for_user_invites', { group: 'Approvals' }),
    ]);

    expect(
      groups.map(({ group, settings }) => [group, settings.map((entry) => entry.key)]),
    ).toEqual([
      ['General', ['base_currency', 'default_timezone']],
      ['Business date', ['business_date_auto_advance_enabled']],
      ['Audit', ['audit_retention_days']],
      [
        'Approvals',
        ['require_maker_checker_for_branch_creation', 'require_maker_checker_for_user_invites'],
      ],
      ['Members', ['member_number_padding']],
      // A group the platform adds later still shows, after the known ones.
      ['Security', ['new_key']],
    ]);
  });

  it('puts every setting on one tab, and whatever no tab names under General', () => {
    const all = [
      setting('audit_retention_days', { group: 'Audit' }),
      setting('business_date_auto_advance_enabled', { group: 'Business date' }),
      setting('default_timezone'),
      setting('legacy.operational_profile', { group: null }),
      setting('member_number_padding', { group: 'Members' }),
      setting('new_key', { group: 'Security' }),
      setting('require_maker_checker_for_user_invites', { group: 'Approvals' }),
    ];
    const keys = (section: SettingsSection) => settingsOf(section, all).map(({ key }) => key);
    expect(keys('general')).toEqual([
      'audit_retention_days',
      'business_date_auto_advance_enabled',
      'default_timezone',
      'legacy.operational_profile',
      'new_key',
    ]);
    expect(keys('approvals')).toEqual(['require_maker_checker_for_user_invites']);
    expect(keys('members')).toEqual(['member_number_padding']);
  });

  it('changes the time zone, the seven switches, the member-number format and the retention, and nothing else', () => {
    expect(EDITABLE_KEYS).toEqual([
      'default_timezone',
      'require_maker_checker_for_user_invites',
      'require_maker_checker_for_branch_creation',
      'require_maker_checker_for_period_close',
      'business_date_auto_advance_enabled',
      'member_number_prefix',
      'member_number_padding',
      'member_number_includes_branch_code',
      'member_exited_retention_years',
      'member_contact_change_notice_enabled',
      'member_fee_mapping_set_id',
      'member_exit_signed_request_required',
    ]);
  });

  it.each(EDITABLE_KEYS)('offers Edit on %s, and Reset only once a value is stored', (key) => {
    expect(settingActions(setting(key, { value: 'true', isDefault: false }), ADMIN)).toEqual({
      edit: true,
      reset: true,
      blocked: null,
    });
    expect(settingActions(setting(key, { value: 'true', isDefault: true }), ADMIN)).toEqual({
      edit: true,
      reset: false,
      blocked: null,
    });
  });

  it('offers nothing on base currency, retention or a stored extra, whatever is_default says', () => {
    // base_currency always reads is_default: false (it mirrors the organisation's column).
    expect(
      settingActions(setting('base_currency', { value: 'KES', isDefault: false }), ADMIN),
    ).toEqual(NONE);
    expect(
      settingActions(setting('audit_retention_days', { redacted: true, isDefault: false }), ADMIN),
    ).toEqual(NONE);
    expect(
      settingActions(
        setting('legacy.operational_profile', { group: null, isDefault: false }),
        ADMIN,
      ),
    ).toEqual(NONE);
  });

  // A masked value is never offered for changes: no editable key is sensitive today, but a redacted
  // one must not be overwritten or reset blind.
  it.each(EDITABLE_KEYS)('offers nothing on a redacted %s, stored or not', (key) => {
    expect(settingActions(setting(key, { redacted: true, isDefault: false }), ADMIN)).toEqual(NONE);
    expect(settingActions(setting(key, { redacted: true }), ADMIN)).toEqual(NONE);
  });

  it('never blocks a redacted automatic advance, since it offers no switch to block', () => {
    expect(
      settingActions(
        setting('business_date_auto_advance_enabled', { redacted: true }),
        tenantWide('settings.view', 'settings.update'),
      ),
    ).toEqual(NONE);
  });

  it('needs settings.update and its view tenant-wide (the platform checks the tenant)', () => {
    const stored = setting('default_timezone', { value: 'Africa/Nairobi', isDefault: false });
    expect(
      settingActions(stored, {
        permissions: ['settings.view', 'settings.update'],
        tenantPermissions: ['settings.view'],
      }),
    ).toEqual(NONE);
    expect(settingActions(stored, tenantWide('settings.update'))).toEqual(NONE);
    expect(settingActions(stored, tenantWide('settings.view', 'settings.update')).edit).toBe(true);
  });

  it('blocks turning automatic advance on without business_date.advance, never turning it off', () => {
    const editor = tenantWide('settings.view', 'settings.update');
    const off = setting('business_date_auto_advance_enabled', { value: 'false' });
    expect(settingActions(off, editor)).toEqual({
      edit: true,
      reset: false,
      blocked: AUTO_ADVANCE_NEEDS_PERMISSION,
    });
    expect(AUTO_ADVANCE_NEEDS_PERMISSION).toBe(
      'Turning on automatic advance needs permission to advance the business date.',
    );
    expect(
      settingActions(setting(off.key, { value: 'true', isDefault: false }), editor).blocked,
    ).toBeNull();
    // Held only at branch scope, the platform still refuses it.
    expect(
      settingActions(off, {
        permissions: [
          'settings.view',
          'settings.update',
          'business_date.view',
          'business_date.advance',
        ],
        tenantPermissions: ['settings.view', 'settings.update'],
      }).blocked,
    ).toBe(AUTO_ADVANCE_NEEDS_PERMISSION);
  });

  it.each([
    [setting('k', { value: 'raw' }), 'raw'],
    [setting('base_currency', { value: 'KES', valueType: 'CURRENCY' }), 'KES · Kenyan Shilling'],
    [setting('audit_retention_days', { value: '2555', valueType: 'INT' }), '2555 days'],
    [setting('audit_retention_days', { redacted: true, valueType: 'INT' }), 'Hidden'],
    [setting('default_timezone'), 'Not set'],
    [setting('member_number_prefix'), 'Not set'],
    [setting('member_number_padding', { value: '6', valueType: 'INT' }), '6 digits'],
    [setting('member_number_padding', { value: '1', valueType: 'INT' }), '1 digit'],
    [setting('member_exited_retention_years', { value: '10', valueType: 'INT' }), '10 years'],
  ])('labels %j', (value, label) => {
    expect(settingValueLabel(value)).toBe(label);
  });

  it("puts the read-only keys' own notes under their labels, and the platform's description elsewhere", () => {
    expect(settingNote(setting('base_currency'))).toBe(BASE_CURRENCY_NOTE);
    expect(BASE_CURRENCY_NOTE).toBe(
      "Set from the institution's currency. It can't be changed here.",
    );
    expect(settingNote(setting('audit_retention_days'))).toBe(RETENTION_NOTE);
    expect(RETENTION_NOTE).toBe('Managed by the platform');
    expect(settingNote(setting('default_timezone'))).toBe('About default_timezone');
  });

  it('asks for a reason, and says what it relaxes, before a maker-checker switch goes off', () => {
    expect(switchChange('require_maker_checker_for_user_invites', false)).toEqual({
      title: 'Turn off maker-checker for user invitations?',
      description:
        "The person who invites someone will be able to approve them, and the invited person will be able to approve their own membership. Each such approval is recorded as a high-severity event. The platform's own checks still apply.",
      confirmLabel: 'Turn off',
      reason: 'required',
      done: 'Maker-checker for user invitations turned off',
    });
    expect(switchChange('require_maker_checker_for_branch_creation', false)).toMatchObject({
      title: 'Turn off maker-checker for branch creation?',
      description:
        "The person who drafts or edits a branch will be able to activate it. Each such approval is recorded as a high-severity event. The platform's own checks still apply.",
      reason: 'required',
    });
  });

  it('keeps the reason optional for turning a switch on and for automatic advance', () => {
    expect(switchChange('require_maker_checker_for_user_invites', true)).toMatchObject({
      title: 'Turn on maker-checker for user invitations?',
      confirmLabel: 'Turn on',
      reason: 'optional',
      done: 'Maker-checker for user invitations turned on',
    });
    expect(switchChange('business_date_auto_advance_enabled', true)).toMatchObject({
      title: 'Turn on automatic business date advance?',
      reason: 'optional',
    });
    expect(switchChange('business_date_auto_advance_enabled', false)).toMatchObject({
      title: 'Turn off automatic business date advance?',
      reason: 'optional',
    });
  });

  // Platform #379/#416 (ADR 0048): the opposite polarity to the other two maker-checker switches.
  it('reads the period-close switch as on only for the literal true', () => {
    const closes = (value: string | null) =>
      switchChecked({ key: 'require_maker_checker_for_period_close', value });
    expect(closes('true')).toBe(true);
    expect(closes('false')).toBe(false);
    expect(closes(null)).toBe(false);
    expect(closes('TRUE')).toBe(false);
    // The other two are on unless the stored value is the literal false.
    const invites = (value: string | null) =>
      switchChecked({ key: 'require_maker_checker_for_user_invites', value });
    expect(invites('true')).toBe(true);
    expect(invites(null)).toBe(true);
    expect(invites('false')).toBe(false);
    expect(switchChecked({ key: 'business_date_auto_advance_enabled', value: null })).toBe(false);
  });

  it('asks for a reason to turn the period-close switch off, and not to turn it on', () => {
    expect(switchChange('require_maker_checker_for_period_close', false)).toMatchObject({
      title: 'Turn off second-person approval to close a fiscal period?',
      reason: 'required',
    });
    expect(switchChange('require_maker_checker_for_period_close', true)).toMatchObject({
      title: 'Turn on second-person approval to close a fiscal period?',
      reason: 'optional',
    });
  });

  // TenantSettingCatalog @ d157449: `[A-Z0-9/-]{1,6}`, and 1 to 12.
  it.each([
    ['member_number_prefix', 'M/', true],
    ['member_number_prefix', 'AB-9/Z', true],
    ['member_number_prefix', 'ABCDEFG', false],
    ['member_number_prefix', 'ab', false],
    ['member_number_prefix', 'A B', false],
    ['member_number_padding', '1', true],
    ['member_number_padding', '12', true],
    ['member_number_padding', '0', false],
    ['member_number_padding', '13', false],
    ['member_number_padding', '6.5', false],
    ['member_number_padding', 'six', false],
    ['member_exited_retention_years', '7', true],
    ['member_exited_retention_years', '10', true],
    ['member_exited_retention_years', '100', true],
    ['member_exited_retention_years', '6', false],
    ['member_exited_retention_years', '101', false],
    ['member_exited_retention_years', '07', false],
    ['default_timezone', 'anything', true],
  ])('checks %s = %j before sending it (allowed: %s)', (key, value, allowed) => {
    expect(settingValueProblem(key, value) === null).toBe(allowed);
  });

  it('says what a member-number value may hold', () => {
    expect(settingValueProblem('member_number_prefix', 'ab')).toBe(
      "Use one to six capital letters, digits, '/' or '-'.",
    );
    expect(settingValueProblem('member_number_padding', '13')).toBe(
      'Enter a whole number from 1 to 12.',
    );
    expect(settingValueProblem('member_exited_retention_years', '6')).toBe(
      'Enter a whole number from 7 to 100.',
    );
  });

  it('says the branch code changes new member numbers only, and asks for no reason', () => {
    expect(switchChange('member_number_includes_branch_code', true)).toEqual({
      title: 'Turn on the branch code in member numbers?',
      description:
        "Each new member number will carry the code of the member's home branch. Existing numbers don't change.",
      confirmLabel: 'Turn on',
      reason: 'optional',
      done: 'The branch code in member numbers turned on',
    });
    expect(switchChange('member_number_includes_branch_code', false)).toMatchObject({
      description: "New member numbers won't carry the branch code. Existing numbers don't change.",
      reason: 'optional',
    });
    expect(switchChecked({ key: 'member_number_includes_branch_code', value: null })).toBe(false);
    expect(resetTurnsOff('member_number_includes_branch_code')).toBe(false);
  });

  it('has the notice of a changed phone number on unless it was stored off', () => {
    expect(switchChecked({ key: 'member_contact_change_notice_enabled', value: null })).toBe(true);
    expect(switchChecked({ key: 'member_contact_change_notice_enabled', value: 'false' })).toBe(
      false,
    );
    expect(switchChange('member_contact_change_notice_enabled', false)).toMatchObject({
      title: 'Turn off the notice of a changed phone number?',
      reason: 'optional',
      done: 'The notice of a changed phone number turned off',
    });
  });

  it('has the signed request to leave off unless it was stored on', () => {
    const key = 'member_exit_signed_request_required';
    expect(switchChecked({ key, value: null })).toBe(false);
    expect(switchChecked({ key, value: 'true' })).toBe(true);
    expect(switchChange(key, true)).toMatchObject({
      title: 'Turn on the signed request to leave?',
      reason: 'optional',
    });
    expect(resetTurnsOff(key)).toBe(false);
  });

  // Reset restores the catalogue default, so a default-off maker-checker switch ends off.
  it('treats Reset as turning a default-off maker-checker switch off, never the default-on ones', () => {
    expect(resetTurnsOff('require_maker_checker_for_period_close')).toBe(true);
    expect(resetTurnsOff('require_maker_checker_for_user_invites')).toBe(false);
    expect(resetTurnsOff('require_maker_checker_for_branch_creation')).toBe(false);
    // Default-off, but no control: automatic advance relaxes nothing.
    expect(resetTurnsOff('business_date_auto_advance_enabled')).toBe(false);
    expect(resetTurnsOff('default_timezone')).toBe(false);
    expect(resetWarning('require_maker_checker_for_period_close')).toContain(
      'Resetting turns this control off.',
    );
    expect(resetWarning('require_maker_checker_for_user_invites')).toBeNull();
  });
});
