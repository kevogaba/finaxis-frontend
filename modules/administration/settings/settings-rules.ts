import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { shortId } from '@/lib/format';
import type { TenantSetting } from './settings-contract';

/** The platform's groups (TenantSettingCatalog), in page order; the list itself is sorted by key. */
export const SETTING_GROUP_ORDER = [
  'General',
  'Business date',
  'Audit',
  'Approvals',
  'Members',
  'Payments',
] as const;

/** The page's tabs of settings (owner decision, 2026-12-26). */
export type SettingsSection = 'general' | 'approvals' | 'members' | 'payments';

export const SETTINGS_TABS: readonly { href: string; label: string }[] = [
  { href: '/admin/settings', label: 'General' },
  { href: '/admin/settings/approvals', label: 'Approvals' },
  { href: '/admin/settings/members', label: 'Members' },
  { href: '/admin/settings/payments', label: 'Payments' },
];

/** The groups with a tab of their own. A large group the platform adds later gets one here. */
const TAB_OF_GROUP: Record<string, SettingsSection> = {
  Approvals: 'approvals',
  Members: 'members',
  Payments: 'payments',
};

/** One tab's settings. General takes what no other tab does, so a new group is never hidden. */
export function settingsOf(
  section: SettingsSection,
  settings: readonly TenantSetting[],
): TenantSetting[] {
  return settings.filter(({ group }) => (TAB_OF_GROUP[group ?? ''] ?? 'general') === section);
}

/** The ordinary settings this page changes: base_currency mirrors the organisation's currency and the
 * retention period is the platform's (both refused here with 422 or 403). A second-person check is not
 * one: it goes off only by a request (`isGuardedSwitch`). */
export const EDITABLE_KEYS = [
  'default_timezone',
  'business_date_auto_advance_enabled',
  'member_consent_wording_processing',
  'member_consent_wording_marketing',
  'member_consent_wording_credit_bureau',
  'member_number_prefix',
  'member_number_padding',
  'member_number_includes_branch_code',
  'member_exited_retention_years',
  'member_contact_change_notice_enabled',
  'member_fee_mapping_set_id',
  'member_exit_signed_request_required',
  'payments_mapping_set_id',
  'cash_denominations',
  'payments_through_receipts',
] as const;
export type EditableKey = (typeof EDITABLE_KEYS)[number];

/** The approved mapping set an entrance fee is posted with (platform #544). It stores an id, so it is
 * chosen by name, by who can read the sets. */
export const FEE_MAPPING_KEY = 'member_fee_mapping_set_id';
/** The one tills and money held for members are posted with (platform #570 and #573). */
export const PAYMENTS_MAPPING_KEY = 'payments_mapping_set_id';

/** The settings that store a mapping set's id, with what the set has to hold. */
const MAPPING_SET_KEYS: Readonly<Record<string, string>> = {
  [FEE_MAPPING_KEY]: 'An approved set with an account for Settlement and one for Fees.',
  [PAYMENTS_MAPPING_KEY]:
    'An approved set whose Clearing account is the one money received passes through.',
};
export const namesMappingSet = (key: string): boolean => key in MAPPING_SET_KEYS;
export const mappingSetHelp = (key: string): string | undefined => MAPPING_SET_KEYS[key];

/** The switch to receipts (platform #583). It goes on once, for good. */
export const RECEIPTS_ONLY_KEY = 'payments_through_receipts';

export interface MappingSetChoices {
  sets: readonly { id: string; code: string; name: string }[];
  truncated: boolean;
}

/** A stored mapping set by name, or its short id where it isn't one of the sets read. */
export function mappingSetLabel(value: string, choices: MappingSetChoices | null): string {
  const set = choices?.sets.find(({ id }) => id === value.toLowerCase());
  return set ? `${set.code} · ${set.name}` : shortId(value);
}

const WORDING = {
  field: 'Version',
  pattern: /^[A-Za-z0-9._-]{1,40}$/,
  problem: "Use one to 40 letters, digits, '.', '_' or '-'.",
};

/** The number and text settings an Edit dialog types, by key, with their field's name and the
 * catalogue's own rule (platform #532, ADR 0062 P7). */
export const TYPED_SETTINGS: Partial<
  Record<string, { field: string; pattern: RegExp; problem: string }>
> = {
  member_consent_wording_processing: WORDING,
  member_consent_wording_marketing: WORDING,
  member_consent_wording_credit_bureau: WORDING,
  member_number_prefix: {
    field: 'Prefix',
    pattern: /^[A-Z0-9/-]{1,6}$/,
    problem: "Use one to six capital letters, digits, '/' or '-'.",
  },
  member_number_padding: {
    field: 'Digits',
    pattern: /^([1-9]|1[0-2])$/,
    problem: 'Enter a whole number from 1 to 12.',
  },
  member_exited_retention_years: {
    field: 'Years',
    pattern: /^([7-9]|[1-9]\d|100)$/,
    problem: 'Enter a whole number from 7 to 100.',
  },
  cash_denominations: {
    field: 'Notes and coins',
    pattern: /^\d{1,9}(\.\d{1,3})?(, ?\d{1,9}(\.\d{1,3})?){0,29}$/,
    problem: 'List up to 30 values with a comma between them, such as 1000,500,200,100,50.',
  },
};

/** What is wrong with a typed value, or null: the platform's 422 names no rule. */
export function settingValueProblem(key: string, value: string): string | null {
  const rule = TYPED_SETTINGS[key];
  return !rule || rule.pattern.test(value) ? null : rule.problem;
}

export const AUTO_ADVANCE_KEY = 'business_date_auto_advance_enabled';

/** The switches that are on unless the stored value is the literal `false` (MakerCheckerPolicy, and
 * the notice of a changed phone number). The wire carries the default of every other one, so it reads
 * as on for `true` alone: closing a period (platform #416) starts off. */
const ON_UNLESS_FALSE: readonly string[] = [
  'require_maker_checker_for_user_invites',
  'require_maker_checker_for_branch_creation',
  'member_contact_change_notice_enabled',
];

/** Whether a BOOLEAN setting reads as on, by its own polarity. The wire carries the catalogue
 * default for an unset key, so a missing value is the only case the polarity decides. */
export function switchChecked(setting: Pick<TenantSetting, 'key' | 'value'>): boolean {
  return ON_UNLESS_FALSE.includes(setting.key)
    ? setting.value !== 'false'
    : setting.value === 'true';
}

export const BASE_CURRENCY_NOTE = "Set from the institution's currency. It can't be changed here.";
export const RETENTION_NOTE = 'Managed by the platform';
/** Storing `true` also needs `business_date.advance` (TenantSettingsService, #277). */
export const AUTO_ADVANCE_NEEDS_PERMISSION =
  'Turning on automatic advance needs permission to advance the business date.';
export const INVALID_VALUE = "This value isn't valid for this setting.";

export function isEditableKey(key: string): key is EditableKey {
  return EDITABLE_KEYS.some((editable) => editable === key);
}

export interface SettingGroup {
  group: string;
  settings: TenantSetting[];
}

/** The catalogue keys under their groups, in `SETTING_GROUP_ORDER` (a group the platform adds later
 * goes last). Keys outside the catalogue (`group` null) are left for "Other stored settings". */
export function groupSettings(settings: readonly TenantSetting[]): SettingGroup[] {
  const groups = new Map<string, TenantSetting[]>();
  for (const setting of settings) {
    if (setting.group !== null) {
      groups.set(setting.group, [...(groups.get(setting.group) ?? []), setting]);
    }
  }
  const rank = (group: string) => {
    const index = SETTING_GROUP_ORDER.findIndex((known) => known === group);
    return index === -1 ? SETTING_GROUP_ORDER.length : index;
  };
  return [...groups]
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([group, entries]) => ({ group, settings: entries }));
}

/** Under the label: the read-only keys' own note, otherwise the platform's description. */
export function settingNote(setting: TenantSetting): string | null {
  if (setting.key === 'base_currency') return BASE_CURRENCY_NOTE;
  if (setting.key === 'audit_retention_days') return RETENTION_NOTE;
  return setting.description;
}

const CURRENCY_NAMES = new Intl.DisplayNames(['en'], { type: 'currency' });

/** `KES · Kenyan Shilling`; the bare code when the runtime has no name for it. */
export function currencyLabel(code: string): string {
  try {
    const name = CURRENCY_NAMES.of(code);
    return name && name !== code ? `${code} · ${name}` : code;
  } catch {
    // RangeError: not a well-formed ISO 4217 code.
    return code;
  }
}

/** A value line (the switches render their own On/Off; a redacted one shows this, Hidden). */
export function settingValueLabel(setting: TenantSetting): string {
  if (setting.redacted) return 'Hidden';
  const { value } = setting;
  if (value === null) return 'Not set';
  if (setting.valueType === 'CURRENCY') return currencyLabel(value);
  if (setting.key === 'audit_retention_days') return `${value} days`;
  if (setting.key === 'member_exited_retention_years') return `${value} years`;
  if (setting.key === 'member_number_padding')
    return `${value} ${value === '1' ? 'digit' : 'digits'}`;
  return value;
}

export interface AllowedSettingActions {
  /** Edit a value, or flip a switch. */
  edit: boolean;
  /** Only while a value is stored (`is_default` false). */
  reset: boolean;
  /** Why the switch can't be turned on here, shown beside it. */
  blocked: string | null;
}

/** TenantSettingsService checks `settings.update`, and the `settings.view` it implies, tenant-wide
 * (ADR 0030, BG-33). */
export function canUpdateSettings(holder: PermissionHolder): boolean {
  return canAllTenantWide(holder, withViews(['settings.update']));
}

/** The platform checks `settings.update` (and its view) tenant-wide, on an editable key only. A
 * masked value is never offered for changes: no editable key is sensitive today, but a redacted one
 * must not be overwritten or reset blind. */
export function settingActions(
  setting: TenantSetting,
  holder: PermissionHolder,
): AllowedSettingActions {
  const final = setting.key === RECEIPTS_ONLY_KEY && setting.value === 'true';
  const edit =
    !setting.redacted && !final && isEditableKey(setting.key) && canUpdateSettings(holder);
  const blocked =
    edit &&
    setting.key === AUTO_ADVANCE_KEY &&
    setting.value !== 'true' &&
    !canAllTenantWide(holder, withViews(['business_date.advance']))
      ? AUTO_ADVANCE_NEEDS_PERMISSION
      : null;
  return { edit, reset: edit && !setting.isDefault, blocked };
}

/** The confirmation a switch shows before it changes. */
export interface SwitchChange {
  title: string;
  description: string;
  confirmLabel: string;
  /** The toast once it changed. */
  done: string;
}

const SWITCHES: Record<string, { name: string; on: string; off: string }> = {
  [AUTO_ADVANCE_KEY]: {
    name: 'automatic business date advance',
    on: "The platform will advance an open business date one day at a time until it reaches today in the institution's time zone, once the platform operator has switched scheduled advances on.",
    off: 'The business date will advance only when someone advances it.',
  },
  member_number_includes_branch_code: {
    name: 'the branch code in member numbers',
    on: "Each new member number will carry the code of the member's home branch. Existing numbers don't change.",
    off: "New member numbers won't carry the branch code. Existing numbers don't change.",
  },
  member_contact_change_notice_enabled: {
    name: 'the notice of a changed phone number',
    on: 'A member whose phone number is changed will be told by SMS at the number they held before.',
    off: "A member won't be told when their phone number is changed, so a change they didn't ask for can go unnoticed.",
  },
  member_exit_signed_request_required: {
    name: 'the signed request to leave',
    on: "A member who asks to leave won't leave before their signed request is on record.",
    off: 'A member who asks to leave can leave without a signed request on record.',
  },
  // Never offered to go off (`settingActions`).
  [RECEIPTS_ONLY_KEY]: {
    name: 'payments through receipts only',
    on: "This can't be undone. From now on every payment for shares and every entrance fee is taken as a receipt: at a till, or into a bank account or float. An applicant's fee is held for them until they are admitted. Payments for shares can no longer be recorded under Shares.",
    off: '',
  },
};

/** What an ordinary switch asks before it changes, or null where it is not one. */
export function switchChange(key: string, on: boolean): SwitchChange | null {
  const copy = SWITCHES[key];
  if (!copy) return null;
  const direction = on ? 'on' : 'off';
  return {
    title: `Turn ${direction} ${copy.name}?`,
    description: on ? copy.on : copy.off,
    confirmLabel: `Turn ${direction}`,
    done: `${copy.name.charAt(0).toUpperCase()}${copy.name.slice(1)} turned ${direction}`,
  };
}
