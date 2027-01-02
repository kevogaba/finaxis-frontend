import {
  PLATFORM_ORGANISATION_ID,
  requireAuthority,
  requireContext,
  requirePermission,
  requirePlatformContext,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import {
  isIanaZone,
  objectBody,
  pageOf,
  problem,
  readBody,
  sendJson,
  stringField,
} from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeTenantSetting, RunState } from '../state.mts';

const BASE = '/api/v1/tenant/settings';
const MASK = '***REDACTED***';
const BASE_CURRENCY = 'base_currency';
const AUTO_ADVANCE = 'business_date_auto_advance_enabled';
/** Platform #379/#416 (ADR 0048): the opposite polarity, on only for a stored `true`. */
const PERIOD_CLOSE = 'require_maker_checker_for_period_close';
const PAYMENTS_SET = 'payments_mapping_set_id';
/** Platform #583 (`ReceiptsCutover`): turned on once, for good. */
const RECEIPTS_ONLY = 'payments_through_receipts';
const PLATFORM_SETTING_PERMISSION = 'tenant_setting.manage_platform';
/** TenantSettingCatalog.internalKeys: the platform's own rows, which reads treat as absent. */
const INTERNAL = new Set(['settings.operational']);

interface Definition {
  valueType: 'TIMEZONE' | 'CURRENCY' | 'BOOLEAN' | 'INT' | 'STRING';
  platformAdminOnly: boolean;
  defaultValue: string | null;
  label: string;
  description: string;
  group: string;
  /** The canonical value's rule: a STRING's pattern, an INT's bounds. */
  pattern?: RegExp;
  bounds?: readonly [number, number];
}

/** lifecycle/domain/TenantSettingCatalog.kt @ d157449, metadata verbatim. A Map, so `toString` is
 * never a key. */
const CATALOGUE = new Map<string, Definition>([
  [
    'default_timezone',
    {
      valueType: 'TIMEZONE',
      platformAdminOnly: false,
      defaultValue: null,
      label: 'Default time zone',
      description:
        "The time zone a new branch takes when it is created without one. Unset, a new branch takes the organisation's own time zone, which alone decides the business date.",
      group: 'General',
    },
  ],
  [
    BASE_CURRENCY,
    {
      valueType: 'CURRENCY',
      platformAdminOnly: false,
      defaultValue: null,
      label: 'Base currency',
      description:
        "The currency the ledger posts in. Read-only: it mirrors the organisation's base currency and cannot be changed here.",
      group: 'General',
    },
  ],
  [
    'require_maker_checker_for_user_invites',
    {
      valueType: 'BOOLEAN',
      platformAdminOnly: false,
      defaultValue: 'true',
      label: 'Require maker-checker for user invitations',
      description:
        'When on, the person who invited a member and the invited user cannot approve the membership. Turning it off lets them; each such approval is audited as high severity. The platform checker is never relaxed.',
      group: 'Approvals',
    },
  ],
  [
    'require_maker_checker_for_branch_creation',
    {
      valueType: 'BOOLEAN',
      platformAdminOnly: false,
      defaultValue: 'true',
      label: 'Require maker-checker for branch creation',
      description:
        'When on, the person who created a branch and anyone who amended it cannot approve it. Turning it off lets them; each such approval is audited as high severity. The platform checker is never relaxed.',
      group: 'Approvals',
    },
  ],
  [
    PERIOD_CLOSE,
    {
      valueType: 'BOOLEAN',
      platformAdminOnly: false,
      defaultValue: 'false',
      label: 'Require a second person to close a fiscal period',
      description:
        'When on, a fiscal period is closed only by approving a close request, and the person who asked cannot approve it. Off, a period may still be closed directly, unless a close request for it is waiting.',
      group: 'Approvals',
    },
  ],
  [
    AUTO_ADVANCE,
    {
      valueType: 'BOOLEAN',
      platformAdminOnly: false,
      defaultValue: 'false',
      label: 'Advance the business date automatically',
      description:
        "When true, the platform advances an open business date one day at a time until it reaches the organisation's local date, without a manual request, once the platform operator has switched scheduled advances on. Switching it on needs business_date.advance.",
      group: 'Business date',
    },
  ],
  [
    'audit_retention_days',
    {
      valueType: 'INT',
      platformAdminOnly: true,
      defaultValue: null,
      label: 'Audit retention (days)',
      description:
        'How many days audit events are kept. Unset keeps them for good. Once the platform operator turns the retention job on, routine successful events older than this are deleted; refused, failed and high-severity events are kept. At least 2555 days (seven years). Platform administrators only.',
      group: 'Audit',
      bounds: [2555, 36500],
    },
  ],
  [
    'member_contact_change_notice_enabled',
    {
      valueType: 'BOOLEAN',
      platformAdminOnly: false,
      defaultValue: 'true',
      label: 'Tell the old phone number about a change',
      description:
        'When on, a member whose phone number is changed is told by SMS at the number they held before.',
      group: 'Members',
    },
  ],
  [
    'member_fee_mapping_set_id',
    {
      valueType: 'STRING',
      platformAdminOnly: false,
      defaultValue: null,
      label: 'Entrance fee mapping set',
      description:
        'The id of the approved account mapping set the MEMBER_ENTRANCE_FEE posting rule resolves its account roles with. Unset, only a rule with fixed accounts can post the fee.',
      group: 'Members',
      pattern: /^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/,
    },
  ],
  [
    'member_exit_signed_request_required',
    {
      valueType: 'BOOLEAN',
      platformAdminOnly: false,
      defaultValue: 'false',
      label: 'Require a signed request to leave',
      description:
        "When on, a voluntary exit is completed only once the member's signed request is attached.",
      group: 'Members',
    },
  ],
  [
    'member_exited_retention_years',
    {
      valueType: 'INT',
      platformAdminOnly: false,
      defaultValue: null,
      label: 'Former member data retention (years)',
      description:
        'How many years after a member leaves their personal data is kept before an approved erasure may remove it, at least seven. Unset, a former member cannot be erased.',
      group: 'Members',
      bounds: [7, 100],
    },
  ],
  [
    'member_number_prefix',
    {
      valueType: 'STRING',
      platformAdminOnly: false,
      defaultValue: null,
      label: 'Member number prefix',
      description:
        "Up to six capital letters, digits, '/' or '-' written before every new member number. Unset, there is none. Existing numbers do not change.",
      group: 'Members',
      pattern: /^[A-Z0-9/-]{1,6}$/,
    },
  ],
  ...(
    [
      ['processing', 'Consent wording: processing', 'holding and processing their data'],
      ['marketing', 'Consent wording: marketing', 'marketing messages'],
      [
        'credit_bureau',
        'Consent wording: credit bureau',
        'sharing their data with a credit reference bureau',
      ],
    ] as const
  ).map(([purpose, label, use]): [string, Definition] => [
    `member_consent_wording_${purpose}`,
    {
      valueType: 'STRING',
      platformAdminOnly: false,
      defaultValue: null,
      label,
      description: `The version of the wording members read when they consent to ${use}: 1 to 40 letters, digits, '.', '_' or '-'. An officer is offered it when recording a consent. Unset, they type the version from the form.`,
      group: 'Members',
      pattern: /^[A-Za-z0-9._-]{1,40}$/,
    },
  ]),
  [
    'member_number_padding',
    {
      valueType: 'INT',
      platformAdminOnly: false,
      defaultValue: '6',
      label: 'Member number digits',
      description: 'New member numbers are padded with zeros to this many digits, from 1 to 12.',
      group: 'Members',
      bounds: [1, 12],
    },
  ],
  [
    'member_number_includes_branch_code',
    {
      valueType: 'BOOLEAN',
      platformAdminOnly: false,
      defaultValue: 'false',
      label: 'Include the branch code in member numbers',
      description:
        "When on, a new member number carries the code of the member's home branch and a hyphen before the digits.",
      group: 'Members',
    },
  ],
  [
    PAYMENTS_SET,
    {
      valueType: 'STRING',
      platformAdminOnly: false,
      defaultValue: null,
      label: 'Payments mapping set',
      description:
        'The id of the approved account mapping set the posting rules of tills and of money held for members resolve their account roles with. Unset, cash cannot be moved.',
      group: 'Payments',
      pattern: /^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/,
    },
  ],
  [
    'cash_denominations',
    {
      valueType: 'STRING',
      platformAdminOnly: false,
      defaultValue: null,
      label: 'Notes and coins',
      description:
        'The notes and coins a till is counted in, separated by commas, such as 1000,500,200,100,50. Unset, any value of the currency is accepted.',
      group: 'Payments',
      pattern: /^\d{1,9}(\.\d{1,3})?(, ?\d{1,9}(\.\d{1,3})?){0,29}$/,
    },
  ],
  [
    RECEIPTS_ONLY,
    {
      valueType: 'BOOLEAN',
      platformAdminOnly: false,
      defaultValue: 'false',
      label: 'Payments through receipts only',
      description:
        'When on, shares and the entrance fee are paid through receipts only. It is refused until every product takes its money from the receipts clearing account, and cannot be turned off again.',
      group: 'Payments',
    },
  ],
]);

/** The three older switches, which #834 moved to the same rule. */
const OLDER_SWITCHES = [
  'require_maker_checker_for_user_invites',
  'require_maker_checker_for_branch_creation',
  PERIOD_CLOSE,
] as const;
/** Each flow's own switch (ADR 0066, `MakerCheckerSwitch`): the catalogue adds them in one shape. */
const GUARDED_SWITCHES = [
  [
    'require_maker_checker_for_bylaws',
    'Require a second person to approve by-laws',
    'When on, whoever proposed a by-law version cannot approve or reject it.',
  ],
  [
    'require_maker_checker_for_employers',
    'Require a second person to approve employer changes',
    'When on, whoever proposed registering, changing, deactivating or reactivating an employer cannot approve or reject it.',
  ],
  [
    'require_maker_checker_for_identity_verification',
    "Require a second person to verify an applicant's identity",
    'When on, whoever captured or submitted an application cannot verify its identity numbers or complete the checks.',
  ],
  [
    'require_maker_checker_for_member_applications',
    'Require a second person to decide on and admit an applicant',
    'When on, whoever captured or submitted an application cannot return, reject, approve or admit it.',
  ],
  [
    'require_maker_checker_for_member_changes',
    'Require a second person to approve changes to a member',
    "When on, whoever proposed a change to an admitted member cannot approve or reject it. SASRA 12.a asks for two people on every change to a member's details: turn this off only if your regulator allows it.",
  ],
  [
    'require_maker_checker_for_kyc_reviews',
    'Require a second person to approve a KYC review',
    'When on, whoever submitted a KYC review cannot approve it or send it back.',
  ],
  [
    'require_maker_checker_for_checkoff_shortfalls',
    "Require a second person to approve who an employer's payment leaves unpaid",
    'When on, the person who marked who stays unpaid because an employer paid less than its file says cannot approve it.',
  ],
  [
    'require_maker_checker_for_end_of_day_overrides',
    'Require a second person to authorise ending an unsettled day',
    'When on, whoever asked to end a day whose checks fail cannot authorise it, and whoever authorised it cannot be the one who ends the day.',
  ],
  [
    'require_maker_checker_for_guarantor_forms',
    'Second person for guarantor forms',
    'A signed guarantor form counts only once someone else confirms it.',
  ],
  [
    'require_maker_checker_for_member_exit_cancellation',
    'Require a second person to cancel an exit that has taken effect',
    "When on, whoever asked to cancel a member's exit on or after its effective date cannot approve or reject that cancellation.",
  ],
  [
    'require_maker_checker_for_member_exit_completion',
    "Require a second person to complete a member's exit",
    "When on, whoever recorded a member's exit or its evidence cannot complete it.",
  ],
  [
    'require_maker_checker_for_member_import',
    'Require a second person to decide on a member import',
    'When on, whoever uploaded a legacy member file cannot approve or reject it.',
  ],
  [
    'require_maker_checker_for_member_import_verification',
    'Require a second person to verify imported members',
    'When on, whoever uploaded or approved a legacy member import cannot verify the identity numbers of the members it brought in.',
  ],
  [
    'require_maker_checker_for_member_status',
    "Require a second person to change a member's status",
    'When on, whoever asked to suspend, lift or reactivate a member cannot approve or reject it.',
  ],
  [
    'require_maker_checker_for_dividends',
    'Require a second person to approve a dividend',
    'When on, a person who declared or submitted a dividend cannot approve or reverse it. When off, they may approve it if they hold the approval permission, and the approval is audited as high severity.',
  ],
  [
    'require_maker_checker_for_settlement_accounts',
    'Require a second person to approve a settlement account',
    'When on, the person who proposed a settlement account cannot approve it. When off, they may if they hold the approval permission, and the approval is audited as high severity.',
  ],
  [
    'require_maker_checker_for_deposit_accounts',
    'Require maker-checker for freezing and releasing deposit accounts',
    'When on, the person who asked to freeze or release a deposit or savings account cannot approve it. Turning it off lets them, if they may approve; each such approval is audited as high severity, and SASRA expects a second person.',
  ],
  [
    'require_maker_checker_for_deposit_holds',
    'Require maker-checker for legal holds on deposits',
    "When on, the person who asked to hold a member's deposits under a legal order, or to end such a hold, cannot approve it. Turning it off lets them, if they may approve; each such approval is audited as high severity, and SASRA expects a second person.",
  ],
  [
    'require_maker_checker_for_deposit_interest',
    'Require maker-checker for the yearly interest on member deposits',
    'When on, the person who declared the interest cannot approve it. Turning it off lets them, if they may approve; each such approval is audited as high severity, and SASRA expects a second person.',
  ],
  [
    'require_maker_checker_for_deposit_products',
    'Require maker-checker for deposit and savings products',
    "When on, the person who proposed a deposit or savings product's terms cannot approve them. Turning it off lets them, if they may approve; each such approval is audited as high severity, and SASRA expects a second person.",
  ],
  [
    'require_maker_checker_for_share_products',
    'Require maker-checker for share products',
    "When on, the person who proposed a share product's terms cannot approve them. Turning it off lets them, if they may approve; each such approval is audited as high severity.",
  ],
  [
    'require_maker_checker_for_share_offsets',
    'Require a second person to approve a share offset',
    "When on, the person who asked to pay a loan with a member's shares cannot approve it. When off, they may if they hold the approval permission, and the approval is audited as high severity.",
  ],
  [
    'require_maker_checker_for_share_reversals',
    'Require a second person to reverse a share movement',
    'When on, a reversal is a request that a second person approves. When off, one person who may reverse does it at once, audited as high severity. Either way the person who posted the movement cannot reverse it.',
  ],
  [
    'require_maker_checker_for_share_transfers',
    'Require a second person to approve a share transfer',
    "When on, the person who asked for a transfer cannot approve it. When off, they may if they hold the approval permission, and the approval is audited as high severity. Either way the approval names the committee's minute.",
  ],
  [
    'require_maker_checker_for_cash_transfers',
    'Require a second person to approve a cash transfer',
    'When on, the person who asked to move cash between tills and the vault cannot approve it. When off, they may if they hold the approval permission, and the approval is audited as high severity.',
  ],
  [
    'require_maker_checker_for_suspense_resolutions',
    'Require a second person to settle unidentified money',
    'When on, the person who says whose unidentified money it is, or that it was sent back, cannot approve that. When off, they may if they hold the approval permission, and the approval is audited as high severity.',
  ],
  [
    'require_maker_checker_for_teller_limits',
    "Require a second person for cash above a teller's limit",
    "When on, cash above a teller's own limit is approved by another person whose limit covers it. When off, a teller who holds the approval permission may approve their own, and the approval is audited as high severity. Turning it off departs from the separation of duties that SASRA guideline 12.a asks for.",
  ],
  [
    'require_maker_checker_for_member_payout_accounts',
    'Require a second person to approve where a member is paid',
    'When on, the person who proposed the bank or mobile-money account of a member cannot approve it. When off, they may if they hold the approval permission, and the approval is audited as high severity.',
  ],
  [
    'require_maker_checker_for_payout_batches',
    'Require a second person to approve a payout batch',
    'When on, the person who prepared a batch of payouts cannot approve it. When off, they may if they hold the approval permission, and the approval is audited as high severity.',
  ],
  [
    'require_maker_checker_for_payment_exceptions',
    'Require an independent person to settle payment exceptions',
    "When on, nobody who had a part in a payment, or posted to the account since it was last reconciled, settles a difference between its statement and the books. When off, they may if they hold the permission, and it is audited as high severity. Turning it off departs from SASRA's rule that whoever reconciles an account is independent of its transactions.",
  ],
  [
    'require_maker_checker_for_receipt_reversals',
    'Require a second person to undo a receipt',
    'When on, the person who asked to undo a receipt cannot approve it. When off, they may if they hold the approval permission, and the approval is audited as high severity. Nobody ever undoes a receipt they recorded themselves.',
  ],
  [
    'require_maker_checker_for_till_variances',
    "Require a second person for a till's excess or shortage",
    'When on, a person cannot approve the excess or shortage of the till they hold. When off, they may if they supervise tills, and the approval is audited as high severity.',
  ],
  [
    'require_maker_checker_for_deposit_offsets',
    'Require maker-checker for paying loans from deposits',
    "When on, the person who asked for a loan to be paid from a member's deposits or savings cannot approve it. Turning it off lets them, if they may approve; each such approval is audited as high severity, and departs from SASRA circular 2.d, which asks for the officers who approved each offset.",
  ],
  [
    'require_maker_checker_for_unclaimed_assets',
    'Require maker-checker for unclaimed savings',
    'When on, the person who proposed that unclaimed savings go to the authority or to the reserve cannot approve it. Turning it off lets them, if they may approve; each such approval is audited as high severity, and SASRA expects a second person.',
  ],
  [
    'require_maker_checker_for_loan_policies',
    'Require maker-checker for loan approval policies',
    'When on, the person who proposed who approves which loans cannot approve it. Turning it off lets them, if they may approve; each such approval is audited as high severity, and SASRA expects a second person.',
  ],
  [
    'require_maker_checker_for_loan_products',
    'Require maker-checker for loan products',
    'When on, the person who proposed the terms of a loan product cannot approve them. Turning it off lets them, if they may approve; each such approval is audited as high severity, and SASRA expects a second person.',
  ],
  [
    'require_maker_checker_for_loan_insiders',
    'Require maker-checker for the insider register',
    'When on, the person who proposed an entry of the insider register, or its end, cannot approve it. Turning it off lets them, if they may approve; each such approval is audited as high severity. The register decides which loans need the board, so SASRA expects a second person.',
  ],
  [
    'require_maker_checker_for_core_capital',
    'Require maker-checker for core capital figures',
    'When on, the person who stated the core capital cannot approve it. Turning it off lets them, if they may approve; each such approval is audited as high severity. The figure limits what one member may borrow, so SASRA expects a second person.',
  ],
  [
    'require_maker_checker_for_loan_waivers',
    'Require maker-checker for loan waivers',
    'When on, the person who asked to waive a penalty, a charge or interest of a loan cannot approve it. Turning it off lets them, if they may approve and have a limit for it; each such approval is audited as high severity. A waiver is income the society gives up, so SASRA expects a second person.',
  ],
] as const;
for (const [key, label, description] of GUARDED_SWITCHES) {
  CATALOGUE.set(key, {
    valueType: 'BOOLEAN',
    platformAdminOnly: false,
    defaultValue: 'true',
    label,
    description,
    group: 'Approvals',
  });
}
export type GuardedSwitch = (typeof GUARDED_SWITCHES)[number][0] | (typeof OLDER_SWITCHES)[number];
/** Turned off only by an approved request (routes/switch-requests.mts); a change is audited HIGH. */
export const isGuardedSwitch = (key: string): key is GuardedSwitch =>
  [...OLDER_SWITCHES, ...GUARDED_SWITCHES.map(([guarded]) => guarded)].some(
    (guarded) => guarded === key,
  );

const needsApproval = () =>
  problem(
    409,
    'lifecycle.maker_checker_switch_needs_approval',
    'This maker-checker switch is turned off only by a switch request that a second person approves.',
  );

function tenantAccess(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  return access;
}

/** Stored rows the tenant can see: never the platform's internal ones. */
function rowsOf(context: RouteContext, access: AccessContext): FakeTenantSetting[] {
  return context.state.tenantSettings.filter(
    (row) => row.organisationId === access.organisation.id && !INTERNAL.has(row.key),
  );
}

const rowOf = (context: RouteContext, access: AccessContext, key: string) =>
  rowsOf(context, access).find((row) => row.key === key);

/**
 * TenantSettingsService.view plus list's masking. `base_currency` answers from the organisation's
 * column, so it is never a default. A tenant context never holds the PLATFORM organisation's
 * `tenant_setting.manage_platform`, so a stored platform-only value is masked; an unset one is null.
 */
function toWire(access: AccessContext, key: string, row: FakeTenantSetting | undefined) {
  const definition = CATALOGUE.get(key);
  const raw = key === BASE_CURRENCY ? access.organisation.baseCurrencyCode : (row?.value ?? null);
  const value = raw ?? definition?.defaultValue ?? null;
  const sensitive = row?.sensitive ?? false;
  const platformAdminOnly = definition?.platformAdminOnly ?? false;
  return {
    key,
    value: value !== null && (platformAdminOnly || sensitive) ? MASK : value,
    value_type: definition?.valueType ?? row?.valueType ?? 'STRING',
    sensitive,
    platform_admin_only: platformAdminOnly,
    is_default: raw === null,
    label: definition?.label ?? null,
    description: definition?.description ?? null,
    group: definition?.group ?? null,
  };
}

/** On unless the tenant stored the literal `false`; closing a period, only for a stored `true`. */
export function makerCheckerRequired(
  state: RunState,
  organisationId: string,
  key: GuardedSwitch,
): boolean {
  const row = state.tenantSettings.find(
    (candidate) => candidate.organisationId === organisationId && candidate.key === key,
  );
  return key === PERIOD_CLOSE ? row?.value === 'true' : row?.value !== 'false';
}

const stored = (state: RunState, organisationId: string, key: string) =>
  state.tenantSettings.find((row) => row.organisationId === organisationId && row.key === key)
    ?.value;

/** `ReceiptsOnly`: whether every payment has to come through a receipt. */
export const receiptsOnly = (state: RunState, organisationId: string): boolean =>
  stored(state, organisationId, RECEIPTS_ONLY) === 'true';

/** `ReceiptsCutover.require`: never off again, and on only once every product is ready. */
function requireCutover({ state }: RouteContext, access: AccessContext, value: string | null) {
  const { id } = access.organisation;
  const on = receiptsOnly(state, id);
  if (on && value !== 'true') {
    throw problem(
      409,
      'lifecycle.payments_through_receipts_is_final',
      'Payments through receipts cannot be turned off again.',
    );
  }
  if (on || value !== 'true') return;
  if (stored(state, id, PAYMENTS_SET) === undefined) {
    throw problem(409, 'payments.mapping_set_missing', 'The payments mapping set is not set.');
  }
  if (state.receiptsNotReady) {
    throw problem(
      409,
      'payments.cut_over_not_ready',
      'These events do not take money from the receipts clearing account: SHARE_CONTRIBUTION.',
    );
  }
}

/** The service's order: unknown key → 422, platform-only → 403, `settings.update` (and its view)
 * → 403, then `base_currency` → 422. (A non-ACTIVE organisation's 409 comes first on the platform,
 * but the context check refuses it here before any route runs.) */
function writable(access: AccessContext, key: string): Definition {
  const definition = CATALOGUE.get(key);
  if (!definition) {
    throw problem(422, 'invalid_operation', 'Unknown tenant setting key.');
  }
  if (definition.platformAdminOnly) {
    throw problem(403, 'forbidden', 'Missing permission: tenant_setting.manage_platform.');
  }
  requirePermission(access, 'settings.update');
  if (key === BASE_CURRENCY) {
    throw problem(
      422,
      'invalid_operation',
      "base_currency is derived from the organisation's base currency and cannot be changed here.",
    );
  }
  return definition;
}

const invalidValue = () =>
  problem(422, 'invalid_operation', 'The value is not valid for this setting.');

/** TenantSettingCatalog.canonicalize for the keys a tenant or the platform may write. */
function canonical(definition: Definition, raw: string): string {
  const value = raw.trim();
  if (definition.valueType === 'BOOLEAN') {
    const lower = value.toLowerCase();
    if (lower !== 'true' && lower !== 'false') throw invalidValue();
    return lower;
  }
  if (definition.valueType === 'INT') {
    const [minimum, maximum] = definition.bounds ?? [0, 2147483647];
    if (!/^\+?\d+$/.test(value) || Number(value) < minimum || Number(value) > maximum) {
      throw invalidValue();
    }
    return String(Number(value)); // toIntOrNull accepts a leading +
  }
  if (definition.valueType === 'STRING') {
    if (definition.pattern && !definition.pattern.test(value)) throw invalidValue();
    return value;
  }
  if (!isIanaZone(value)) throw invalidValue();
  return value;
}

function audit(
  context: RouteContext,
  access: AccessContext,
  key: string,
  before: string | null,
  after: string | null,
  reason: string | null,
  // A platform write lands in the institution's log, with no branch (recordSettingsChange).
  onTenant?: string,
): void {
  recordAuditEvent(context.state, access, {
    ...(onTenant === undefined ? {} : { organisationId: onTenant, branchId: null }),
    entityType: 'ORGANISATION_SETTING',
    entityId: key,
    action: 'settings.update',
    reason,
    severity: isGuardedSwitch(key) ? 'HIGH' : 'INFO',
    beforeJson: JSON.stringify({ [key]: before }),
    afterJson: JSON.stringify({ [key]: after }),
  });
}

export const settingsRoutes: Route[] = [
  route('GET', BASE, (context) => {
    const access = tenantAccess(context);
    requirePermission(access, 'settings.view');
    const rows = rowsOf(context, access);
    // Catalogue keys plus stored extras, sorted by key like the service.
    const keys = [...new Set([...CATALOGUE.keys(), ...rows.map((row) => row.key)])].sort();
    const items = keys.map((key) =>
      toWire(
        access,
        key,
        rows.find((row) => row.key === key),
      ),
    );
    sendJson(context.res, 200, pageOf(items, context.query));
  }),

  // TenantSettingsService.get: each key's own permission before the stored row is read (a
  // platform-only key needs the platform permission a tenant context never holds), then 422 for a
  // key neither in the catalogue nor stored. Sensitive values are masked; nothing stored here is.
  route('GET', `${BASE}/:key`, (context) => {
    const access = tenantAccess(context);
    const key = context.params.key ?? '';
    if (CATALOGUE.get(key)?.platformAdminOnly) {
      throw problem(403, 'forbidden', 'Missing permission: tenant_setting.manage_platform.');
    }
    requirePermission(access, 'settings.view');
    const row = rowOf(context, access, key);
    if (!CATALOGUE.has(key) && !row) {
      throw problem(422, 'invalid_operation', 'Unknown tenant setting key.');
    }
    sendJson(context.res, 200, toWire(access, key, row));
  }),

  route('PUT', `${BASE}/:key`, async (context) => {
    const access = tenantAccess(context);
    const key = context.params.key ?? '';
    const body = objectBody(await readBody(context.req), ['value', 'reason']);
    const raw = stringField(body, 'value', { required: true }) ?? '';
    const reason = stringField(body, 'reason', { required: false });
    if (raw.trim() === '') {
      throw problem(400, 'validation_failed', 'Validation failed.', [
        { field: 'value', code: 'NotBlank', message: 'must not be blank' },
      ]);
    }
    const definition = writable(access, key);
    const value = canonical(definition, raw);
    if (
      isGuardedSwitch(key) &&
      value === 'false' &&
      makerCheckerRequired(context.state, access.organisation.id, key)
    ) {
      throw needsApproval();
    }
    // Storing `true` hands the advance to the platform, so it needs the caller's own authority.
    if (key === AUTO_ADVANCE && value === 'true')
      requirePermission(access, 'business_date.advance');
    sendIdempotent(context, body, () => {
      if (key === RECEIPTS_ONLY) requireCutover(context, access, value);
      const row = rowOf(context, access, key);
      audit(context, access, key, row?.value ?? null, value, reason);
      if (row) {
        row.value = value;
      } else {
        context.state.tenantSettings.push({
          organisationId: access.organisation.id,
          key,
          value,
          valueType: definition.valueType,
          sensitive: false,
        });
      }
      return toWire(access, key, rowOf(context, access, key));
    });
  }),

  route('DELETE', `${BASE}/:key`, async (context) => {
    const access = tenantAccess(context);
    const key = context.params.key ?? '';
    // The body is optional (contract §D); an absent one fingerprints like `{}`.
    const body = objectBody((await readBody(context.req)) ?? {}, ['reason']);
    const reason = stringField(body, 'reason', { required: false });
    writable(access, key);
    // Removing a stored `true` turns off a switch that is off by default.
    if (
      key === PERIOD_CLOSE &&
      makerCheckerRequired(context.state, access.organisation.id, PERIOD_CLOSE)
    ) {
      throw needsApproval();
    }
    sendIdempotent(
      context,
      body,
      () => {
        if (key === RECEIPTS_ONLY) requireCutover(context, access, null);
        // 204 even when nothing was stored, with no audit row (TenantSettingsService.deactivate).
        const row = rowOf(context, access, key);
        if (row) {
          audit(context, access, key, row.value, null, reason);
          context.state.tenantSettings = context.state.tenantSettings.filter(
            (candidate) => candidate !== row,
          );
        }
        return null;
      },
      204,
    );
  }),
];

/** `MakerCheckerSwitchStateController`: every active member may read which checks are on. */
export const switchStateRoutes: Route[] = [
  route('GET', '/api/v1/tenant/maker-checker-switches', (context) => {
    const access = tenantAccess(context);
    const keys: GuardedSwitch[] = [...OLDER_SWITCHES, ...GUARDED_SWITCHES.map(([key]) => key)];
    sendJson(context.res, 200, {
      switches: keys.toSorted().map((setting) => ({
        setting,
        second_person_required: makerCheckerRequired(
          context.state,
          access.organisation.id,
          setting,
        ),
      })),
    });
  }),
];

// ---- The platform's own routes (PlatformTenantSettingsController, #273) ----

const PLATFORM_BASE = '/api/v1/platform/tenants/:tenant_id/settings';

/** The class-level `@PreAuthorize` (the selected platform context's authorities, unnamed), then
 * `requirePlatformAdministrator`'s named check, before anything about the tenant is read. */
function platformAccess(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requirePlatformContext(access);
  requireAuthority(access, [PLATFORM_SETTING_PERMISSION]);
  requirePermission(access, PLATFORM_SETTING_PERMISSION);
  return access;
}

/** `requireNotPlatformOrganisation`, then the lookup: unknown → 404. */
function settingsTenant(context: RouteContext) {
  const id = context.params.tenant_id ?? '';
  if (id === PLATFORM_ORGANISATION_ID) {
    throw problem(
      409,
      'lifecycle.platform_organisation_protected',
      'The platform organisation cannot be changed here.',
    );
  }
  const tenant = context.state.organisations.find((candidate) => candidate.id === id);
  if (!tenant) throw problem(404, 'resource_not_found', 'Tenant not found.');
  return tenant;
}

/** `requireActive`: a tenant that is not ACTIVE is the generic 409. */
function activeSettingsTenant(context: RouteContext) {
  const tenant = settingsTenant(context);
  if (tenant.status !== 'ACTIVE') throw problem(409, 'conflict', 'The tenant is not active.');
  return tenant;
}

/** `TenantSettingCatalog.require`, then `authorize`: only a platform-only key is reachable here. */
function platformKey(key: string): Definition {
  const definition = CATALOGUE.get(key);
  if (!definition) throw problem(422, 'invalid_operation', 'Unknown tenant setting key.');
  if (!definition.platformAdminOnly) {
    throw problem(
      422,
      'invalid_operation',
      'Only platform-only settings can be managed on the platform route.',
    );
  }
  return definition;
}

/** `listAsPlatform`/`getAsPlatform`: raw values, never masked; `is_default` is true when unset. */
function platformWire(state: RunState, organisationId: string, key: string) {
  const definition = platformKey(key);
  const row = state.tenantSettings.find(
    (candidate) => candidate.organisationId === organisationId && candidate.key === key,
  );
  const value = row?.value ?? definition.defaultValue;
  return {
    key,
    value,
    value_type: definition.valueType,
    sensitive: false,
    platform_admin_only: true,
    is_default: row === undefined,
    label: definition.label,
    description: definition.description,
    group: definition.group,
  };
}

export const platformSettingsRoutes: Route[] = [
  route('GET', PLATFORM_BASE, (context) => {
    platformAccess(context);
    // requireValidPage runs before the tenant is looked at.
    pageOf([], context.query);
    const tenant = settingsTenant(context);
    const keys = [...CATALOGUE].filter(([, def]) => def.platformAdminOnly).map(([key]) => key);
    const items = keys.sort().map((key) => platformWire(context.state, tenant.id, key));
    sendJson(context.res, 200, pageOf(items, context.query));
  }),

  route('GET', `${PLATFORM_BASE}/:key`, (context) => {
    platformAccess(context);
    const tenant = settingsTenant(context);
    sendJson(context.res, 200, platformWire(context.state, tenant.id, context.params.key ?? ''));
  }),

  route('PUT', `${PLATFORM_BASE}/:key`, async (context) => {
    // The body binds and validates (400) before the class-level gate runs, as on the platform.
    const body = objectBody(await readBody(context.req), ['value', 'reason']);
    const raw = stringField(body, 'value', { required: true }) ?? '';
    const reason = stringField(body, 'reason', { required: false });
    if (raw.trim() === '') {
      throw problem(400, 'validation_failed', 'Validation failed.', [
        { field: 'value', code: 'NotBlank', message: 'must not be blank' },
      ]);
    }
    const access = platformAccess(context);
    const key = context.params.key ?? '';
    const tenant = activeSettingsTenant(context);
    const definition = platformKey(key);
    const value = canonical(definition, raw);
    sendIdempotent(context, body, () => {
      const row = context.state.tenantSettings.find(
        (candidate) => candidate.organisationId === tenant.id && candidate.key === key,
      );
      audit(context, access, key, row?.value ?? null, value, reason, tenant.id);
      if (row) {
        row.value = value;
      } else {
        context.state.tenantSettings.push({
          organisationId: tenant.id,
          key,
          value,
          valueType: definition.valueType,
          sensitive: false,
        });
      }
      return platformWire(context.state, tenant.id, key);
    });
  }),

  route('DELETE', `${PLATFORM_BASE}/:key`, async (context) => {
    const body = objectBody((await readBody(context.req)) ?? {}, ['reason']);
    const reason = stringField(body, 'reason', { required: false });
    const access = platformAccess(context);
    const key = context.params.key ?? '';
    const tenant = activeSettingsTenant(context);
    platformKey(key);
    sendIdempotent(
      context,
      body,
      () => {
        // 204 even when nothing was stored, with no audit row (TenantSettingsService.deactivate).
        const row = context.state.tenantSettings.find(
          (candidate) => candidate.organisationId === tenant.id && candidate.key === key,
        );
        if (row) {
          audit(context, access, key, row.value, null, reason, tenant.id);
          context.state.tenantSettings = context.state.tenantSettings.filter(
            (candidate) => candidate !== row,
          );
        }
        return null;
      },
      204,
    );
  }),
];
