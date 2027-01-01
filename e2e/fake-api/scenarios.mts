import { applicationIdOf, seededApplication } from './loan-application-seed.mts';
import { loanIdOf, loanMovement, loanPayoutId, planLines, seededLoan } from './loan-seed.mts';
import type { SeededLoan } from './loan-seed.mts';
import { numberSeededStaff } from './staff-number.mts';
import type {
  FakeLendingDecision,
  FakeLoan,
  FakeLoanApplication,
  FakeLoanInsider,
  FakeLoanWaiver,
  FakeLoanPolicy,
  FakeCoreCapital,
  FakeLoanProductVersion,
  FakeDataKey,
  FakeBusinessCalendarClosure,
  FakeConfigurationChange,
  FakeMarketHoliday,
  FakeAuditEvent,
  FakeBranch,
  FakeBranchAssignment,
  FakeBusinessDateEvent,
  FakeAdoption,
  FakeAuthorityLimit,
  FakeBylawVersion,
  FakeAppropriation,
  FakeDividend,
  FakeSavingsWithdrawal,
  FakeDepositOffset,
  FakeDepositRefund,
  FakeUnclaimedCase,
  FakeShareAccount,
  FakeShareMovement,
  FakeShareTransfer,
  FakeDepositAccount,
  FakeDepositHold,
  FakeDepositMovement,
  FakeDepositOpeningLine,
  FakeLoanOpeningLine,
  FakeDepositProduct,
  FakeDepositProductType,
  FakeDepositProductVersion,
  FakeDepositRequest,
  FakeDepositTerm,
  FakeInterestDay,
  FakeInterestDeclaration,
  FakeStandingInstruction,
  FakeShareProductVersion,
  FakeMessageTemplate,
  FakeBalanceWatchThreshold,
  FakeReportingLine,
  FakeDataRequest,
  FakeDayOverride,
  FakeEmployer,
  FakeFileLayout,
  FakeFileProfile,
  FakeSettlementAccount,
  FakeDifference,
  FakeSuspenseClaim,
  FakeStatement,
  FakeStatementLine,
  FakeCashTransfer,
  FakeCheckoffCycle,
  FakeCheckoffLine,
  FakeRemittance,
  FakeRemittanceLine,
  FakeCheque,
  FakeTellerApproval,
  FakePaymentFile,
  FakePayout,
  FakePayoutAccount,
  FakeUndoRequest,
  FakeTill,
  FakeObligation,
  FakeReceipt,
  FakeReceiptPart,
  FakeTillMovement,
  FakeTillSession,
  FakeTreasuryTransfer,
  FakeExchangeRate,
  FakeExchangeRateTolerance,
  FakeChangeSide,
  FakeKycReview,
  FakeMember,
  FakeMemberChange,
  FakeMemberIdentifier,
  FakeMembership,
  FakeOrganisation,
  FakeRole,
  FakeRoleAssignment,
  FakeTenantSetting,
  FakeUser,
  RunState,
} from './state.mts';
import type { FakeLoanTerms } from './loan-terms.mts';
import { sideOf } from './member-change-side.mts';

export const IDS = {
  platformOrganisation: '00000000-0000-0000-0000-000000000000',
  greenfield: '11111111-1111-4111-8111-111111111111',
  headOffice: '22222222-2222-4222-8222-222222222222',
  greenfieldMembership: '33333333-3333-4333-8333-333333333333',
  westlands: '44444444-4444-4444-8444-444444444444',
  jane: '55555555-5555-4555-8555-555555555555',
  tenantAdminRole: '66666666-6666-4666-8666-666666666666',
  platformOperations: '77777777-7777-4777-8777-777777777777',
  platformMembership: '88888888-8888-4888-8888-888888888888',
  acme: '99999999-9999-4999-8999-999999999999',
  platformAdminRole: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  // #508: a second person of Greenfield, who decided and proposed some authority limits.
  checker: '5c5c5c5c-5c5c-4c5c-8c5c-5c5c5c5c5c5c',
} as const;

const CREATED = '2026-07-01T08:00:00Z';
const UPDATED = '2026-07-24T08:00:00Z';

export const TENANT_ADMIN_PERMISSIONS = [
  'iam.profile.read',
  'auth.select_organisation',
  'auth.select_branch',
  'tenant.view',
  'user.view',
  'membership.view',
  'branch.view',
  'branch_assignment.view',
  'role.view',
  'role_assignment.view',
  'permission.view',
  'audit.view',
  // Seeded administrators hold it; the auditor role doesn't (V34).
  'audit.export',
  'settings.view',
  'business_date.view',
  'business_date.advance',
  'business_date.reopen',
  'cob.start',
  'cob.complete',
  'settings.update',
  // V65 (#512): the seeded administrators hold it; no non-admin bundle does.
  'regulatory_policy.view',
  // Only the seeded administrators hold it (V39, #342): it lets them add to their own access.
  'user.assign_self',
  // V60 (#504): the seeded administrators hold it; no non-admin bundle does.
  'config_change.view',
  // V63 (#508): the seeded administrators hold the three; no non-admin bundle does.
  'authority_limit.view',
  'authority_limit.propose',
  'authority_limit.approve',
  // V62 (#507): the seeded administrators hold the three tenant codes; no non-admin bundle does.
  'business_calendar.view',
  'business_calendar.propose',
  'business_calendar.approve',
  // V77 (#534): the seeded administrators hold the three; no non-admin bundle does.
  'bylaw.view',
  'bylaw.propose',
  'bylaw.approve',
  // V76 (#532): the seeded administrators hold the three; no non-admin bundle does.
  'member.view',
  'member.capture',
  'member.approve',
  'member_change.approve',
  // V80 and V82: the seeded administrators hold these too.
  'notification_template.view',
  'notification_template.manage',
  'member_identity.verify',
  // V84, V86 and V87: and these.
  'employer.view',
  'employer.manage',
  'employer.approve',
  'member_consent.record',
  'data_subject_request.view',
  'data_subject_request.manage',
  'data_subject_request.approve',
  'member_document.view',
  // V92, V93, V96 and V97: and these.
  'maker_checker_switch.disable',
  'member_status.change',
  'member_status.approve',
  'member_exit.approve',
  'member.import',
  'member.import_approve',
];

export const PLATFORM_ADMIN_PERMISSIONS = [
  'iam.profile.read',
  'auth.select_organisation',
  'auth.select_branch',
  'tenant.view',
  'branch.view',
  'user.view',
  'audit.view',
  'tenant_setting.manage_platform',
];

const jane: FakeUser = {
  id: IDS.jane,
  username: 'jane.manager',
  email: 'backend.jane@greenfield.example',
  displayName: 'Backend Jane Manager',
  status: 'ACTIVE',
  keycloakSubject: 'e2e-keycloak-subject',
};

function organisation(
  id: string,
  code: string,
  displayName: string,
  overrides: Partial<FakeOrganisation> = {},
): FakeOrganisation {
  return {
    id,
    code,
    displayName,
    countryCode: 'KE',
    baseCurrencyCode: 'KES',
    timezone: 'Africa/Nairobi',
    status: 'ACTIVE',
    bootstrapStatus: 'COMPLETED',
    bootstrapFailureCode: null,
    createdAt: CREATED,
    updatedAt: UPDATED,
    ...overrides,
  };
}

function branch(
  id: string,
  organisationId: string,
  code: string,
  name: string,
  type: string,
): FakeBranch {
  return {
    id,
    organisationId,
    code,
    name,
    type,
    status: 'ACTIVE',
    timezone: 'Africa/Nairobi',
    parentBranchId: null,
    statusReason: null,
    createdAt: CREATED,
    updatedAt: UPDATED,
  };
}

function membership(id: string, organisationId: string, userId: string): FakeMembership {
  return {
    id,
    organisationId,
    userId,
    status: 'ACTIVE',
    type: 'ADMIN',
    primaryBranchId: null,
    createdAt: CREATED,
    updatedAt: UPDATED,
  };
}

function assignment(
  id: string,
  organisationId: string,
  userId: string,
  branchId: string,
  type: string,
  assignedAt = CREATED,
): FakeBranchAssignment {
  return { id, organisationId, userId, branchId, type, status: 'ACTIVE', assignedAt };
}

function role(
  id: string,
  organisationId: string,
  code: string,
  name: string,
  permissions: string[],
): FakeRole {
  return {
    id,
    organisationId,
    code,
    name,
    description: null,
    systemRole: true,
    status: 'ACTIVE',
    // Copy: callers pass shared module-level arrays (e.g. TENANT_ADMIN_PERMISSIONS) and later
    // layers mutate a role's permissions in place — every seed must own its own array.
    permissions: [...permissions],
    createdAt: CREATED,
    updatedAt: UPDATED,
  };
}

function tenantRoleAssignment(
  id: string,
  organisationId: string,
  userId: string,
  roleId: string,
): FakeRoleAssignment {
  return {
    id,
    organisationId,
    userId,
    roleId,
    scopeType: 'TENANT',
    branchId: null,
    status: 'ACTIVE',
  };
}

function seedAuditEvents(): FakeAuditEvent[] {
  const catalogue: [string, string, string | null, string][] = [
    ['USER', 'user.invite', IDS.jane, 'SUCCESS'],
    ['BRANCH', 'branch.create_draft', IDS.westlands, 'SUCCESS'],
    ['ROLE', 'role.update', IDS.tenantAdminRole, 'SUCCESS'],
    ['BUSINESS_DATE', 'cob.start', null, 'SUCCESS'],
    ['MEMBERSHIP', 'membership.revoke', IDS.greenfieldMembership, 'FAILURE'],
  ];
  return Array.from({ length: 30 }, (_, index) => {
    const [entityType = 'USER', action = 'user.invite', entityId = null, outcome = 'SUCCESS'] =
      catalogue[index % catalogue.length] ?? [];
    const minute = String(59 - index).padStart(2, '0');
    return {
      id: `e0000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      organisationId: IDS.greenfield,
      occurredAt: `2026-09-07T07:${minute}:00Z`,
      actorUserId: index % 6 === 5 ? null : IDS.jane,
      actorType: index % 6 === 5 ? 'SYSTEM' : 'USER',
      branchId: index % 2 === 0 ? IDS.headOffice : null,
      entityType,
      entityId,
      action,
      outcome,
      severity: 'INFO',
      reason: index === 0 ? 'New teller joining the Westlands team' : null,
      beforeJson: index === 2 ? '{"role_name":"Tenant admin"}' : null,
      afterJson:
        index === 0
          ? '{"status":"DRAFT"}'
          : index === 2
            ? '{"role_name":"Tenant administrator"}'
            : null,
      metadataJson: '{}',
    };
  });
}

/**
 * The configuration change log (platform #504). Settings are keyed by their key, with the
 * institution as the entity; a masked setting has no approver; a closure and a regulatory pack
 * binding were approved by a second person. One ADD has no old side and one setting's old value is
 * JSON null. The route sorts newest first, so seed order is not the served order.
 */
function seedConfigurationChanges(): FakeConfigurationChange[] {
  const base = {
    organisationId: IDS.greenfield,
    actorType: 'USER' as const,
    actorUserId: IDS.jane,
    approvedBy: null,
    branchId: null,
    requestId: null,
  };
  const entity = (n: number) => `c2000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  return [
    {
      ...base,
      id: 'c1000000-0000-4000-8000-000000000001',
      occurredAt: '2026-09-07T06:00:00Z',
      module: 'lifecycle',
      entityType: 'TENANT_SETTING',
      entityId: IDS.greenfield,
      tableAffected: 'organisation_setting',
      columnAffected: 'audit_retention_days',
      changeKind: 'MODIFY',
      oldValueJson: '"2555"',
      newValueJson: '"3650"',
      valueMasked: false,
      requestId: 'req-config-1',
    },
    {
      ...base,
      id: 'c1000000-0000-4000-8000-000000000002',
      occurredAt: '2026-09-06T09:30:00Z',
      module: 'lifecycle',
      entityType: 'TENANT_SETTING',
      entityId: IDS.greenfield,
      tableAffected: 'organisation_setting',
      columnAffected: 'webhook_signing_secret',
      changeKind: 'MODIFY',
      oldValueJson: '"***REDACTED***"',
      newValueJson: '"***REDACTED***"',
      valueMasked: true,
      requestId: 'req-config-2',
    },
    {
      ...base,
      id: 'c1000000-0000-4000-8000-000000000003',
      occurredAt: '2026-09-05T08:15:00Z',
      module: 'accounting',
      entityType: 'GL_ACCOUNT',
      entityId: entity(3),
      tableAffected: 'gl_account',
      columnAffected: 'name',
      changeKind: 'ADD',
      oldValueJson: null,
      newValueJson: '"Cash at bank"',
      valueMasked: false,
      requestId: 'req-config-3',
    },
    {
      ...base,
      id: 'c1000000-0000-4000-8000-000000000004',
      occurredAt: '2026-09-04T11:45:00Z',
      module: 'accounting',
      entityType: 'POSTING_RULE',
      entityId: entity(4),
      tableAffected: 'posting_rule',
      columnAffected: 'description',
      changeKind: 'MODIFY',
      oldValueJson: '"Fee income"',
      newValueJson: '"Fee income, net of waivers"',
      valueMasked: false,
      requestId: 'req-config-4',
    },
    {
      ...base,
      id: 'c1000000-0000-4000-8000-000000000005',
      occurredAt: '2026-09-03T10:00:00Z',
      approvedBy: IDS.checker,
      branchId: IDS.westlands,
      module: 'lifecycle',
      entityType: 'BUSINESS_CALENDAR_CLOSURE',
      entityId: entity(5),
      tableAffected: 'business_calendar_closure',
      columnAffected: 'status',
      changeKind: 'MODIFY',
      oldValueJson: '"PENDING"',
      newValueJson: '"APPROVED"',
      valueMasked: false,
      requestId: 'req-config-5',
    },
    {
      ...base,
      id: 'c1000000-0000-4000-8000-000000000006',
      occurredAt: '2026-09-02T12:00:00Z',
      approvedBy: IDS.checker,
      module: 'regulatory',
      entityType: 'ORGANISATION_REGULATORY_BINDING',
      entityId: entity(6),
      tableAffected: 'organisation_regulatory_binding',
      columnAffected: 'status',
      changeKind: 'MODIFY',
      oldValueJson: '"PENDING_APPROVAL"',
      newValueJson: '"ACTIVE"',
      valueMasked: false,
      requestId: 'req-config-6',
    },
    {
      ...base,
      id: 'c1000000-0000-4000-8000-000000000007',
      occurredAt: '2026-09-01T07:20:00Z',
      module: 'lifecycle',
      entityType: 'TENANT_SETTING',
      entityId: IDS.greenfield,
      tableAffected: 'organisation_setting',
      columnAffected: 'require_maker_checker_for_branch_creation',
      changeKind: 'MODIFY',
      oldValueJson: 'null',
      newValueJson: 'true',
      valueMasked: false,
      requestId: 'req-config-7',
    },
    {
      // The same instant as the binding above: the id, descending, orders the two.
      ...base,
      id: 'c1000000-0000-4000-8000-000000000008',
      occurredAt: '2026-09-02T12:00:00Z',
      approvedBy: IDS.checker,
      module: 'regulatory',
      entityType: 'ORGANISATION_REGULATORY_BINDING',
      entityId: entity(8),
      tableAffected: 'organisation_regulatory_binding',
      columnAffected: 'effective_from',
      changeKind: 'ADD',
      oldValueJson: null,
      newValueJson: '"2026-09-02"',
      valueMasked: false,
      requestId: 'req-config-8',
    },
  ];
}

function seedBusinessDateHistory(): FakeBusinessDateEvent[] {
  const base = { organisationId: IDS.greenfield, actorUserId: IDS.jane, reason: null };
  return [
    {
      ...base,
      eventType: 'ADVANCED',
      fromStatus: 'OPEN',
      toStatus: 'OPEN',
      fromDate: '04-09-2026',
      toDate: '07-09-2026',
      occurredAt: '2026-09-07T05:00:00Z',
      reason: 'Weekend',
    },
    {
      ...base,
      eventType: 'REOPENED',
      fromStatus: 'CLOSED',
      toStatus: 'OPEN',
      fromDate: '04-09-2026',
      toDate: '04-09-2026',
      occurredAt: '2026-09-07T04:58:00Z',
    },
    {
      ...base,
      eventType: 'COB_COMPLETED',
      fromStatus: 'CLOSING',
      toStatus: 'CLOSED',
      fromDate: '04-09-2026',
      toDate: '04-09-2026',
      occurredAt: '2026-09-04T18:30:00Z',
    },
    {
      ...base,
      eventType: 'COB_STARTED',
      fromStatus: 'OPEN',
      toStatus: 'CLOSING',
      fromDate: '04-09-2026',
      toDate: '04-09-2026',
      occurredAt: '2026-09-04T18:00:00Z',
      reason: 'End of day',
    },
  ];
}

/** A fresh array per seed (fake-api.spec pins unshared fixtures). No IDs: rows are keyed by `key`. */
function seedTenantSettings(organisationId: string): FakeTenantSetting[] {
  const row = (key: string, value: string, valueType: string): FakeTenantSetting => ({
    organisationId,
    key,
    value,
    valueType,
    sensitive: false,
  });
  return [
    row('default_timezone', 'Africa/Nairobi', 'TIMEZONE'),
    // The platform's own marker row (OrganisationProvisioningService.DEFAULT_SETTINGS): stored for
    // every tenant, never listed.
    row('settings.operational', 'true', 'STRING'),
    // A key stored before a catalogue change, which the list still shows; long, for 375 px.
    row(
      'legacy.operational_profile',
      '{"cash_limit_per_teller":"250000","end_of_day_cutoff":"17:30","statement_numbering":"GF-{branch}-{yyyy}-{seq}"}',
      'STRING',
    ),
  ];
}

// #508: the second person of Greenfield, and the seeded authority limits (V63). Its membership id
// sits beside the greenfield one, so the two never meet the scenario counter.
const CHECKER_MEMBERSHIP = '33333333-3333-4333-8333-333333333334';
const checker: FakeUser = {
  id: IDS.checker,
  username: 'second.checker',
  email: 'second.checker@greenfield.example',
  displayName: 'Second Checker',
  status: 'ACTIVE',
  keycloakSubject: 'e2e-keycloak-subject-checker',
};

const AUTHORITY_LIMIT_IDS = {
  approved: '18500000-0000-4000-8000-000000000001',
  pending: '18500000-0000-4000-8000-000000000002',
  rejected: '18500000-0000-4000-8000-000000000003',
  /** Pending, proposed by the checker: Jane may approve it (ROLE, a successor of the approved one). */
  checkerApprove: '18500000-0000-4000-8000-000000000004',
  /** Pending, proposed by the checker: Jane may reject it. */
  checkerReject: '18500000-0000-4000-8000-000000000005',
} as const;

export const SWITCH_REQUEST_IDS = {
  toDecide: '19000000-0000-4000-8000-000000000001',
  own: '19000000-0000-4000-8000-000000000002',
  /** Its requester may no longer turn checks off. */
  stale: '19000000-0000-4000-8000-000000000003',
  rejected: '19000000-0000-4000-8000-000000000004',
} as const;

/** Requests to turn a second-person check off (ADR 0066): the checker's, and one of Jane's. */
function switchRequestsScenario(): RunState {
  const asked = { organisationId: IDS.greenfield, requestedBy: IDS.checker };
  const state = greenfieldTenant();
  return {
    ...state,
    users: [...state.users, { ...checker }],
    memberships: [
      ...state.memberships,
      membership(CHECKER_MEMBERSHIP, IDS.greenfield, IDS.checker),
    ],
    switchRequests: [
      {
        ...asked,
        id: SWITCH_REQUEST_IDS.toDecide,
        setting: 'require_maker_checker_for_member_status',
        status: 'PENDING',
        reason: 'Only one officer is on duty on Saturdays.',
        requestedAt: '2026-09-04T08:15:00Z',
      },
      {
        ...asked,
        id: SWITCH_REQUEST_IDS.own,
        setting: 'require_maker_checker_for_guarantor_forms',
        status: 'PENDING',
        reason: 'The loans officer checks every form already.',
        requestedAt: '2026-09-03T13:40:00Z',
        requestedBy: IDS.jane,
      },
      {
        ...asked,
        id: SWITCH_REQUEST_IDS.stale,
        setting: 'require_maker_checker_for_member_exit_completion',
        status: 'PENDING',
        reason: 'Exits wait too long.',
        requestedAt: '2026-09-02T09:05:00Z',
        requesterLostPermission: true,
      },
      {
        ...asked,
        id: SWITCH_REQUEST_IDS.rejected,
        setting: 'require_maker_checker_for_member_import',
        status: 'REJECTED',
        reason: 'The import is small.',
        requestedAt: '2026-08-20T10:00:00Z',
        decidedBy: IDS.jane,
        decidedAt: '2026-08-21T07:30:00Z',
        decisionReason: 'Two people have to look at an import.',
      },
    ],
  };
}

function authorityLimitsSeed(organisationId: string): FakeAuthorityLimit[] {
  return [
    {
      id: AUTHORITY_LIMIT_IDS.approved,
      organisationId,
      subjectType: 'ROLE',
      roleId: IDS.tenantAdminRole,
      userId: null,
      operationClass: 'JOURNAL_APPROVE',
      currencyCode: 'KES',
      maxAmount: '250000.000000',
      effectiveFrom: '2026-01-01',
      effectiveTo: null,
      status: 'APPROVED',
      proposedBy: IDS.checker,
      proposedAt: '2026-07-02T09:00:00Z',
      decidedBy: IDS.jane,
      decidedAt: '2026-07-03T09:00:00Z',
      decisionReason: null,
      rowVersion: 1,
    },
    {
      id: AUTHORITY_LIMIT_IDS.pending,
      organisationId,
      subjectType: 'USER',
      roleId: null,
      userId: IDS.jane,
      operationClass: 'JOURNAL_REVERSE',
      currencyCode: 'KES',
      maxAmount: '50000.000000',
      effectiveFrom: '2026-10-01',
      effectiveTo: null,
      status: 'PENDING',
      proposedBy: IDS.jane,
      proposedAt: '2026-08-15T10:00:00Z',
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      rowVersion: 1,
    },
    {
      id: AUTHORITY_LIMIT_IDS.rejected,
      organisationId,
      subjectType: 'ROLE',
      roleId: IDS.tenantAdminRole,
      userId: null,
      operationClass: 'JOURNAL_REVERSE',
      currencyCode: 'KES',
      maxAmount: '1000000.500000',
      effectiveFrom: '2026-08-01',
      effectiveTo: null,
      status: 'REJECTED',
      proposedBy: IDS.jane,
      proposedAt: '2026-07-20T11:00:00Z',
      decidedBy: IDS.checker,
      decidedAt: '2026-07-21T11:00:00Z',
      decisionReason: 'Too high for this role.',
      rowVersion: 2,
    },
  ];
}

/** A pending limit proposed by the checker, so Jane is the one who decides it. */
function checkerPendingLimit(
  id: string,
  operationClass: FakeAuthorityLimit['operationClass'],
  maxAmount: string,
  effectiveFrom: string,
): FakeAuthorityLimit {
  return {
    id,
    organisationId: IDS.greenfield,
    subjectType: 'ROLE',
    roleId: IDS.tenantAdminRole,
    userId: null,
    operationClass,
    currencyCode: 'KES',
    maxAmount,
    effectiveFrom,
    effectiveTo: null,
    status: 'PENDING',
    proposedBy: IDS.checker,
    proposedAt: '2026-11-02T09:00:00Z',
    decidedBy: null,
    decidedAt: null,
    decisionReason: null,
    rowVersion: 1,
  };
}

/** The tenant's limits with a checker proposal to approve and one to reject (the decision flows). */
function authorityLimitsActionsScenario(): RunState {
  const state = authorityLimitsScenario();
  return {
    ...state,
    authorityLimits: [
      ...(state.authorityLimits ?? []),
      checkerPendingLimit(
        AUTHORITY_LIMIT_IDS.checkerApprove,
        'JOURNAL_APPROVE',
        '400000.000000',
        '2027-01-01',
      ),
      checkerPendingLimit(
        AUTHORITY_LIMIT_IDS.checkerReject,
        'JOURNAL_REVERSE',
        '300000.000000',
        '2027-02-01',
      ),
    ],
  };
}

/** An APPROVED limit on one user (replacing every role limit for that user, ADR 0060 Q11). */
function approvedUserLimit(
  id: string,
  userId: string,
  operationClass: FakeAuthorityLimit['operationClass'],
  maxAmount: string,
): FakeAuthorityLimit {
  return {
    id,
    organisationId: IDS.greenfield,
    subjectType: 'USER',
    roleId: null,
    userId,
    operationClass,
    currencyCode: 'KES',
    maxAmount,
    effectiveFrom: '2026-01-01',
    effectiveTo: null,
    status: 'APPROVED',
    proposedBy: IDS.checker,
    proposedAt: '2025-12-20T09:00:00Z',
    decidedBy: IDS.jane,
    decidedAt: '2025-12-21T09:00:00Z',
    decisionReason: null,
    rowVersion: 1,
  };
}

/** The approver may approve journals only up to KES 10,000: journal 41 (KES 12,000) is refused. */
function accountingApproverOverApprovalLimit(): RunState {
  return {
    ...accountingApproverWithReads(),
    authorityLimits: [
      approvedUserLimit(
        '18500000-0000-4000-8000-000000000011',
        ACCOUNTING_SCENARIO_IDS.members.approver.user,
        'JOURNAL_APPROVE',
        '10000.000000',
      ),
    ],
  };
}

/**
 * The approver over the approval limit, one business day on: Office supplies (41, dated 07-09-2026)
 * is then a prior-period posting the approver may not make. The platform judges the limit before the
 * posting's own checks (ManualJournalService), so the refusal is the limit's, not the missing
 * `journal.post_prior_period` permission's.
 */
function accountingApproverOverLimitNextDay(): RunState {
  const state = accountingApproverOverApprovalLimit();
  return {
    ...state,
    businessDates: state.businessDates.map((row) => ({ ...row, date: '08-09-2026' })),
  };
}

/** The approver may reverse journals only up to KES 1: the seeded reversal is refused. */
function accountingApproverOverReversalLimit(): RunState {
  return {
    ...accountingApproverWithPriorPeriod(),
    authorityLimits: [
      approvedUserLimit(
        '18500000-0000-4000-8000-000000000012',
        ACCOUNTING_SCENARIO_IDS.members.approver.user,
        'JOURNAL_REVERSE',
        '1.000000',
      ),
    ],
  };
}

function authorityLimitsScenario(): RunState {
  const state = greenfieldTenant();
  return {
    ...state,
    users: [...state.users, { ...checker }],
    memberships: [
      ...state.memberships,
      membership(CHECKER_MEMBERSHIP, IDS.greenfield, IDS.checker),
    ],
    authorityLimits: authorityLimitsSeed(IDS.greenfield),
  };
}

// #534: the by-laws (V77), in the 1b block.
export const BYLAW_IDS = {
  superseded: '1b000000-0000-4000-8000-000000000001',
  approved: '1b000000-0000-4000-8000-000000000002',
  rejected: '1b000000-0000-4000-8000-000000000003',
  /** The pending version of the `bylaws-pending` and `bylaws-own-pending` scenarios. */
  pending: '1b000000-0000-4000-8000-000000000004',
} as const;

function bylaw(
  overrides: Partial<FakeBylawVersion> &
    Pick<FakeBylawVersion, 'id' | 'versionNumber' | 'status' | 'effectiveFrom'>,
): FakeBylawVersion {
  const pending = overrides.status === 'PENDING';
  return {
    organisationId: IDS.greenfield,
    effectiveTo: null,
    parameters: {
      entrance_fee: { amount: '500', currency: 'KES' },
      exit_notice_days: 60,
      dormancy_months: 12,
      allowed_member_types: ['INDIVIDUAL', 'GROUP'],
    },
    proposedBy: IDS.checker,
    proposedAt: '2026-07-02T09:00:00Z',
    decidedBy: pending ? null : IDS.jane,
    decidedAt: pending ? null : '2026-07-03T09:00:00Z',
    decisionReason: null,
    rowVersion: pending ? 0 : 1,
    ...overrides,
  };
}

/** Three decided versions: one superseded, the approved one that followed it, and one rejected. */
function bylawsScenario(pendingProposer?: string): RunState {
  const state = greenfieldTenant();
  const versions = [
    bylaw({
      id: BYLAW_IDS.superseded,
      versionNumber: 1,
      status: 'SUPERSEDED',
      effectiveFrom: '2025-01-01',
      effectiveTo: '2025-12-31',
      parameters: {
        entrance_fee: { amount: '300', currency: 'KES' },
        exit_notice_days: 30,
        dormancy_months: 6,
        allowed_member_types: ['INDIVIDUAL'],
      },
    }),
    bylaw({
      id: BYLAW_IDS.approved,
      versionNumber: 2,
      status: 'APPROVED',
      effectiveFrom: '2026-01-01',
      parameters: {
        entrance_fee: { amount: '500', currency: 'KES' },
        exit_notice_days: 60,
        dormancy_months: 12,
        allowed_member_types: ['INDIVIDUAL', 'GROUP'],
        minimum_share_capital: { amount: '20000', currency: 'KES' },
        share_buildup_months: 12,
        dividend_basis: 'WEIGHTED_AVERAGE',
        payment_allocation_priority: ['FEE', 'SHARES', 'LOAN', 'DEPOSIT'],
        cheque_bounce_fee: { amount: '500', currency: 'KES' },
        minimum_monthly_deposit: { amount: '2000', currency: 'KES' },
        deposit_interest_basis: 'WEIGHTED_AVERAGE',
        loan_deposit_multiple: '3',
      },
    }),
    bylaw({
      id: BYLAW_IDS.rejected,
      versionNumber: 3,
      status: 'REJECTED',
      effectiveFrom: '2026-10-01',
      proposedBy: IDS.jane,
      decidedBy: IDS.checker,
      decisionReason: 'The notice is not the one the members voted for.',
    }),
  ];
  if (pendingProposer !== undefined) {
    versions.push(
      bylaw({
        id: BYLAW_IDS.pending,
        versionNumber: 4,
        status: 'PENDING',
        effectiveFrom: '2027-01-01',
        proposedBy: pendingProposer,
        parameters: {
          entrance_fee: { amount: '750', currency: 'KES' },
          exit_notice_days: 90,
          dormancy_months: 12,
          allowed_member_types: ['INDIVIDUAL', 'JOINT', 'GROUP'],
        },
      }),
    );
  }
  return {
    ...state,
    users: [...state.users, { ...checker }],
    memberships: [
      ...state.memberships,
      membership(CHECKER_MEMBERSHIP, IDS.greenfield, IDS.checker),
    ],
    bylaws: versions,
  };
}

/** Greenfield's own wording of three messages: one sent, one switched off, and one in a language the
 * pack does not have, as if it had since dropped it. */
function messageTemplatesScenario(): RunState {
  const own = (id: string, over: Partial<FakeMessageTemplate>): FakeMessageTemplate => ({
    id: `1d000000-0000-4000-8000-00000000000${id}`,
    organisationId: IDS.greenfield,
    eventCode: 'member.admitted',
    channel: 'SMS',
    language: 'en',
    subject: null,
    body: '',
    active: true,
    updatedAt: '2026-08-14T09:30:00Z',
    rowVersion: 1,
    ...over,
  });
  return {
    ...greenfieldTenant(),
    messageTemplates: [
      own('1', {
        body: '{society_name}: Karibu {member_name}! Your member number is {member_number}.',
      }),
      own('2', {
        eventCode: 'member.dormant',
        channel: 'EMAIL',
        subject: 'We miss you, {member_name}',
        body: 'Dear {member_name},\n\nVisit us to use your membership again.\n\n{society_name}',
        active: false,
      }),
      own('3', {
        eventCode: 'member.exited',
        language: 'sw',
        body: '{society_name}: Kwaheri {member_name}.',
      }),
    ],
  };
}

// #532: the society's members (V76), in the 1e block. Every person is invented.
export const EMPLOYER_IDS = {
  /** Active, with nothing waiting. */
  tea: '2a000000-0000-4000-8000-000000000001',
  /** Active; the second person proposed a new name and check-off code. */
  schools: '2a000000-0000-4000-8000-000000000002',
  /** Active; Jane proposed to deactivate it. */
  transport: '2a000000-0000-4000-8000-000000000003',
  inactive: '2a000000-0000-4000-8000-000000000004',
  /** The second person's registration, waiting. */
  dairy: '2a000000-0000-4000-8000-000000000005',
  rejected: '2a000000-0000-4000-8000-000000000006',
} as const;

export const MEMBER_IDS = {
  /** Active, with every detail recorded. */
  recorded: '1e000000-0000-4000-8000-000000000001',
  /** Active, but leaving in `members-exits`. */
  daudi: '1e000000-0000-4000-8000-000000000004',
  esther: '1e000000-0000-4000-8000-000000000005',
  farida: '1e000000-0000-4000-8000-000000000006',
  /** Active, at Westlands. */
  westlands: '1e000000-0000-4000-8000-000000000016',
  dormant: '1e000000-0000-4000-8000-000000000026',
  suspended: '1e000000-0000-4000-8000-000000000027',
  exiting: '1e000000-0000-4000-8000-000000000028',
  exited: '1e000000-0000-4000-8000-000000000029',
  withdrawn: '1e000000-0000-4000-8000-000000000032',
  draft: '1e000000-0000-4000-8000-000000000030',
  checkerDraft: '1e000000-0000-4000-8000-000000000031',
  /** `members-queue`: applications at each stage, the checker's but for `ownSubmitted`, Jane's. */
  submitted: '1e000000-0000-4000-8000-000000000040',
  ownSubmitted: '1e000000-0000-4000-8000-000000000041',
  underReview: '1e000000-0000-4000-8000-000000000042',
  approved: '1e000000-0000-4000-8000-000000000043',
  rejected: '1e000000-0000-4000-8000-000000000044',
  branchReaderRole: '1e100000-0000-4000-8000-000000000001',
  branchReaderGrant: '1e100000-0000-4000-8000-000000000002',
} as const;

/** `members-changes`: what waits for a second person, and what was decided. */
export const CHANGE_IDS = {
  /** The checker's, for the recorded member: a new name and phone, with the signed form. */
  toDecide: '1ea00000-0000-4000-8000-000000000003',
  /** Jane's own. */
  own: '1ea00000-0000-4000-8000-000000000004',
  /** The checker's, for a company at Westlands: new signatories without the signed mandate. */
  incomplete: '1ea00000-0000-4000-8000-000000000005',
  rejected: '1ea00000-0000-4000-8000-000000000001',
  approved: '1ea00000-0000-4000-8000-000000000002',
} as const;

/** `members-kyc`, on the business date 07-09-2026. */
export const KYC_IDS = {
  /** The recorded member's, a week late, sent back once. */
  overdue: '1ec00000-0000-4000-8000-000000000003',
  /** The second member's, which the checker submitted. */
  toDecide: '1ec00000-0000-4000-8000-000000000004',
  /** The second member's last one, done. */
  done: '1ec00000-0000-4000-8000-000000000001',
  /** The dormant member's, which Jane submitted. */
  own: '1ec00000-0000-4000-8000-000000000005',
  /** A company's at Westlands, with no document on record. */
  company: '1ec00000-0000-4000-8000-000000000006',
} as const;

/** The 25 ACTIVE members: the first 15 at Head Office, the rest at Westlands. */
const ACTIVE_MEMBER_NAMES = [
  'Achieng Sample',
  'baraka Sample',
  'Chebet Sample',
  'Daudi Sample',
  'Esther Sample',
  'Farida Sample',
  'Gathoni Sample',
  'Hamisi Sample',
  'Imani Sample',
  'Jabali Sample',
  'Kamau Sample',
  'Lulu Sample',
  'Makena Sample',
  'Njeri Sample',
  'Otieno Sample',
  'Pendo Sample',
  'Rehema Sample',
  'Salim Sample',
  'Tumaini Sample',
  'Upendo Sample',
  'Vaati Sample',
  'Wekesa Sample',
  'Yusuf Sample',
  'Zawadi Sample',
  'Umoja Example Traders Ltd',
];

function member(
  overrides: Partial<FakeMember> & Pick<FakeMember, 'id' | 'displayName'>,
): FakeMember {
  return {
    organisationId: IDS.greenfield,
    memberNumber: null,
    memberType: 'INDIVIDUAL',
    status: 'ACTIVE',
    homeBranchId: IDS.headOffice,
    createdBy: IDS.checker,
    rowVersion: 3,
    ...overrides,
  };
}

/** The smallest file a document can be. */
const ONE_PIXEL_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** Everything the record shows, for an invented person. */
const RECORDED_DETAILS: Partial<FakeMember> = {
  preferredLanguage: 'sw',
  consents: [
    {
      id: '1e700000-0000-4000-8000-000000000001',
      purpose: 'PROCESSING',
      channel: null,
      granted: true,
      method: 'SIGNED_FORM',
      wordingVersion: '2026-01',
      recordedAt: '2026-01-12T08:46:00Z',
      recordedBy: IDS.jane,
    },
    {
      id: '1e700000-0000-4000-8000-000000000002',
      purpose: 'MARKETING',
      channel: 'SMS',
      granted: true,
      method: 'SIGNED_FORM',
      wordingVersion: '2026-01',
      recordedAt: '2026-01-12T08:47:00Z',
      recordedBy: IDS.jane,
    },
  ],
  documents: [
    {
      id: '1e600000-0000-4000-8000-000000000001',
      type: 'PHOTO',
      paymentReference: null,
      expiresOn: null,
      uploadedAt: '2026-01-12T08:41:00Z',
      contentType: 'image/png',
      content: ONE_PIXEL_PNG,
    },
    {
      id: '1e600000-0000-4000-8000-000000000002',
      type: 'ID_SCAN',
      paymentReference: null,
      expiresOn: '13-02-2031',
      uploadedAt: '2026-01-12T08:44:00Z',
      contentType: 'image/png',
      content: ONE_PIXEL_PNG,
    },
    {
      id: '1e600000-0000-4000-8000-000000000003',
      type: 'PROOF_OF_PAYMENT',
      paymentReference: 'RCPT-0042',
      expiresOn: null,
      uploadedAt: '2026-01-12T09:02:00Z',
      contentType: 'image/png',
      content: ONE_PIXEL_PNG,
    },
  ],
  createdAt: '2026-01-12T08:30:00Z',
  updatedAt: '2026-02-03T11:05:00Z',
  person: {
    firstName: 'Achieng',
    lastName: 'Sample',
    dateOfBirth: '14-02-1988',
    placeOfBirth: 'Kisumu',
    occupation: 'Teacher',
    gender: 'FEMALE',
    maritalStatus: 'MARRIED',
    nationality: 'KE',
  },
  addresses: [
    {
      type: 'PHYSICAL',
      line1: '12 Example Road',
      locality: 'Kisumu',
      region: 'Nyanza',
      countryCode: 'KE',
    },
    {
      type: 'POSTAL',
      line1: 'P.O. Box 100',
      locality: 'Kisumu',
      postalCode: '40100',
      countryCode: 'KE',
    },
  ],
  identifiers: [
    {
      id: '1e200000-0000-4000-8000-000000000001',
      type: 'EMAIL',
      value: 'achieng@example.com',
      verificationStatus: 'UNVERIFIED',
    },
    {
      id: '1e200000-0000-4000-8000-000000000002',
      type: 'NATIONAL_ID',
      value: '11234567',
      verificationStatus: 'VERIFIED',
    },
    {
      id: '1e200000-0000-4000-8000-000000000003',
      type: 'PASSPORT',
      value: 'BK012345',
      verificationStatus: 'UNVERIFIED',
      expiresOn: '30-06-2031',
    },
    {
      id: '1e200000-0000-4000-8000-000000000004',
      type: 'PHONE',
      value: '+254700000101',
      verificationStatus: 'UNVERIFIED',
    },
    {
      id: '1e200000-0000-4000-8000-000000000005',
      type: 'TAX_ID',
      value: 'A001234432Z',
      verificationStatus: 'FAILED',
    },
  ],
  employments: [
    {
      id: '1e500000-0000-4000-8000-000000000001',
      employerId: EMPLOYER_IDS.inactive,
      payrollNumber: 'H-220',
      fromDate: '01-03-2015',
      toDate: '31-12-2019',
    },
    {
      id: '1e500000-0000-4000-8000-000000000002',
      employerId: EMPLOYER_IDS.tea,
      payrollNumber: 'TF/00417',
      fromDate: '01-01-2020',
    },
  ],
  relatedParties: [
    {
      id: '1e300000-0000-4000-8000-000000000001',
      kind: 'NEXT_OF_KIN',
      fullName: 'Otieno Sample',
      relationship: 'Spouse',
      contact: '+254700000102',
    },
    {
      id: '1e300000-0000-4000-8000-000000000002',
      kind: 'NOMINEE',
      fullName: 'Otieno Sample',
      relationship: 'Spouse',
      contact: '+254700000102',
      allocationPercent: '60.00',
      dateOfBirth: '02-05-1985',
      identificationType: 'NATIONAL_ID',
      identificationNumber: '22345678',
    },
    {
      id: '1e300000-0000-4000-8000-000000000003',
      kind: 'NOMINEE',
      fullName: 'Adhiambo Sample',
      relationship: 'Daughter',
      contact: '+254700000102',
      allocationPercent: '40.00',
      dateOfBirth: '09-09-2015',
      guardianName: 'Otieno Sample',
      guardianContact: '+254700000102',
      identificationType: 'BIRTH_CERTIFICATE',
      identificationNumber: '123456',
    },
    {
      id: '1e300000-0000-4000-8000-000000000004',
      kind: 'BENEFICIARY',
      fullName: 'Adhiambo Sample',
      relationship: 'Daughter',
    },
  ],
};

function membersSeed(): FakeMember[] {
  const active = ACTIVE_MEMBER_NAMES.map((displayName, index) => {
    const number = index + 1;
    return member({
      id: `1e000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
      displayName,
      memberNumber: `GF-${String(number).padStart(6, '0')}`,
      ...(number === ACTIVE_MEMBER_NAMES.length && {
        memberType: 'CORPORATE',
        mandateRule: 'ANY_TWO',
        signatories: [
          { memberId: MEMBER_IDS.recorded, role: 'Director' },
          { memberId: MEMBER_IDS.suspended, role: 'Company secretary' },
        ],
      }),
      homeBranchId: number <= 15 ? IDS.headOffice : IDS.westlands,
      ...(number === 1 && RECORDED_DETAILS),
    });
  });
  return [
    ...active,
    member({
      id: MEMBER_IDS.dormant,
      displayName: 'Wanjiru Example',
      memberNumber: 'GF-000026',
      status: 'DORMANT',
    }),
    member({
      id: MEMBER_IDS.suspended,
      displayName: 'Mosi Example',
      memberNumber: 'GF-000027',
      status: 'SUSPENDED',
      homeBranchId: IDS.westlands,
    }),
    member({
      id: MEMBER_IDS.exiting,
      displayName: 'Nuru Example',
      memberNumber: 'GF-000028',
      status: 'EXITING',
      // A joint account of two holders at two branches, so one of them has no name for a reader at
      // Head Office alone.
      memberType: 'JOINT',
      mandateRule: 'ALL',
      signatories: [
        { memberId: MEMBER_IDS.recorded, role: 'Holder' },
        { memberId: MEMBER_IDS.westlands, role: 'Holder' },
      ],
    }),
    member({
      id: MEMBER_IDS.exited,
      displayName: 'Omari Example',
      memberNumber: 'GF-000029',
      status: 'EXITED',
      closedOn: '2018-06-30',
    }),
    // Drafts: one Jane captured, one the checker did. Neither has a number yet.
    member({
      id: MEMBER_IDS.draft,
      displayName: 'Amina Draftee',
      status: 'DRAFT',
      identifiers: [
        {
          id: '1e200000-0000-4000-8000-000000000006',
          type: 'NATIONAL_ID',
          value: '20000001',
          verificationStatus: 'UNVERIFIED',
        },
      ],
      createdBy: IDS.jane,
      rowVersion: 0,
    }),
    member({
      id: MEMBER_IDS.checkerDraft,
      displayName: 'Bakari Draftee',
      status: 'DRAFT',
      homeBranchId: IDS.westlands,
      rowVersion: 0,
    }),
  ];
}

export const DATA_REQUEST_IDS = {
  access: '1e800000-0000-4000-8000-000000000001',
  overdue: '1e800000-0000-4000-8000-000000000002',
  erasure: '1e800000-0000-4000-8000-000000000003',
  currentErasure: '1e800000-0000-4000-8000-000000000004',
  refused: '1e800000-0000-4000-8000-000000000005',
} as const;

/** The checker recorded both erasures, so Jane is the second person. The business date is
 * 08-09-2026 or the day before. */
function dataRequestsSeed(): FakeDataRequest[] {
  const request = (
    over: Partial<FakeDataRequest> & Pick<FakeDataRequest, 'id' | 'memberId' | 'kind'>,
  ): FakeDataRequest => ({
    organisationId: IDS.greenfield,
    status: 'OPEN',
    receivedOn: '2026-09-01',
    dueOn: '2026-10-01',
    outcomeCode: null,
    refusalReason: null,
    recordedBy: IDS.checker,
    completedBy: null,
    completedAt: null,
    rowVersion: 0,
    ...over,
  });
  return [
    request({
      id: DATA_REQUEST_IDS.access,
      memberId: MEMBER_IDS.recorded,
      kind: 'ACCESS',
      recordedBy: IDS.jane,
    }),
    request({
      id: DATA_REQUEST_IDS.overdue,
      memberId: MEMBER_IDS.dormant,
      kind: 'RECTIFICATION',
      receivedOn: '2026-07-20',
      dueOn: '2026-08-20',
    }),
    request({
      id: DATA_REQUEST_IDS.erasure,
      memberId: MEMBER_IDS.checkerDraft,
      kind: 'ERASURE',
      dueOn: '2026-10-02',
    }),
    request({
      id: DATA_REQUEST_IDS.currentErasure,
      memberId: MEMBER_IDS.suspended,
      kind: 'ERASURE',
      dueOn: '2026-10-03',
    }),
    request({
      id: DATA_REQUEST_IDS.refused,
      memberId: MEMBER_IDS.dormant,
      kind: 'OBJECTION',
      status: 'REFUSED',
      refusalReason: 'The statements are required by law.',
      completedBy: IDS.jane,
      completedAt: '2026-08-14T09:15:00Z',
      rowVersion: 1,
    }),
  ];
}

function employersSeed(): FakeEmployer[] {
  const employer = (
    over: Partial<FakeEmployer> & Pick<FakeEmployer, 'id' | 'code' | 'name'>,
  ): FakeEmployer => ({
    organisationId: IDS.greenfield,
    checkOffCode: null,
    status: 'ACTIVE',
    proposedName: null,
    proposedCheckOffCode: null,
    proposedStatus: null,
    proposedBy: IDS.jane,
    decidedBy: IDS.checker,
    decidedAt: '2026-09-01T09:30:00Z',
    decisionReason: null,
    proposalWithdrawn: false,
    rowVersion: 1,
    ...over,
  });
  const waiting = { decidedBy: null, decidedAt: null, rowVersion: 2 };
  return [
    employer({
      id: EMPLOYER_IDS.tea,
      code: 'TEA-01',
      name: 'Sample Tea Factory',
      checkOffCode: 'TF/100',
    }),
    employer({
      ...waiting,
      id: EMPLOYER_IDS.schools,
      code: 'SCS',
      name: 'Sample County Schools',
      checkOffCode: 'CS-1',
      proposedName: 'Sample County Schools Board',
      proposedCheckOffCode: 'CS-7',
      proposedBy: IDS.checker,
    }),
    employer({
      ...waiting,
      id: EMPLOYER_IDS.transport,
      code: 'EXT',
      name: 'Example Transport',
      proposedStatus: 'INACTIVE',
    }),
    employer({
      id: EMPLOYER_IDS.inactive,
      code: 'EXH',
      name: 'Example Hospital',
      status: 'INACTIVE',
    }),
    employer({
      ...waiting,
      id: EMPLOYER_IDS.dairy,
      code: 'DAIRY-1',
      name: 'Sample Dairy',
      checkOffCode: 'DY/5',
      status: 'PENDING_APPROVAL',
      proposedBy: IDS.checker,
      rowVersion: 0,
    }),
    employer({
      id: EMPLOYER_IDS.rejected,
      code: 'EXS',
      name: 'Example Stores',
      status: 'REJECTED',
      decisionReason: 'It closed last year.',
    }),
  ];
}

/** Greenfield's by-laws admit all four types, but for `members-individuals-only`. */
const membersBylaws = (types = ['INDIVIDUAL', 'JOINT', 'GROUP', 'CORPORATE']) => {
  const version = bylaw({
    id: BYLAW_IDS.approved,
    versionNumber: 1,
    status: 'APPROVED',
    effectiveFrom: '2026-01-01',
  });
  return [{ ...version, parameters: { ...version.parameters, allowed_member_types: types } }];
};

function membersScenario(): RunState {
  const state = greenfieldTenant();
  return {
    ...state,
    users: [...state.users, { ...checker }],
    memberships: [
      ...state.memberships,
      membership(CHECKER_MEMBERSHIP, IDS.greenfield, IDS.checker),
    ],
    members: membersSeed(),
    memberExits: [
      {
        id: EXIT_IDS.notice,
        memberId: MEMBER_IDS.exiting,
        kind: 'VOLUNTARY',
        status: 'REQUESTED',
        previousStatus: 'ACTIVE',
        noticeGivenOn: '2026-08-10',
        effectiveOn: '2026-10-09',
        requestedBy: IDS.checker,
        requestedAt: '2026-08-10T10:30:00Z',
        rowVersion: 0,
      },
    ],
    employers: employersSeed(),
    dataRequests: dataRequestsSeed(),
    bylaws: membersBylaws(),
    memberKyc: {
      identityDocuments: ['NATIONAL_ID', 'PASSPORT'],
      taxNumber: true,
      individualDocuments: ['PHOTO', 'ID_SCAN'],
      entityDocuments: [],
      entityIdentifiers: ['REGISTRATION_NUMBER', 'TAX_ID'],
    },
    // The pack's languages: English and Swahili.
    chartTemplates: { languages: ['en', 'sw'], adoptions: [] },
  };
}

function membersChangesScenario(): RunState {
  const state = membersScenario();
  const at = (number: number) => {
    const found = state.members?.find(
      ({ id }) => id === `1e000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    );
    if (!found) throw new Error(`No member ${String(number)}`);
    return found;
  };
  const change = (
    id: string,
    of: FakeMember,
    after: FakeChangeSide,
    over: Partial<FakeMemberChange> = {},
  ): FakeMemberChange => ({
    id,
    memberId: of.id,
    status: 'PENDING',
    proposedBy: IDS.checker,
    proposedAt: `2026-07-0${id.slice(-1)}T08:15:00Z`,
    rowVersion: 1,
    before: sideOf(of, after),
    after,
    declaresDocuments: false,
    documents: [],
    ...over,
  });
  const [recorded, second, company] = [at(1), at(2), at(ACTIVE_MEMBER_NAMES.length)];
  const kept = (recorded.identifiers ?? []).map(({ type, value, expiresOn }) => ({
    type,
    value: type === 'PHONE' ? '+254700000199' : value,
    ...(expiresOn !== undefined && { expiresOn }),
  }));
  return {
    ...state,
    memberChanges: [
      change(
        CHANGE_IDS.rejected,
        recorded,
        { preferredLanguage: 'en' },
        {
          status: 'REJECTED',
          decidedBy: IDS.jane,
          decidedAt: '2026-07-01T12:00:00Z',
          decisionReason: 'The member asked to keep Swahili.',
          rowVersion: 2,
        },
      ),
      change(
        CHANGE_IDS.approved,
        recorded,
        { employments: sideOf(recorded, { employments: [] }).employments?.slice(1) },
        {
          status: 'APPROVED',
          decidedBy: IDS.jane,
          decidedAt: '2026-07-02T12:00:00Z',
          rowVersion: 2,
        },
      ),
      change(
        CHANGE_IDS.toDecide,
        recorded,
        {
          person: { firstName: 'Achieng', ...recorded.person, lastName: 'Otieno' },
          identifiers: kept,
        },
        {
          declaresDocuments: true,
          documents: [
            {
              id: '1eb00000-0000-4000-8000-000000000001',
              type: 'SIGNED_FORM',
              paymentReference: null,
              expiresOn: null,
              uploadedAt: '2026-07-03T08:20:00Z',
              contentType: 'image/png',
              content: ONE_PIXEL_PNG,
              replaces: [],
            },
          ],
        },
      ),
      change(
        CHANGE_IDS.own,
        second,
        { homeBranchId: IDS.westlands, preferredLanguage: 'sw' },
        { proposedBy: IDS.jane },
      ),
      change(CHANGE_IDS.incomplete, company, {
        mandate: {
          mandateRule: 'ALL',
          signatories: [
            { memberId: MEMBER_IDS.recorded, role: 'Managing director' },
            { memberId: second.id, role: 'Director' },
          ],
        },
      }),
    ],
  };
}

/** `members` whose KYC is reviewed every two years. */
/** The society turned the second person of each of these decisions off. */
const decidesAlone = (state: RunState, ...decisions: string[]): RunState => ({
  ...state,
  tenantSettings: [
    ...state.tenantSettings,
    ...decisions.map((decision) => ({
      organisationId: IDS.greenfield,
      key: `require_maker_checker_for_${decision}`,
      value: 'false',
      valueType: 'BOOLEAN' as const,
      sensitive: false,
    })),
  ],
});

function membersKycScenario(): RunState {
  const state = membersScenario();
  const { person, addresses, documents, identifiers, relatedParties } = RECORDED_DETAILS;
  const second = `1e000000-0000-4000-8000-${'2'.padStart(12, '0')}`;
  const company = `1e000000-0000-4000-8000-${String(ACTIVE_MEMBER_NAMES.length).padStart(12, '0')}`;
  // What a review asks of a person: identity and tax numbers, a photo and an identity document.
  for (const [index, id] of [second, MEMBER_IDS.dormant].entries()) {
    const found = state.members?.find((each) => each.id === id);
    if (!found) throw new Error(`No member ${id}`);
    const own = String(index + 2);
    Object.assign(found, {
      person: { ...person, firstName: 'Baraka', lastName: 'Sample' },
      addresses,
      relatedParties: relatedParties?.filter(({ kind }) => kind === 'NEXT_OF_KIN'),
      documents: documents?.map((document) => ({
        ...document,
        id: document.id.replace('1e600000', `1e60000${own}`),
      })),
      identifiers: identifiers
        ?.filter(({ type }) => type === 'NATIONAL_ID' || type === 'TAX_ID')
        .map((identifier) => ({
          ...identifier,
          id: identifier.id.replace('1e200000', `1e20000${own}`),
          value: `${identifier.value.slice(0, -1)}${own}`,
        })),
    } satisfies Partial<FakeMember>);
  }
  const review = (
    id: string,
    memberId: string,
    dueOn: string,
    over: Partial<FakeKycReview> = {},
  ): FakeKycReview => ({ id, memberId, dueOn, status: 'DUE', rowVersion: 0, ...over });
  const submitted = (submittedBy: string, submittedAt: string) =>
    ({ status: 'PENDING_APPROVAL', submittedBy, submittedAt, rowVersion: 1 }) as const;
  return {
    ...state,
    ...(state.memberKyc && { memberKyc: { ...state.memberKyc, refreshMonths: 24 } }),
    kycReviews: [
      review(KYC_IDS.done, second, '2024-09-14', {
        ...submitted(IDS.jane, '2024-09-10T08:00:00Z'),
        status: 'COMPLETED',
        completedOn: '2024-09-12',
        outcome: 'UPDATED',
        decidedBy: IDS.checker,
        decidedAt: '2024-09-12T09:30:00Z',
        rowVersion: 2,
      }),
      review(KYC_IDS.overdue, MEMBER_IDS.recorded, '2026-08-31', {
        returnReason: 'The scan of the ID is blurred.',
        rowVersion: 2,
      }),
      review(
        KYC_IDS.toDecide,
        second,
        '2026-09-12',
        submitted(IDS.checker, '2026-09-04T08:15:00Z'),
      ),
      review(
        KYC_IDS.own,
        MEMBER_IDS.dormant,
        '2026-09-20',
        submitted(IDS.jane, '2026-09-05T10:00:00Z'),
      ),
      review(KYC_IDS.company, company, '2026-10-02'),
    ],
  };
}

/** `members-status`: what waits, and what was decided. */
export const STATUS_REQUEST_IDS = {
  /** The checker's, to suspend the recorded member. */
  toDecide: '1ed00000-0000-4000-8000-000000000002',
  /** Jane's own, to reactivate the dormant member. */
  own: '1ed00000-0000-4000-8000-000000000003',
  /** To suspend the recorded member, refused before. */
  rejected: '1ed00000-0000-4000-8000-000000000001',
  /** The checker's, to lift the suspension of a member at Westlands. */
  toLift: '1ed00000-0000-4000-8000-000000000004',
} as const;

function membersStatusScenario(): RunState {
  const asked = { kind: 'SUSPEND', status: 'PENDING', requestedBy: IDS.checker } as const;
  return {
    ...membersScenario(),
    statusRequests: [
      {
        ...asked,
        id: STATUS_REQUEST_IDS.rejected,
        memberId: MEMBER_IDS.recorded,
        status: 'REJECTED',
        reason: 'A neighbour complained.',
        requestedAt: '2026-06-10T09:00:00Z',
        decidedBy: IDS.jane,
        decidedAt: '2026-06-11T07:45:00Z',
        decisionReason: 'A complaint alone is not enough.',
        rowVersion: 1,
      },
      {
        ...asked,
        id: STATUS_REQUEST_IDS.toDecide,
        memberId: MEMBER_IDS.recorded,
        reason: 'The credit committee found a forged payslip.',
        requestedAt: '2026-09-03T08:15:00Z',
        rowVersion: 0,
      },
      {
        ...asked,
        id: STATUS_REQUEST_IDS.own,
        memberId: MEMBER_IDS.dormant,
        kind: 'REACTIVATE',
        requestedBy: IDS.jane,
        reason: 'They came to the branch and paid in savings.',
        requestedAt: '2026-09-04T10:00:00Z',
        rowVersion: 0,
      },
      {
        ...asked,
        id: STATUS_REQUEST_IDS.toLift,
        memberId: MEMBER_IDS.suspended,
        kind: 'LIFT',
        reason: 'The dispute was settled.',
        requestedAt: '2026-09-05T12:30:00Z',
        rowVersion: 0,
      },
    ],
  };
}

/** `members-exits`: Jane Doe's work, unless said otherwise. */
export const IMPORT_IDS = {
  /** `members-imports`: added last month, with a warning. */
  applied: '1fb00000-0000-4000-8000-000000000001',
  /** By the checker, with two kinds of error. */
  invalid: '1fb00000-0000-4000-8000-000000000002',
  /** `members-imports-open`: by the checker, waiting for a decision. */
  pending: '1fb00000-0000-4000-8000-000000000003',
};

/** `members` with the files its first members came in with. None is open. */
function membersImportsScenario(): RunState {
  const state = membersScenario();
  state.memberImports = [
    {
      id: IMPORT_IDS.applied,
      organisationId: IDS.greenfield,
      status: 'APPLIED',
      rowCount: 9,
      memberCount: 3,
      highestNumber: 212,
      findings: [{ line: 6, severity: 'WARNING', code: 'next_of_kin_missing', column: null }],
      proposedBy: IDS.jane,
      proposedAt: '2026-08-12T07:20:00Z',
      decidedBy: IDS.checker,
      decidedAt: '2026-08-12T09:05:00Z',
      appliedAt: '2026-08-12T09:06:00Z',
      rowVersion: 3,
    },
    {
      id: IMPORT_IDS.invalid,
      organisationId: IDS.greenfield,
      status: 'INVALID',
      rowCount: 1240,
      memberCount: 310,
      highestNumber: 1310,
      findings: [
        ...Array.from({ length: 12 }, (_, index) => ({
          line: 14 + index * 9,
          severity: 'ERROR' as const,
          code: 'branch_unknown',
          column: 'home_branch_code',
        })),
        { line: 402, severity: 'ERROR', code: 'date_in_future', column: 'joined_on' },
        { line: 3, severity: 'WARNING', code: 'phone_missing', column: null },
        { line: 51, severity: 'WARNING', code: 'phone_missing', column: null },
      ],
      proposedBy: IDS.checker,
      proposedAt: '2026-09-02T12:41:00Z',
      rowVersion: 1,
    },
  ];
  return state;
}

/** `members-imports` with one more, which waits for a decision. */
function membersImportsOpenScenario(): RunState {
  const state = membersImportsScenario();
  state.memberImports?.push({
    id: IMPORT_IDS.pending,
    organisationId: IDS.greenfield,
    status: 'PENDING',
    rowCount: 4,
    memberCount: 2,
    highestNumber: 5002,
    findings: [{ line: 3, severity: 'WARNING', code: 'phone_missing', column: null }],
    content: ['MEMBER,5001', 'IDENTIFIER,5001,PHONE,+254700000501', 'MEMBER,5002'].join('\r\n'),
    proposedBy: IDS.checker,
    proposedAt: '2026-09-06T08:30:00Z',
    rowVersion: 1,
  });
  return state;
}

export const EXIT_IDS = {
  /** The joint account's, by choice: the notice runs, and the form is not there yet. */
  notice: '1ee00000-0000-4000-8000-000000000001',
  /** An expulsion the checker asked to withdraw. */
  toDecide: '1ee00000-0000-4000-8000-000000000002',
  /** A death without its record. Jane's request to withdraw it waits. */
  own: '1ee00000-0000-4000-8000-000000000003',
  /** `members-exits`: Daudi's expulsion, by the checker. Nothing stands in the way. */
  ready: '1ee00000-0000-4000-8000-000000000005',
  /** Esther's, as `ready`, but by Jane. */
  ownReady: '1ee00000-0000-4000-8000-000000000006',
  /** Farida's death, by the checker, with its record. One nominee has a postal address alone. */
  death: '1ee00000-0000-4000-8000-000000000007',
  /** The recorded member's, withdrawn before. */
  withdrawn: '1ee00000-0000-4000-8000-000000000004',
} as const;

const DEATH_RECORD_ID = '1e600000-0000-4000-8000-000000000021';

function membersExitsScenario(): RunState {
  const state = membersScenario();
  const leaving: readonly string[] = [
    MEMBER_IDS.exiting,
    MEMBER_IDS.dormant,
    '1e000000-0000-4000-8000-000000000003',
    MEMBER_IDS.daudi,
    MEMBER_IDS.esther,
    MEMBER_IDS.farida,
  ];
  const base = { status: 'REQUESTED', previousStatus: 'ACTIVE', rowVersion: 0 } as const;
  return {
    ...state,
    members: state.members?.map((each) =>
      leaving.includes(each.id)
        ? {
            ...each,
            status: 'EXITING',
            ...(each.id === MEMBER_IDS.farida && {
              documents: [
                {
                  id: DEATH_RECORD_ID,
                  type: 'DEATH_RECORD',
                  paymentReference: null,
                  expiresOn: null,
                  uploadedAt: '2026-09-02T09:00:00Z',
                  uploadedBy: IDS.checker,
                  contentType: 'image/png',
                  content: ONE_PIXEL_PNG,
                },
              ],
              relatedParties: [
                {
                  id: '1e300000-0000-4000-8000-000000000021',
                  kind: 'NOMINEE',
                  fullName: 'Juma Sample',
                  relationship: 'Brother',
                  contact: 'P.O. Box 12, Kisumu',
                  allocationPercent: '100.00',
                },
              ],
            }),
          }
        : each,
    ),
    tenantSettings: [
      {
        organisationId: IDS.greenfield,
        key: 'member_exit_signed_request_required',
        value: 'true',
        valueType: 'BOOLEAN',
        sensitive: false,
      },
    ],
    memberExits: [
      {
        ...base,
        id: EXIT_IDS.withdrawn,
        memberId: MEMBER_IDS.recorded,
        kind: 'VOLUNTARY',
        status: 'WITHDRAWN',
        noticeGivenOn: '2026-03-02',
        effectiveOn: '2026-05-01',
        withdrawal: {
          requestedBy: IDS.checker,
          requestedAt: '2026-03-20T09:00:00Z',
          reason: 'They found work here after all.',
        },
        requestedBy: IDS.jane,
        requestedAt: '2026-03-02T08:00:00Z',
        decidedBy: IDS.checker,
        decidedAt: '2026-03-20T09:00:00Z',
        rowVersion: 1,
      },
      ...(state.memberExits ?? []),
      ...[MEMBER_IDS.daudi, MEMBER_IDS.esther].map((memberId, index) => ({
        ...base,
        id: index === 0 ? EXIT_IDS.ready : EXIT_IDS.ownReady,
        memberId,
        kind: 'EXPELLED' as const,
        noticeGivenOn: '2026-09-04',
        effectiveOn: '2026-09-04',
        resolutionReference: 'BR/2026/15',
        resolutionBy: index === 0 ? IDS.checker : IDS.jane,
        requestedBy: index === 0 ? IDS.checker : IDS.jane,
        requestedAt: `2026-09-04T0${String(index + 7)}:00:00Z`,
      })),
      {
        ...base,
        id: EXIT_IDS.death,
        memberId: MEMBER_IDS.farida,
        kind: 'DECEASED',
        noticeGivenOn: '2026-09-02',
        effectiveOn: '2026-09-02',
        deathRecordId: DEATH_RECORD_ID,
        requestedBy: IDS.checker,
        requestedAt: '2026-09-02T08:50:00Z',
        rowVersion: 1,
      },
      {
        ...base,
        id: EXIT_IDS.toDecide,
        memberId: MEMBER_IDS.dormant,
        kind: 'EXPELLED',
        previousStatus: 'DORMANT',
        noticeGivenOn: '2026-08-24',
        effectiveOn: '2026-08-24',
        resolutionReference: 'BR/2026/14',
        withdrawal: {
          requestedBy: IDS.checker,
          requestedAt: '2026-09-04T13:20:00Z',
          reason: 'They repaid everything they owed.',
        },
        dropped: [
          {
            requestedBy: IDS.checker,
            requestedAt: '2026-08-27T09:00:00Z',
            reason: 'They promised to pay.',
            outcome: 'REJECTED',
            decidedBy: IDS.jane,
            decidedAt: '2026-08-28T07:40:00Z',
            rejectionReason: 'A promise is not a payment.',
          },
        ],
        requestedBy: IDS.jane,
        requestedAt: '2026-08-24T15:00:00Z',
        rowVersion: 3,
      },
      {
        ...base,
        id: EXIT_IDS.own,
        memberId: '1e000000-0000-4000-8000-000000000003',
        kind: 'DECEASED',
        noticeGivenOn: '2026-09-01',
        effectiveOn: '2026-09-01',
        withdrawal: {
          requestedBy: IDS.jane,
          requestedAt: '2026-09-03T11:00:00Z',
          reason: 'It was somebody of the same name.',
        },
        requestedBy: IDS.checker,
        requestedAt: '2026-09-01T09:10:00Z',
        rowVersion: 1,
      },
    ],
  };
}

/** `members-kyc` with two members an import brought in: the second's by the checker, whose tax number
 * was checked since, and the dormant one's by Jane, whose documents nobody has seen yet. */
function membersImportedScenario(): RunState {
  const state = membersKycScenario();
  const imported = (id: string, by: string, transition: string, to: FakeMember['status']) => {
    const found = state.members?.find((each) => each.id === id);
    if (!found) throw new Error(`No member ${id}`);
    Object.assign(found, {
      createdBy: by,
      importedBy: [by],
      importBatchId: IMPORT_IDS.applied,
      identifiers: found.identifiers?.map((held) => ({
        ...held,
        verificationStatus: held.type === 'TAX_ID' && by !== IDS.jane ? 'VERIFIED' : 'UNVERIFIED',
      })),
      consents: [
        {
          id: `1e7100${id.slice(-2)}-0000-4000-8000-000000000001`,
          purpose: 'PROCESSING',
          channel: null,
          granted: true,
          method: 'SIGNED_FORM',
          wordingVersion: 'legacy-import',
          recordedAt: '2026-08-20T09:00:00Z',
          recordedBy: by,
          givenOn: '03-02-2019',
        },
      ],
      transitions: [
        {
          id: `1e9100${id.slice(-2)}-0000-4000-8000-000000000001`,
          transition,
          from: 'DRAFT',
          to,
          occurredAt: '2026-08-20T09:00:00Z',
          actorId: by,
          reason: null,
        },
      ],
    } satisfies Partial<FakeMember>);
  };
  imported('1e000000-0000-4000-8000-000000000002', IDS.checker, 'IMPORT_ACTIVE', 'ACTIVE');
  imported(MEMBER_IDS.dormant, IDS.jane, 'IMPORT_DORMANT', 'DORMANT');
  return state;
}

function membersReadyScenario(): RunState {
  const state = membersScenario();
  const draft = state.members?.find(({ id }) => id === MEMBER_IDS.draft);
  if (draft) {
    const { person, addresses, documents, relatedParties } = RECORDED_DETAILS;
    const identifier = (last: number, type: FakeMemberIdentifier['type'], value: string) => ({
      id: `1e200000-0000-4000-8000-0000000001${String(last).padStart(2, '0')}`,
      type,
      value,
      verificationStatus: 'UNVERIFIED' as const,
    });
    Object.assign(draft, {
      person: { ...person, firstName: 'Amina', lastName: 'Draftee' },
      addresses,
      documents: documents?.map((document) => ({
        ...document,
        id: document.id.replace('1e600000', '1e610000'),
        ...(document.paymentReference && { paymentReference: 'RCPT-0077' }),
      })),
      relatedParties: relatedParties?.filter(({ kind }) => kind === 'NEXT_OF_KIN'),
      identifiers: [
        identifier(1, 'NATIONAL_ID', '20000001'),
        identifier(2, 'TAX_ID', 'A009876543B'),
        identifier(3, 'PHONE', '+254700000130'),
      ],
      consents: [
        {
          id: '1e700000-0000-4000-8000-000000000101',
          purpose: 'PROCESSING',
          channel: null,
          granted: true,
          method: 'SIGNED_FORM',
          wordingVersion: 'v1',
          recordedAt: '2026-09-01T09:00:00Z',
          recordedBy: IDS.jane,
        },
      ],
    } satisfies Partial<FakeMember>);
  }
  return state;
}

/** `members` with applications at each later stage, whole, as only a whole one is submitted. */
function membersQueueScenario(): RunState {
  const state = membersReadyScenario();
  const whole = state.members?.find(({ id }) => id === MEMBER_IDS.draft);
  const { person, addresses, documents, relatedParties, consents } = whole ?? {};
  const REJECTED_FOR = 'The applicant lives outside the area the society serves.';
  const at = (
    id: string,
    firstName: string,
    status: FakeMember['status'],
    submittedAt: string,
    over: Partial<FakeMember> = {},
  ): FakeMember => {
    const number = id.slice(-2);
    const verificationStatus = status === 'SUBMITTED' ? 'UNVERIFIED' : 'VERIFIED';
    const identifier = (
      last: number,
      type: FakeMemberIdentifier['type'],
      value: string,
      checked = true,
    ): FakeMemberIdentifier => ({
      id: `1e2000${number}-0000-4000-8000-00000000000${last}`,
      type,
      value,
      verificationStatus: checked ? verificationStatus : 'UNVERIFIED',
    });
    const by = over.createdBy ?? IDS.checker;
    return member({
      id,
      displayName: `${firstName} Applicant`,
      status,
      submittedAt,
      submittedBy: by,
      submittedBylawId: BYLAW_IDS.approved,
      rowVersion: 2,
      person: person && { ...person, firstName, lastName: 'Applicant' },
      addresses,
      documents: documents?.map((document) => ({
        ...document,
        id: document.id.replace('1e600000', `1e6200${number}`),
        // The approved applicant's is Amina's too: a payment used twice only warns.
        ...(document.paymentReference &&
          status !== 'APPROVED' && { paymentReference: `RCPT-01${number}` }),
      })),
      relatedParties: relatedParties?.map((party) => ({
        ...party,
        id: party.id.replace('1e300000', `1e3000${number}`),
      })),
      consents: consents?.map((consent) => ({
        ...consent,
        id: consent.id.replace('1e700000', `1e7000${number}`),
      })),
      identifiers: [
        identifier(1, 'NATIONAL_ID', `300000${number}`),
        identifier(2, 'TAX_ID', `A0030000${number}C`),
        identifier(3, 'PHONE', `+2547000001${number}`, false),
      ],
      transitions: [
        {
          id: `1e9000${number}-0000-4000-8000-000000000001`,
          transition: 'SUBMIT',
          from: 'DRAFT',
          to: 'SUBMITTED',
          occurredAt: submittedAt,
          actorId: by,
          reason: null,
        },
      ],
      createdBy: by,
      ...over,
    });
  };
  return {
    ...state,
    members: [
      ...(state.members ?? []),
      at(MEMBER_IDS.submitted, 'Faraja', 'SUBMITTED', '2026-09-03T08:00:00Z'),
      at(MEMBER_IDS.ownSubmitted, 'Zawadi', 'SUBMITTED', '2026-09-01T08:00:00Z', {
        createdBy: IDS.jane,
      }),
      at(MEMBER_IDS.underReview, 'Halima', 'UNDER_REVIEW', '2026-08-30T08:00:00Z'),
      at(MEMBER_IDS.approved, 'Ismail', 'APPROVED', '2026-08-28T08:00:00Z'),
      at(MEMBER_IDS.rejected, 'Juma', 'REJECTED', '2026-08-20T08:00:00Z', {
        statusReason: REJECTED_FOR,
        closedOn: '2026-08-25',
      }),
    ],
  };
}

/** `members` with records past their time: an application withdrawn long ago, and a former member
 * the institution keeps for seven years. */
function membersExpiredScenario(): RunState {
  const state = membersScenario();
  return {
    ...state,
    members: [
      ...(state.members ?? []),
      member({
        id: MEMBER_IDS.withdrawn,
        displayName: 'Zuri Applicant',
        status: 'WITHDRAWN',
        closedOn: '2025-03-01',
      }),
    ],
    tenantSettings: [
      ...state.tenantSettings,
      {
        organisationId: IDS.greenfield,
        key: 'member_exited_retention_years',
        value: '7',
        valueType: 'INTEGER',
        sensitive: false,
      },
    ],
  };
}

/** Jane holds `member.view`, and any `codes` with it, at Head Office only (BG-03), whichever branch
 * is selected. */
function membersBranchScopedScenario(...codes: string[]): RunState {
  const state = withoutPermission(
    membersScenario(),
    'member.view',
    'member.capture',
    'member.approve',
    'member_change.approve',
    'member_document.view',
    'member_consent.record',
    ...codes,
  );
  return {
    ...state,
    roles: [
      ...state.roles,
      {
        ...role(
          MEMBER_IDS.branchReaderRole,
          IDS.greenfield,
          'HEAD_OFFICE_MEMBER_READER',
          'Head Office member reader',
          ['member.view', ...codes],
        ),
        systemRole: false,
      },
    ],
    roleAssignments: [
      ...state.roleAssignments,
      {
        ...tenantRoleAssignment(
          MEMBER_IDS.branchReaderGrant,
          IDS.greenfield,
          IDS.jane,
          MEMBER_IDS.branchReaderRole,
        ),
        scopeType: 'BRANCH',
        branchId: IDS.headOffice,
      },
    ],
  };
}

// #507: the business calendar (V62). The closures are the tenant's own (`IDS.greenfield`), the
// holidays the platform's: the seven fixed-date public holidays of the fake's market (KE, the
// greenfield tenant's pack's), one CANCELLED holiday that is never listed, and one of another market.
export const BUSINESS_CALENDAR_IDS = {
  wholeInstitution: '1a700000-0000-4000-8000-000000000001',
  westlands: '1a700000-0000-4000-8000-000000000002',
  headOffice: '1a700000-0000-4000-8000-000000000003',
  /** Jane's own PENDING whole-institution closure (the proposer may withdraw it, not approve it). */
  janePending: '1a700000-0000-4000-8000-000000000004',
  /** The checker's APPROVED whole-institution closure (Jane may cancel it before its date). */
  checkerApproved: '1a700000-0000-4000-8000-000000000005',
  /** Jane's own PENDING Westlands closure (she may withdraw it at the branch she holds the grant at). */
  janeWestlandsPending: '1a700000-0000-4000-8000-000000000006',
  branchScopedRole: '1a900000-0000-4000-8000-000000000001',
  branchScopedGrant: '1a900000-0000-4000-8000-000000000002',
} as const;

const KENYA_HOLIDAY_DATES: readonly [string, string][] = [
  ['2027-01-01', "New Year's Day"],
  ['2027-05-01', 'Labour Day'],
  ['2027-06-01', 'Madaraka Day'],
  ['2027-10-20', 'Mashujaa Day'],
  ['2027-12-12', 'Jamhuri Day'],
  ['2027-12-25', 'Christmas Day'],
  ['2027-12-26', 'Boxing Day'],
];

const FIXTURE_CITATION = 'E2E fixture: fixed-date public holiday';

function marketHolidaySeed(): FakeMarketHoliday[] {
  const kenya = KENYA_HOLIDAY_DATES.map(([holidayDate, name], index) => ({
    id: `1a800000-0000-4000-8000-${(index + 1).toString().padStart(12, '0')}`,
    marketCode: 'KE',
    holidayDate,
    name,
    sourceCitation: FIXTURE_CITATION,
    status: 'ACTIVE' as const,
    createdAt: CREATED,
    updatedAt: CREATED,
  }));
  const cancelled: FakeMarketHoliday = {
    id: '1a800000-0000-4000-8000-000000000100',
    marketCode: 'KE',
    holidayDate: '2027-07-07',
    name: 'Withdrawn fixture holiday',
    sourceCitation: FIXTURE_CITATION,
    status: 'CANCELLED',
    createdAt: CREATED,
    updatedAt: UPDATED,
  };
  const uganda: FakeMarketHoliday = {
    id: '1a800000-0000-4000-8000-000000000101',
    marketCode: 'UG',
    holidayDate: '2027-10-09',
    name: 'Independence Day',
    sourceCitation: FIXTURE_CITATION,
    status: 'ACTIVE',
    createdAt: CREATED,
    updatedAt: CREATED,
  };
  return [...kenya, cancelled, uganda];
}

function businessCalendarClosuresSeed(organisationId: string): FakeBusinessCalendarClosure[] {
  return [
    {
      id: BUSINESS_CALENDAR_IDS.wholeInstitution,
      organisationId,
      branchId: null,
      closureDate: '2026-10-05',
      reason: 'Systems migration weekend',
      status: 'APPROVED',
      proposedBy: IDS.jane,
      proposedAt: CREATED,
      decidedBy: IDS.checker,
      decidedAt: UPDATED,
      decisionReason: null,
      cancelledBy: null,
      cancelledAt: null,
      cancellationReason: null,
    },
    {
      id: BUSINESS_CALENDAR_IDS.westlands,
      organisationId,
      branchId: IDS.westlands,
      closureDate: '2026-10-12',
      reason: 'Branch refurbishment',
      status: 'PENDING',
      proposedBy: IDS.checker,
      proposedAt: UPDATED,
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      cancelledBy: null,
      cancelledAt: null,
      cancellationReason: null,
    },
    {
      id: BUSINESS_CALENDAR_IDS.headOffice,
      organisationId,
      branchId: IDS.headOffice,
      closureDate: '2026-11-02',
      reason: 'Audit inspection',
      status: 'REJECTED',
      proposedBy: IDS.jane,
      proposedAt: UPDATED,
      decidedBy: IDS.checker,
      decidedAt: UPDATED,
      decisionReason: 'Covered by the existing branch rota.',
      cancelledBy: null,
      cancelledAt: null,
      cancellationReason: null,
    },
  ];
}

/** The closures the decision flows act on: the base seed, plus Jane's own pending and a checker's approved. */
function businessCalendarActionsClosures(organisationId: string): FakeBusinessCalendarClosure[] {
  return [
    ...businessCalendarClosuresSeed(organisationId),
    {
      id: BUSINESS_CALENDAR_IDS.janePending,
      organisationId,
      branchId: null,
      closureDate: '2026-11-20',
      reason: 'Audit week',
      status: 'PENDING',
      proposedBy: IDS.jane,
      proposedAt: UPDATED,
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      cancelledBy: null,
      cancelledAt: null,
      cancellationReason: null,
    },
    {
      id: BUSINESS_CALENDAR_IDS.janeWestlandsPending,
      organisationId,
      branchId: IDS.westlands,
      closureDate: '2026-11-25',
      reason: 'Stock count',
      status: 'PENDING',
      proposedBy: IDS.jane,
      proposedAt: UPDATED,
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      cancelledBy: null,
      cancelledAt: null,
      cancellationReason: null,
    },
    {
      id: BUSINESS_CALENDAR_IDS.checkerApproved,
      organisationId,
      branchId: null,
      closureDate: '2026-10-20',
      reason: 'Harvest holiday',
      status: 'APPROVED',
      proposedBy: IDS.checker,
      proposedAt: UPDATED,
      decidedBy: IDS.jane,
      decidedAt: UPDATED,
      decisionReason: null,
      cancelledBy: null,
      cancelledAt: null,
      cancellationReason: null,
    },
  ];
}

function businessCalendarActionsScenario(): RunState {
  const state = businessCalendarScenario();
  return {
    ...state,
    businessCalendarClosures: businessCalendarActionsClosures(IDS.greenfield),
  };
}

/**
 * Westlands' BRANCH grant of the view, propose and approve (and no tenant-wide grant of them): the
 * branch-scoped proposer and approver. `suspended` takes Westlands out of ACTIVE, so its grants stop.
 * `noBranchIndex` also takes away `branch.view`, so the branch index is unread and a branch's status
 * is not known to the page.
 */
function businessCalendarBranchProposerScenario(options: {
  suspended: boolean;
  noBranchIndex: boolean;
}): RunState {
  const { suspended, noBranchIndex } = options;
  const state = withoutPermission(
    businessCalendarActionsScenario(),
    'business_calendar.view',
    'business_calendar.propose',
    'business_calendar.approve',
    ...(noBranchIndex ? ['branch.view'] : []),
  );
  return {
    ...state,
    branches: state.branches.map((branch) =>
      suspended && branch.id === IDS.westlands ? { ...branch, status: 'SUSPENDED' } : branch,
    ),
    roles: [
      ...state.roles,
      {
        ...role(
          BUSINESS_CALENDAR_IDS.branchScopedRole,
          IDS.greenfield,
          'WESTLANDS_CALENDAR_PROPOSER',
          'Westlands calendar proposer',
          ['business_calendar.view', 'business_calendar.propose', 'business_calendar.approve'],
        ),
        systemRole: false,
      },
    ],
    roleAssignments: [
      ...state.roleAssignments,
      {
        ...tenantRoleAssignment(
          BUSINESS_CALENDAR_IDS.branchScopedGrant,
          IDS.greenfield,
          IDS.jane,
          BUSINESS_CALENDAR_IDS.branchScopedRole,
        ),
        scopeType: 'BRANCH',
        branchId: IDS.westlands,
      },
    ],
  };
}

/**
 * The platform's market holidays (#507, ADR 0060 Q7), every market at once: Kenya's 2026 New Year's
 * Day (a date the market has reached), its seven 2027 days, three fixtures on 1 to 3 February 2027
 * (`…0301`-`…0303`), one CANCELLED fixture, and Uganda's. Thirteen in all, eleven ACTIVE Kenyan ones.
 * Every date is fixed: nothing here reads the clock, so the run's answers never change with the day.
 */
export const PLATFORM_HOLIDAY_IDS = {
  kenya2026: '1a800000-0000-4000-8000-000000000200',
  fixtureA: '1a800000-0000-4000-8000-000000000301',
  fixtureB: '1a800000-0000-4000-8000-000000000302',
  fixtureC: '1a800000-0000-4000-8000-000000000303',
  cancelled: '1a800000-0000-4000-8000-000000000100',
  uganda: '1a800000-0000-4000-8000-000000000101',
} as const;

function platformHolidaySeed(): FakeMarketHoliday[] {
  const holiday = (
    id: string,
    marketCode: string,
    holidayDate: string,
    name: string,
    status: FakeMarketHoliday['status'] = 'ACTIVE',
    sourceCitation: string = FIXTURE_CITATION,
  ): FakeMarketHoliday => ({
    id,
    marketCode,
    holidayDate,
    name,
    sourceCitation,
    status,
    createdAt: CREATED,
    updatedAt: status === 'ACTIVE' ? CREATED : UPDATED,
  });
  const kenya2027 = KENYA_HOLIDAY_DATES.map(([holidayDate, name], index) =>
    holiday(
      `1a800000-0000-4000-8000-${(210 + index).toString().padStart(12, '0')}`,
      'KE',
      holidayDate,
      name,
    ),
  );
  return [
    holiday(
      PLATFORM_HOLIDAY_IDS.kenya2026,
      'KE',
      '2026-01-01',
      "New Year's Day 2026",
      'ACTIVE',
      'Gazette Notice 1234 of 2025',
    ),
    ...kenya2027,
    holiday(PLATFORM_HOLIDAY_IDS.fixtureA, 'KE', '2027-02-01', 'Fixture holiday A'),
    holiday(PLATFORM_HOLIDAY_IDS.fixtureB, 'KE', '2027-02-02', 'Fixture holiday B'),
    holiday(PLATFORM_HOLIDAY_IDS.fixtureC, 'KE', '2027-02-03', 'Fixture holiday C'),
    holiday(
      PLATFORM_HOLIDAY_IDS.cancelled,
      'KE',
      '2027-07-07',
      'Withdrawn fixture holiday',
      'CANCELLED',
    ),
    holiday(PLATFORM_HOLIDAY_IDS.uganda, 'UG', '2027-10-09', 'Independence Day'),
  ];
}

/**
 * The platform's administrator with the holiday codes given (on top of the platform's own set), and
 * Acme, a Kenyan institution whose business date is 08-09-2026: the market's reached date for the
 * fake's future-date rule. The rule reads only this fixed date, never the wall clock.
 */
/** #808: a platform operator who holds these message template codes. */
function defaultTemplatesScenario(codes: readonly string[]): RunState {
  const state = platformOperator();
  return {
    ...state,
    roles: state.roles.map((candidate) =>
      candidate.id === IDS.platformAdminRole
        ? { ...candidate, permissions: [...candidate.permissions, ...codes] }
        : candidate,
    ),
  };
}

function marketHolidaysScenario(holidayCodes: readonly string[]): RunState {
  const state = platformOperator();
  return {
    ...state,
    roles: state.roles.map((candidate) =>
      candidate.id === IDS.platformAdminRole
        ? { ...candidate, permissions: [...candidate.permissions, ...holidayCodes] }
        : candidate,
    ),
    businessDates: [{ organisationId: IDS.acme, date: '08-09-2026', status: 'OPEN' }],
    marketHolidays: platformHolidaySeed(),
  };
}

/** Two failed jobs of known ids, among the thirteen `failedJobsScenario` seeds. */
export const FAILED_JOB_IDS = {
  provisioning: '1c000000-0000-4000-8000-000000000001',
  welcome: '1c000000-0000-4000-8000-000000000002',
} as const;

/**
 * ADR 0063 decision 13: thirteen failed jobs, one an hour back from 23 December 2026: the provisioning
 * job first, then a welcome email, a data re-key, and ten more provisioning jobs.
 */
function failedJobsScenario(codes: readonly string[]): RunState {
  const state = platformOperator();
  type Kind = [kind: string, failure: string, failures: number];
  const provisioning: Kind = [
    'KeycloakUserProvisioning',
    'IDENTITY_PROVIDER_FAILED:UNAVAILABLE',
    21,
  ];
  const kinds: Kind[] = [
    provisioning,
    ['SendWelcomeEmail', 'MailSendException', 21],
    ['TenantDataRekey', 'IllegalStateException', 1],
  ];
  return {
    ...state,
    roles: state.roles.map((candidate) =>
      candidate.id === IDS.platformAdminRole
        ? { ...candidate, permissions: [...candidate.permissions, ...codes] }
        : candidate,
    ),
    failedJobs: Array.from({ length: 13 }, (_, index) => {
      const [kind, failure, failures] = kinds[index] ?? provisioning;
      return {
        id: `1c000000-0000-4000-8000-${(index + 1).toString().padStart(12, '0')}`,
        kind,
        failure,
        failures,
        failedAt: new Date(Date.UTC(2026, 11, 23, 22 - index, 28)).toISOString(),
      };
    }),
  };
}

/**
 * #505: the platform operator on the platform tenants fixtures (Pwani Fishermen, an ACTIVE institution
 * whose key the run seeds, and Umoja, a draft with none), with the given data-key codes added to the
 * administrator role.
 */
function dataKeysScenario(codes: readonly string[]): RunState {
  const state = platformTenantsScenario();
  return {
    ...state,
    roles: state.roles.map((candidate) =>
      candidate.id === IDS.platformAdminRole
        ? { ...candidate, permissions: [...candidate.permissions, ...codes] }
        : candidate,
    ),
  };
}

/**
 * Pwani's key after two rotations: version 3 is active, version 2 still has 12 items under it, and
 * version 1 has none, so it can be destroyed. All three are under an earlier key-encryption key, and
 * a re-wrap takes two a call, so it needs two.
 */
function retiredDataKeysScenario(): RunState {
  const key = (version: number, ciphertextCount: number): FakeDataKey => ({
    organisationId: TENANT_SCENARIO_IDS.pwani,
    version,
    status: version === 3 ? 'ACTIVE' : 'DECRYPT_ONLY',
    algorithm: 'AES-256-GCM',
    kekReference: 'config:local0',
    activatedAt: `2026-0${version + 5}-01T08:00:00.000Z`,
    retiredAt: version === 3 ? null : `2026-0${version + 6}-01T08:00:00.000Z`,
    destroyedAt: null,
    ciphertextCount,
  });
  return {
    ...dataKeysScenario(['tenant_data_key.view', 'tenant_data_key.rotate']),
    dataKeys: [key(3, 1192), key(2, 12), key(1, 0)],
    rewrapBatchSize: 2,
  };
}

/** The platform operator with the given pack codes added to the administrator role. */
function regulatoryPacksScenario(codes: readonly string[]): RunState {
  const state = platformOperator();
  return {
    ...state,
    roles: state.roles.map((candidate) =>
      candidate.id === IDS.platformAdminRole
        ? { ...candidate, permissions: [...candidate.permissions, ...codes] }
        : candidate,
    ),
  };
}

/**
 * The checker's run: the operator holds view and approve but not propose, and the pending version is
 * another person's, so the operator may decide it. The author is named by a user row.
 */
function regulatoryPackCheckerScenario(): RunState {
  const state = regulatoryPacksScenario(['regulatory_pack.view', 'regulatory_pack.approve']);
  const other = TENANT_SCENARIO_IDS.otherOperator;
  return {
    ...state,
    users: [
      ...state.users,
      {
        id: other,
        username: 'otieno.wafula',
        email: 'otieno.wafula@platform.example',
        displayName: 'Otieno Wafula',
        status: 'ACTIVE',
        keycloakSubject: 'otieno-wafula',
      },
    ],
    // The pending version's author is another person (routes/regulatory-packs.mts applies it).
    regulatoryPackPendingAuthor: other,
  };
}

function businessCalendarScenario(): RunState {
  const state = greenfieldTenant();
  return {
    ...state,
    users: [...state.users, { ...checker }],
    memberships: [
      ...state.memberships,
      membership(CHECKER_MEMBERSHIP, IDS.greenfield, IDS.checker),
    ],
    businessCalendarClosures: businessCalendarClosuresSeed(IDS.greenfield),
    marketHolidays: marketHolidaySeed(),
  };
}

/** Westlands' BRANCH grant of the view alone, with the tenant-wide grant (and its propose and approve) removed. */
function businessCalendarBranchScopedScenario(): RunState {
  const state = withoutPermission(
    businessCalendarScenario(),
    'business_calendar.view',
    'business_calendar.propose',
    'business_calendar.approve',
  );
  return {
    ...state,
    roles: [
      ...state.roles,
      {
        ...role(
          BUSINESS_CALENDAR_IDS.branchScopedRole,
          IDS.greenfield,
          'WESTLANDS_CALENDAR_VIEWER',
          'Westlands calendar viewer',
          ['business_calendar.view'],
        ),
        systemRole: false,
      },
    ],
    roleAssignments: [
      ...state.roleAssignments,
      {
        ...tenantRoleAssignment(
          BUSINESS_CALENDAR_IDS.branchScopedGrant,
          IDS.greenfield,
          IDS.jane,
          BUSINESS_CALENDAR_IDS.branchScopedRole,
        ),
        scopeType: 'BRANCH',
        branchId: IDS.westlands,
      },
    ],
  };
}

function greenfieldTenant(): RunState {
  return {
    actorUserId: IDS.jane,
    forbidOrganisationSelection: false,
    // Bound to KE-SASRA-NWDT on the business date (V67 binds the bootstrap tenant the same way).
    organisations: [
      organisation(IDS.greenfield, 'greenfield', 'Greenfield SACCO', {
        regulatoryPackCode: 'KE-SASRA-NWDT',
      }),
    ],
    // Copy: `jane` is a shared module-level fixture; later layers mutate a user in place, so
    // every seed must own its own object.
    users: [{ ...jane }],
    memberships: [membership(IDS.greenfieldMembership, IDS.greenfield, IDS.jane)],
    branches: [
      branch(IDS.headOffice, IDS.greenfield, 'HEAD_OFFICE', 'Head Office', 'HEAD_OFFICE'),
      branch(IDS.westlands, IDS.greenfield, 'WESTLANDS', 'Westlands Branch', 'OPERATIONS'),
    ],
    branchAssignments: [
      assignment(
        'b0000000-0000-4000-8000-000000000001',
        IDS.greenfield,
        IDS.jane,
        IDS.headOffice,
        'HOME',
      ),
      assignment(
        'b0000000-0000-4000-8000-000000000002',
        IDS.greenfield,
        IDS.jane,
        IDS.westlands,
        'OPERATE',
      ),
    ],
    roles: [
      role(
        IDS.tenantAdminRole,
        IDS.greenfield,
        'TENANT_ADMIN',
        'Tenant admin',
        TENANT_ADMIN_PERMISSIONS,
      ),
    ],
    roleAssignments: [
      tenantRoleAssignment(
        'c0000000-0000-4000-8000-000000000001',
        IDS.greenfield,
        IDS.jane,
        IDS.tenantAdminRole,
      ),
    ],
    auditEvents: seedAuditEvents(),
    businessDates: [{ organisationId: IDS.greenfield, date: '07-09-2026', status: 'OPEN' }],
    businessDateHistory: seedBusinessDateHistory(),
    configurationChanges: seedConfigurationChanges(),
    idempotency: new Map(),
    lockTimeoutsRemaining: 0,
    tenantSettings: seedTenantSettings(IDS.greenfield),
  };
}

function platformOperator(): RunState {
  return {
    actorUserId: IDS.jane,
    forbidOrganisationSelection: false,
    organisations: [
      organisation(IDS.platformOrganisation, 'PLATFORM', 'Platform', {
        countryCode: 'ZZ',
        baseCurrencyCode: 'XXX',
        timezone: 'UTC',
        bootstrapStatus: null,
      }),
      organisation(IDS.acme, 'acme', 'Acme SACCO'),
    ],
    users: [{ ...jane }],
    memberships: [membership(IDS.platformMembership, IDS.platformOrganisation, IDS.jane)],
    branches: [
      branch(
        IDS.platformOperations,
        IDS.platformOrganisation,
        'PLATFORM_OPS',
        'Platform Operations',
        'HEAD_OFFICE',
      ),
    ],
    branchAssignments: [
      assignment(
        'b0000000-0000-4000-8000-000000000003',
        IDS.platformOrganisation,
        IDS.jane,
        IDS.platformOperations,
        'HOME',
      ),
    ],
    roles: [
      role(
        IDS.platformAdminRole,
        IDS.platformOrganisation,
        'PLATFORM_SUPER_ADMIN',
        'Platform super admin',
        PLATFORM_ADMIN_PERMISSIONS,
      ),
    ],
    roleAssignments: [
      tenantRoleAssignment(
        'c0000000-0000-4000-8000-000000000002',
        IDS.platformOrganisation,
        IDS.jane,
        IDS.platformAdminRole,
      ),
    ],
    auditEvents: [],
    businessDates: [],
    businessDateHistory: [],
    idempotency: new Map(),
    lockTimeoutsRemaining: 0,
    tenantSettings: [],
  };
}

function longNames(): RunState {
  const state = greenfieldTenant();
  const longUser = {
    ...jane,
    displayName:
      'Wanjiru Njeri Kamau-Otieno Achieng Muthoni Wambui Chebet Jepkosgei Nyambura Akinyi Atieno',
    email: 'wanjiru.njeri.kamau-otieno.achieng.muthoni.wambui@greenfield-teachers-sacco.example',
  };
  return {
    ...state,
    users: [longUser],
    organisations: state.organisations.map((organisation) => ({
      ...organisation,
      displayName:
        'Greenfield Teachers and Public Service Employees Savings and Credit Co-operative Society',
    })),
  };
}

function multiOrg(): RunState {
  const tenant = greenfieldTenant();
  const platform = platformOperator();
  return {
    ...tenant,
    organisations: [...tenant.organisations, ...platform.organisations],
    memberships: [...tenant.memberships, ...platform.memberships],
    branches: [...tenant.branches, ...platform.branches],
    branchAssignments: [...tenant.branchAssignments, ...platform.branchAssignments],
    roles: [...tenant.roles, ...platform.roles],
    roleAssignments: [...tenant.roleAssignments, ...platform.roleAssignments],
  };
}

function duplicateAssignments(): RunState {
  const state = greenfieldTenant();
  // HOME and OPERATE at Head Office only: one assigned branch, so selection pins it (BG-23).
  return {
    ...state,
    branchAssignments: [
      assignment(
        'b0000000-0000-4000-8000-000000000011',
        IDS.greenfield,
        IDS.jane,
        IDS.headOffice,
        'HOME',
      ),
      assignment(
        'b0000000-0000-4000-8000-000000000012',
        IDS.greenfield,
        IDS.jane,
        IDS.headOffice,
        'OPERATE',
      ),
    ],
  };
}

function noBranches(): RunState {
  const state = greenfieldTenant();
  return {
    ...state,
    memberships: state.memberships.map((membership) => ({ ...membership, type: 'AUDITOR' })),
    branchAssignments: [],
  };
}

/** Strips permission `codes` from every role — reusable across gating scenarios. */
function withoutPermission(state: RunState, ...codes: string[]): RunState {
  return {
    ...state,
    roles: state.roles.map((candidate) => ({
      ...candidate,
      permissions: candidate.permissions.filter((permission) => !codes.includes(permission)),
    })),
  };
}

/** Adds `codes` to the tenant administrator's role, which Jane holds. */
function withAdminPermission(state: RunState, ...codes: string[]): RunState {
  return {
    ...state,
    roles: state.roles.map((candidate) =>
      candidate.id === IDS.tenantAdminRole
        ? { ...candidate, permissions: [...candidate.permissions, ...codes] }
        : candidate,
    ),
  };
}

// #568: the layouts of payment files (V113), in the 5e block.
export const FILE_LAYOUT_IDS = {
  statement: '5e000000-0000-4000-8000-000000000001',
  standard: '5e000000-0000-4000-8000-000000000002',
  payouts: '5e000000-0000-4000-8000-000000000003',
  schedule: '5e000000-0000-4000-8000-000000000004',
  remittance: '5e000000-0000-4000-8000-000000000005',
  retired: '5e000000-0000-4000-8000-000000000006',
} as const;

const fileLayout = (
  columns: Record<string, string>,
  over: Partial<FakeFileLayout> = {},
): FakeFileLayout => ({
  columns: Object.entries(columns).map(([header, meaning]) => ({
    meaning,
    header,
    position: null,
    text: null,
  })),
  delimiter: 'COMMA',
  encoding: 'UTF_8',
  has_header: true,
  skip_lines: 0,
  footer_lines: 0,
  date_format: null,
  decimal_separator: '.',
  group_separator: null,
  direction: null,
  in_codes: [],
  out_codes: [],
  accepted_statuses: [],
  ...over,
});

function fileProfilesSeed(): FakeFileProfile[] {
  const profile = (
    over: Pick<FakeFileProfile, 'id' | 'code' | 'name' | 'kind'> & Partial<FakeFileProfile>,
  ): FakeFileProfile => ({
    organisationId: IDS.greenfield,
    format: 'CSV',
    layout: null,
    status: 'ACTIVE',
    createdAt: '2026-06-01T08:00:00Z',
    rowVersion: 0,
    ...over,
  });
  return [
    profile({
      id: FILE_LAYOUT_IDS.statement,
      code: 'SAMPLE_BANK_CSV',
      name: 'Sample Bank statement',
      kind: 'STATEMENT',
      layout: fileLayout(
        {
          Date: 'BOOKED_DATE',
          'Ref No': 'REFERENCE',
          Description: 'DETAILS',
          Credit: 'MONEY_IN',
          Debit: 'MONEY_OUT',
          Balance: 'BALANCE',
        },
        {
          skip_lines: 3,
          footer_lines: 1,
          date_format: 'dd/MM/yyyy',
          group_separator: ',',
          direction: 'TWO_COLUMNS',
        },
      ),
    }),
    profile({
      id: FILE_LAYOUT_IDS.standard,
      code: 'SAMPLE_BANK_CAMT',
      name: 'Sample Bank standard statement',
      kind: 'STATEMENT',
      format: 'CAMT_053',
    }),
    profile({
      id: FILE_LAYOUT_IDS.payouts,
      code: 'SAMPLE_BANK_PAYMENTS',
      name: 'Sample Bank payment file',
      kind: 'PAYOUT_BATCH',
      layout: fileLayout({
        Account: 'ACCOUNT',
        Name: 'BENEFICIARY_NAME',
        'Bank code': 'BANK_CODE',
        Amount: 'AMOUNT',
        Reference: 'REFERENCE',
      }),
    }),
    profile({
      id: FILE_LAYOUT_IDS.schedule,
      code: 'DEDUCTION_LIST',
      name: 'Deduction list',
      kind: 'CHECKOFF_SCHEDULE',
      layout: fileLayout({
        'Payroll no': 'PAYROLL_NUMBER',
        Name: 'MEMBER_NAME',
        Amount: 'AMOUNT',
        Month: 'PERIOD',
      }),
    }),
    profile({
      id: FILE_LAYOUT_IDS.remittance,
      code: 'DEDUCTIONS_MADE',
      name: 'Deductions made',
      kind: 'CHECKOFF_REMITTANCE',
      layout: fileLayout({ 'Payroll no': 'PAYROLL_NUMBER', Deducted: 'AMOUNT', Remark: 'REASON' }),
    }),
    profile({
      id: FILE_LAYOUT_IDS.retired,
      code: 'OLD_BANK_CSV',
      name: 'Sample Bank statement before 2026',
      kind: 'STATEMENT',
      layout: fileLayout(
        { Date: 'BOOKED_DATE', Ref: 'REFERENCE', Amount: 'AMOUNT', 'D/C': 'DIRECTION' },
        {
          delimiter: 'SEMICOLON',
          date_format: 'dd-MM-yyyy',
          direction: 'CODE',
          in_codes: ['C'],
          out_codes: ['D'],
        },
      ),
      status: 'RETIRED',
    }),
  ];
}

// #568: where the money is kept (V113), in the 5f block.
export const SETTLEMENT_IDS = {
  bank: '5f000000-0000-4000-8000-000000000001',
  float: '5f000000-0000-4000-8000-000000000002',
  /** Waits for a second person. */
  pending: '5f000000-0000-4000-8000-000000000003',
  closed: '5f000000-0000-4000-8000-000000000004',
  rejected: '5f000000-0000-4000-8000-000000000005',
  bankSet: '5f000000-0000-4000-8000-000000000011',
  floatSet: '5f000000-0000-4000-8000-000000000012',
  secondBankSet: '5f000000-0000-4000-8000-000000000013',
  chequeSet: '5f000000-0000-4000-8000-000000000014',
  /** It has no account for the role SETTLEMENT. */
  feesSet: '5f000000-0000-4000-8000-000000000015',
} as const;

/** The seeded chart's account at a place in code order (`glAccountSeedId`). */
const seededGlAccount = (position: number) =>
  `e4000000-0000-4000-8000-${String(position).padStart(12, '0')}`;

const SETTLEMENT_SETS = [
  [SETTLEMENT_IDS.bankSet, 'BANK-MAIN', 'Main bank account', 4],
  [SETTLEMENT_IDS.floatSet, 'MOBILE-FLOAT', 'Mobile money float', 7],
  [SETTLEMENT_IDS.secondBankSet, 'BANK-SECOND', 'Second bank account', 53],
  [SETTLEMENT_IDS.chequeSet, 'CHEQUES', 'Cheques being cleared', 10],
  [SETTLEMENT_IDS.feesSet, 'FEES', 'Member fees', null],
] as const;

function settlementAccountsSeed(pendingProposer: string): FakeSettlementAccount[] {
  const account = (
    over: Pick<FakeSettlementAccount, 'id' | 'code' | 'name' | 'kind' | 'mappingSetId'> &
      Partial<FakeSettlementAccount>,
  ): FakeSettlementAccount => {
    const position = SETTLEMENT_SETS.find(([id]) => id === over.mappingSetId)?.[3] ?? 0;
    return {
      organisationId: IDS.greenfield,
      status: 'APPROVED',
      branchId: IDS.headOffice,
      currencyCode: 'KES',
      glAccountId: seededGlAccount(position),
      providerCode: null,
      accountNumberMasked: null,
      statementProfileId: null,
      payoutProfileId: null,
      statementExpected: false,
      floatMinimum: null,
      floatMaximum: null,
      proposedBy: IDS.checker,
      proposedAt: '2026-08-03T08:00:00Z',
      decidedBy: IDS.jane,
      decidedAt: '2026-08-03T11:30:00Z',
      decisionReason: null,
      selfApproved: false,
      closedBy: null,
      closedAt: null,
      rowVersion: 1,
      ...over,
    };
  };
  return [
    account({
      id: SETTLEMENT_IDS.bank,
      code: 'MAIN_BANK',
      name: 'Main collection account',
      kind: 'BANK',
      mappingSetId: SETTLEMENT_IDS.bankSet,
      providerCode: 'Sample Bank',
      accountNumberMasked: '********4821',
      statementProfileId: FILE_LAYOUT_IDS.statement,
      payoutProfileId: FILE_LAYOUT_IDS.payouts,
      statementExpected: true,
      floatMinimum: '50000',
      floatMaximum: '2000000',
    }),
    account({
      id: SETTLEMENT_IDS.float,
      code: 'MOBILE_FLOAT',
      name: 'Mobile money float',
      kind: 'MOBILE_MONEY_FLOAT',
      branchId: IDS.westlands,
      mappingSetId: SETTLEMENT_IDS.floatSet,
      providerCode: 'Sample Mobile',
      accountNumberMasked: '***456',
      floatMinimum: '100000',
    }),
    account({
      id: SETTLEMENT_IDS.pending,
      code: 'SECOND_BANK',
      name: 'Second bank account',
      kind: 'BANK',
      status: 'PENDING',
      mappingSetId: SETTLEMENT_IDS.secondBankSet,
      providerCode: 'Sample Bank Two',
      accountNumberMasked: '******7730',
      proposedBy: pendingProposer,
      proposedAt: '2026-09-04T08:15:00Z',
      decidedBy: null,
      decidedAt: null,
      rowVersion: 0,
    }),
    account({
      id: SETTLEMENT_IDS.closed,
      code: 'OLD_BANK',
      name: 'Old bank account',
      kind: 'BANK',
      status: 'CLOSED',
      mappingSetId: SETTLEMENT_IDS.chequeSet,
      closedBy: IDS.checker,
      closedAt: '2026-08-28T14:05:00Z',
      rowVersion: 2,
    }),
    account({
      id: SETTLEMENT_IDS.rejected,
      code: 'CHEQUES_OUT',
      name: 'Cheques being cleared',
      kind: 'CHEQUE_CLEARING',
      status: 'REJECTED',
      mappingSetId: SETTLEMENT_IDS.chequeSet,
      decisionReason: 'Cheques are cleared at Westlands, not at Head Office.',
    }),
  ];
}

function paymentsScenario(pendingProposer: string = IDS.checker): RunState {
  return {
    ...withAdminPermission(
      bylawsScenario(),
      ...['settlement_account.view', 'settlement_account.propose', 'settlement_account.approve'],
      ...['file_profile.manage', 'account_mapping.view', 'gl_account.view'],
    ),
    fileProfiles: fileProfilesSeed(),
    mappingSets: SETTLEMENT_SETS.map(([id, code, name, position]) => ({
      id,
      code,
      name,
      description: null,
      status: 'APPROVED',
      statusReason: null,
      createdBy: IDS.checker,
      submittedBy: IDS.checker,
      submittedAt: '2026-06-01T08:00:00Z',
      decidedBy: IDS.jane,
      decidedAt: '2026-06-01T09:00:00Z',
      retiredBy: null,
      retiredAt: null,
      rowVersion: 2,
      mappings: Object.fromEntries(
        position === null ? [] : [['SETTLEMENT', seededGlAccount(position)]],
      ),
    })),
    settlementAccounts: settlementAccountsSeed(pendingProposer),
  };
}

// #571: the statements (V115), in the 5f block.
export const STATEMENT_IDS = {
  /** Of the main bank account, up to the day before: two of its lines are still to look at. */
  waiting: '5f000000-0000-4000-8000-000000001401',
  /** Of the float, for today. */
  settled: '5f000000-0000-4000-8000-000000001402',
  refused: '5f000000-0000-4000-8000-000000001403',
} as const;

function statementsScenario(): RunState {
  const state = withAdminPermission(paymentsScenario(), 'statement.view', 'statement.import');
  const statement = (
    over: Pick<FakeStatement, 'id' | 'from' | 'to' | 'status'> & Partial<FakeStatement>,
  ): FakeStatement => ({
    ...{ organisationId: IDS.greenfield, accountId: SETTLEMENT_IDS.float },
    ...{ layoutId: FILE_LAYOUT_IDS.standard, lineCount: null, newLineCount: null },
    ...{ closingBalance: null, findings: [], rowVersion: 2 },
    ...{ uploadedBy: IDS.checker, uploadedAt: '2026-09-07T06:10:00Z' },
    ...over,
  });
  let made = 0;
  const line = (
    over: Pick<FakeStatementLine, 'direction' | 'amount' | 'details' | 'result'> &
      Partial<FakeStatementLine>,
  ): FakeStatementLine => {
    made += 1;
    return {
      ...{ id: `5f000000-0000-4000-8000-${String(1410 + made).padStart(12, '0')}` },
      ...{ statementId: STATEMENT_IDS.waiting, lineNumber: made + 4, bookedOn: '2026-09-04' },
      ...{ reference: `FT26247QX${String(made)}`, counterparty: null, memberNumber: null },
      ...over,
    };
  };
  return {
    ...state,
    settlementAccounts: state.settlementAccounts?.map((account) =>
      account.id === SETTLEMENT_IDS.float
        ? { ...account, statementProfileId: FILE_LAYOUT_IDS.standard, statementExpected: true }
        : account,
    ),
    statements: [
      statement({
        ...{ id: STATEMENT_IDS.waiting, accountId: SETTLEMENT_IDS.bank, status: 'PARSED' },
        ...{ layoutId: FILE_LAYOUT_IDS.statement, from: '2026-09-04', to: '2026-09-04' },
        ...{ lineCount: 7, newLineCount: 6, closingBalance: '1284650.00' },
      }),
      statement({
        ...{ id: STATEMENT_IDS.settled, from: '2026-09-05', to: '2026-09-07', status: 'MATCHED' },
        ...{ lineCount: 1906, newLineCount: 1906, uploadedAt: '2026-09-07T06:02:00Z' },
      }),
      statement({
        ...{ id: STATEMENT_IDS.refused, from: '2026-09-05', to: '2026-09-07', status: 'REFUSED' },
        ...{ uploadedAt: '2026-09-07T05:58:00Z', uploadedBy: IDS.jane },
        findings: [
          { line: 14, code: 'DATE_INVALID' },
          { line: 15, code: 'DATE_INVALID' },
          { line: 230, code: 'OUTSIDE_PERIOD' },
        ],
      }),
    ],
    statementLines: [
      line({ ...{ direction: 'IN', amount: '5000.00' }, details: 'DEPOSIT', result: 'MATCHED' }),
      line({
        ...{ direction: 'IN', amount: '2500.00', result: 'CREATED_RECEIPT' },
        ...{ details: 'DEP GF-000004', memberNumber: 'GF-000004' },
      }),
      line({
        ...{ direction: 'OUT', amount: '80500.00', details: 'CHQ 000912', result: 'UNMATCHED' },
        ...{ counterparty: 'Sample Bank clearing' },
      }),
      line({
        ...{ direction: 'OUT', amount: '1850.00', details: 'CHARGES AUG', result: 'UNMATCHED' },
        recordedSince: true,
      }),
      line({ ...{ direction: 'OUT', amount: '350.00' }, details: 'TARIFF', result: 'EXPLAINED' }),
      line({ ...{ direction: 'IN', amount: '900.00' }, details: 'OPENING', result: 'IGNORED' }),
    ],
  };
}

// #575: the months of the employers (V118), in the 5f block.
export const CYCLE_IDS = {
  /** The tea factory, this month: its list waits for the payment. */
  waiting: '5f000000-0000-4000-8000-000000001801',
  /** The transport company, this month: nobody there owes anything. */
  failed: '5f000000-0000-4000-8000-000000001802',
  /** The tea factory, last month: credited, so it can only be closed. */
  credited: '5f000000-0000-4000-8000-000000001803',
  closed: '5f000000-0000-4000-8000-000000001804',
} as const;

const CHECK_OFF_CODES = ['checkoff.view', 'checkoff.prepare', 'employer.view'] as const;

/** The tea factory's staff: two pay, and two are left out, each for a reason of its own. */
function checkOffScenario(): RunState {
  const state = withAdminPermission(receiptsScenario(), ...CHECK_OFF_CODES);
  const cycle = (
    over: Pick<FakeCheckoffCycle, 'id' | 'employerId' | 'period' | 'status'> &
      Partial<FakeCheckoffCycle>,
  ): FakeCheckoffCycle => ({
    ...{ organisationId: IDS.greenfield, layoutId: FILE_LAYOUT_IDS.schedule, asOf: '2026-09-07' },
    ...{ failure: null, schedule: null, closedAt: null, rowVersion: 2 },
    ...{ openedBy: IDS.checker, openedAt: '2026-09-07T06:20:00Z' },
    ...over,
  });
  const staff: Partial<Record<string, string | null>> = {
    [MEMBER_IDS.daudi]: 'TF/00102',
    [MEMBER_IDS.westlands]: 'TF/00388',
    [MEMBER_IDS.farida]: null,
    [MEMBER_IDS.suspended]: 'TF/00290',
  };
  const line = (memberId: string, over: Partial<FakeCheckoffLine> = {}): FakeCheckoffLine => ({
    ...{ cycleId: CYCLE_IDS.waiting, memberId, type: null, reference: null, amount: '0' },
    ...{ overdue: '0', exclusion: null, payrollNumber: staff[memberId] ?? null },
    ...over,
  });
  const shares = { type: 'SHARES', reference: SHARE_IDS.ordinary } as const;
  return {
    ...state,
    members: state.members?.map((member) =>
      member.id in staff
        ? {
            ...member,
            employments: [
              {
                ...{ id: member.id.replace(/^1e0/, '1e5'), employerId: EMPLOYER_IDS.tea },
                ...{ fromDate: '01-01-2022' },
                ...(staff[member.id] && { payrollNumber: staff[member.id] ?? '' }),
              },
            ],
          }
        : member,
    ),
    obligations: [
      ...(state.obligations ?? []),
      {
        ...{ memberId: MEMBER_IDS.farida, branchId: IDS.headOffice, type: 'SHARES' },
        ...{ reference: SHARE_IDS.ordinary, name: 'Ordinary shares' },
        ...{ due: '750', dueSince: '2026-09-01', accepts: null },
      },
    ],
    checkoffCycles: [
      cycle({
        ...{ id: CYCLE_IDS.waiting, employerId: EMPLOYER_IDS.tea, period: '2026-09-01' },
        ...{ status: 'SCHEDULED', openedBy: IDS.jane },
        schedule: {
          ...{ lineCount: 3, excludedCount: 2, amount: '5000' },
          madeAt: '2026-09-07T06:21:00Z',
        },
      }),
      cycle({
        ...{ id: CYCLE_IDS.failed, employerId: EMPLOYER_IDS.transport, period: '2026-09-01' },
        ...{ status: 'OPEN', failure: 'NOTHING_EXPECTED' },
      }),
      cycle({
        ...{ id: CYCLE_IDS.credited, employerId: EMPLOYER_IDS.tea, period: '2026-08-01' },
        ...{ status: 'RECONCILED', asOf: '2026-08-03', openedAt: '2026-08-03T06:20:00Z' },
        schedule: {
          ...{ lineCount: 214, excludedCount: 6, amount: '1482300' },
          madeAt: '2026-08-03T06:24:00Z',
        },
      }),
      cycle({
        ...{ id: CYCLE_IDS.closed, employerId: EMPLOYER_IDS.schools, period: '2026-07-01' },
        ...{ status: 'CLOSED', asOf: '2026-07-02', openedAt: '2026-07-02T06:20:00Z' },
        ...{ closedAt: '2026-07-31T15:10:00Z' },
        schedule: {
          ...{ lineCount: 1906, excludedCount: 31, amount: '9720450' },
          madeAt: '2026-07-02T06:29:00Z',
        },
      }),
    ],
    checkoffLines: [
      line(MEMBER_IDS.daudi, {
        ...{ type: 'FEE', reference: 'cheque:5f000000-0000-4000-8000-000000000602' },
        ...{ amount: '500', overdue: '500' },
      }),
      line(MEMBER_IDS.daudi, { ...shares, amount: '3000', overdue: '1000' }),
      line(MEMBER_IDS.westlands, { ...shares, amount: '1500' }),
      line(MEMBER_IDS.farida, { exclusion: 'NO_PAYROLL_NUMBER' }),
      line(MEMBER_IDS.suspended, { exclusion: 'NOT_ACTIVE' }),
    ],
  };
}

// #581: the files the tea factory sent back (V123), in the 5f block.
export const EMPLOYER_FILE_IDS = {
  /** Read; it says 5,300: Daudi as asked, Westlands less, and somebody nobody knows. */
  current: '5f000000-0000-4000-8000-000000001811',
  /** Last month's: refused, then sent again and credited. */
  refused: '5f000000-0000-4000-8000-000000001812',
  credited: '5f000000-0000-4000-8000-000000001813',
  /** What the factory paid: 500 less than the file says, and all of it. */
  short: '5f000000-0000-4000-8000-000000000451',
  whole: '5f000000-0000-4000-8000-000000000452',
} as const;

/** `submittedBy` left Westlands' 500 unpaid, where somebody did. */
function employerFilesScenario(submittedBy: string | null = null, secondPerson = true): RunState {
  const state = withAdminPermission(checkOffScenario(), 'checkoff.approve');
  const template = state.receipts?.find(({ id }) => id === RECEIPT_IDS.bank);
  if (!template) throw new Error('Somebody paid into the bank.');
  const payment = (id: string, number: string, amount: string): FakeReceipt => ({
    ...template,
    ...{ id, number, amount, status: 'SPLIT', employerId: EMPLOYER_IDS.tea, memberId: null },
    ...{ reference: `RTGS ${number}`, parts: [], recordedAt: '2026-09-07T07:30:00Z' },
  });
  const file = (
    over: Pick<FakeRemittance, 'id' | 'cycleId' | 'status' | 'uploadedAt'> &
      Partial<FakeRemittance>,
  ): FakeRemittance => ({
    ...{ organisationId: IDS.greenfield, layoutId: FILE_LAYOUT_IDS.remittance, findings: [] },
    ...{ lineCount: null, amount: null, receiptId: null, submittedBy: null, submittedAt: null },
    ...{ decidedBy: null, decidedAt: null, reason: null, creditedAt: null, rowVersion: 1 },
    ...{ uploadedBy: IDS.checker, digest: over.id, content: '' },
    ...over,
  });
  const unpaid = submittedBy === null ? '0' : '500';
  const line = (
    number: number,
    over: Pick<FakeRemittanceLine, 'memberId' | 'payrollNumber' | 'amount' | 'expected'> &
      Partial<FakeRemittanceLine>,
  ): FakeRemittanceLine => ({
    id: `5f000000-0000-4000-8000-00000000182${String(number)}`,
    ...{ remittanceId: EMPLOYER_FILE_IDS.current, lineNumber: number + 1, unpaid: '0' },
    ...{ variance: 'NONE', receiptId: null },
    ...over,
  });
  return {
    ...state,
    tenantSettings: secondPerson
      ? state.tenantSettings
      : [
          ...state.tenantSettings,
          {
            organisationId: IDS.greenfield,
            key: 'require_maker_checker_for_checkoff_shortfalls',
            value: 'false',
            valueType: 'BOOLEAN',
            sensitive: false,
          },
        ],
    receipts: [
      ...(state.receipts ?? []),
      payment(EMPLOYER_FILE_IDS.short, 'R00000451', '4800'),
      payment(EMPLOYER_FILE_IDS.whole, 'R00000452', '5300'),
    ],
    remittances: [
      file({
        ...{ id: EMPLOYER_FILE_IDS.current, cycleId: CYCLE_IDS.waiting },
        ...{ status: submittedBy === null ? 'READ' : 'PENDING', lineCount: 3, amount: '5300' },
        uploadedAt: '2026-09-07T07:00:00Z',
        ...(submittedBy !== null && {
          ...{ submittedBy, submittedAt: '2026-09-07T07:45:00Z' },
          receiptId: EMPLOYER_FILE_IDS.short,
        }),
      }),
      file({
        ...{ id: EMPLOYER_FILE_IDS.refused, cycleId: CYCLE_IDS.credited, status: 'REFUSED' },
        uploadedAt: '2026-08-28T07:00:00Z',
        findings: [
          { line: 14, code: 'AMOUNT_INVALID' },
          { line: 97, code: 'PAYROLL_NUMBER_INVALID' },
        ],
      }),
      file({
        ...{ id: EMPLOYER_FILE_IDS.credited, cycleId: CYCLE_IDS.credited, status: 'CREDITED' },
        ...{ uploadedAt: '2026-08-28T08:10:00Z', lineCount: 208, amount: '1482300' },
        ...{ submittedBy: IDS.checker, submittedAt: '2026-08-28T08:20:00Z' },
        ...{ receiptId: '5f000000-0000-4000-8000-000000000453' },
        creditedAt: '2026-08-28T08:26:00Z',
      }),
    ],
    remittanceLines: [
      line(1, {
        ...{ memberId: MEMBER_IDS.daudi, payrollNumber: 'TF/00102', amount: '3500' },
        expected: '3500',
      }),
      line(2, {
        ...{ memberId: MEMBER_IDS.westlands, payrollNumber: 'TF/00388', amount: '1000' },
        ...{ expected: '1500', variance: 'SHORT', unpaid },
      }),
      line(3, {
        ...{ memberId: null, payrollNumber: 'TF/00991', amount: '800', expected: '0' },
        variance: 'UNKNOWN',
      }),
    ],
  };
}

// #570 and #574: the tills and vaults (V114), in the 5f block.
export const TILL_IDS = {
  /** Head Office. */
  vault: '5f000000-0000-4000-8000-000000000001',
  /** Open, held by the second checker, above its limit. */
  open: '5f000000-0000-4000-8000-000000000002',
  /** Counted short, waiting for a decision. */
  short: '5f000000-0000-4000-8000-000000000003',
  /** Closed for the day by the second checker, empty. */
  done: '5f000000-0000-4000-8000-000000000004',
  westlandsVault: '5f000000-0000-4000-8000-000000000005',
  /** Closed for good. */
  retired: '5f000000-0000-4000-8000-000000000006',
} as const;

function tillsSeed(): FakeTill[] {
  const till = (over: Pick<FakeTill, 'id' | 'code' | 'name'> & Partial<FakeTill>): FakeTill => ({
    organisationId: IDS.greenfield,
    branchId: IDS.headOffice,
    kind: 'TILL',
    status: 'ACTIVE',
    cashLimit: '100000',
    cashBalance: '0',
    rowVersion: 3,
    ...over,
  });
  return [
    till({
      ...{ id: TILL_IDS.vault, code: 'VAULT-HQ', name: 'Head Office vault', kind: 'VAULT' },
      ...{ cashLimit: '2000000', cashBalance: '845000' },
    }),
    till({ id: TILL_IDS.open, code: 'TILL-1', name: 'Front counter', cashBalance: '112450.5' }),
    till({ id: TILL_IDS.short, code: 'TILL-2', name: 'Second counter', cashBalance: '38200' }),
    till({ id: TILL_IDS.done, code: 'TILL-3', name: 'Side window' }),
    till({
      ...{ id: TILL_IDS.westlandsVault, code: 'VAULT-WL', name: 'Westlands vault' },
      ...{ kind: 'VAULT', branchId: IDS.westlands, cashLimit: null, cashBalance: '310000' },
    }),
    till({ id: TILL_IDS.retired, code: 'OLD-1', name: 'Old counter', status: 'CLOSED' }),
  ];
}

/** `shortTeller` holds the till that was counted short. */
function tillSessionsSeed(shortTeller: string): FakeTillSession[] {
  const day = (
    number: number,
    over: Pick<FakeTillSession, 'tillId'> & Partial<FakeTillSession>,
  ): FakeTillSession => ({
    id: `5f000000-0000-4000-8000-0000000001${String(number).padStart(2, '0')}`,
    tellerId: IDS.checker,
    businessDate: '2026-09-07',
    status: 'OPEN',
    openingBalance: '0',
    openedAt: '2026-09-07T05:30:00Z',
    expected: null,
    counted: null,
    denominations: null,
    varianceStatus: null,
    varianceReason: null,
    varianceDecidedBy: null,
    varianceDecidedAt: null,
    varianceSelfApproved: false,
    varianceJournalId: null,
    reopenedBy: null,
    reopenedAt: null,
    reopenReason: null,
    closedAt: null,
    rowVersion: 1,
    ...over,
  });
  const closed = { status: 'CLOSED', expected: '0', counted: '0', denominations: [] } as const;
  return [
    day(1, { tillId: TILL_IDS.open }),
    day(2, {
      ...{ tillId: TILL_IDS.short, tellerId: shortTeller, status: 'BALANCING' },
      ...{ expected: '38200', counted: '38100', varianceStatus: 'PENDING' },
      denominations: [
        { value: '1000.00', count: 38 },
        { value: '100.00', count: 1 },
      ],
      varianceReason: 'One hundred less after the last payment.',
    }),
    day(3, {
      ...{ tillId: TILL_IDS.short, ...closed, denominations: [] },
      ...{ businessDate: '2026-09-04', openedAt: '2026-09-04T05:40:00Z' },
      closedAt: '2026-09-04T14:05:00Z',
    }),
    day(4, {
      ...{ tillId: TILL_IDS.done, ...closed },
      denominations: [],
      closedAt: '2026-09-07T13:50:00Z',
    }),
  ];
}

function tillsScenario(shortTeller: string = IDS.checker): RunState {
  return {
    ...withAdminPermission(
      paymentsScenario(),
      ...['till.view', 'till.manage', 'till_session.supervise'],
    ),
    tills: tillsSeed(),
    tillSessions: tillSessionsSeed(shortTeller),
  };
}

/** The cash between tills of the `my-till` scenarios. */
export const TRANSFER_IDS = {
  /** From the vault to the front counter, approved: whoever holds the counter receives it. */
  coming: '5f000000-0000-4000-8000-000000000201',
  /** From the side window to the vault, asked for by the second checker. */
  asked: '5f000000-0000-4000-8000-000000000202',
  /** How the front counter got its first cash. */
  received: '5f000000-0000-4000-8000-000000000203',
  /** From the front counter to the vault, asked for by whoever holds the counter. */
  own: '5f000000-0000-4000-8000-000000000204',
} as const;

const MY_TILL_CODES = [
  ...['till_session.operate', 'cash_transfer.request', 'cash_transfer.approve'],
  ...['journal.view', 'journal.post_inter_branch'],
] as const;

function transfersSeed(): FakeCashTransfer[] {
  const transfer = (
    over: Pick<FakeCashTransfer, 'id' | 'fromTillId' | 'toTillId' | 'amount'> &
      Partial<FakeCashTransfer>,
  ): FakeCashTransfer => ({
    organisationId: IDS.greenfield,
    status: 'PENDING',
    requestReason: null,
    requestedBy: IDS.checker,
    requestedAt: '2026-09-07T06:00:00Z',
    decidedBy: null,
    decidedAt: null,
    decisionReason: null,
    selfApproved: false,
    receivedBy: null,
    receivedAt: null,
    journalEntryId: null,
    cancelledBy: null,
    cancelledAt: null,
    cancelReason: null,
    ...over,
  });
  const approved = { decidedBy: IDS.checker, selfApproved: true } as const;
  return [
    transfer({
      ...{ id: TRANSFER_IDS.received, fromTillId: TILL_IDS.vault, toTillId: TILL_IDS.open },
      ...{ amount: '50000', status: 'RECEIVED', requestReason: 'Cash to start the day.' },
      ...{ requestedAt: '2026-09-07T05:35:00Z', ...approved, decidedAt: '2026-09-07T05:36:00Z' },
      ...{ receivedBy: IDS.jane, receivedAt: '2026-09-07T05:40:00Z' },
      journalEntryId: '5f000000-0000-4000-8000-000000000291',
    }),
    transfer({
      ...{ id: TRANSFER_IDS.coming, fromTillId: TILL_IDS.vault, toTillId: TILL_IDS.open },
      ...{ amount: '30000', status: 'APPROVED', requestedAt: '2026-09-07T09:10:00Z' },
      ...{ ...approved, decidedAt: '2026-09-07T09:12:00Z' },
    }),
    transfer({
      ...{ id: TRANSFER_IDS.asked, fromTillId: TILL_IDS.done, toTillId: TILL_IDS.vault },
      ...{ amount: '20000', requestReason: 'Too much for the window.' },
      requestedAt: '2026-09-07T09:30:00Z',
    }),
  ];
}

function movementsSeed(sessionId: string): FakeTillMovement[] {
  const rows: readonly [FakeTillMovement['type'], string, string, string?][] = [
    ['TRANSFER_IN', '50000', '05:40'],
    ['RECEIPT', '12500', '06:15', MEMBER_IDS.daudi],
    ['RECEIPT', '1000', '06:40', MEMBER_IDS.esther],
    ['REVERSAL', '-1000', '06:45', MEMBER_IDS.esther],
    ['PAYOUT', '-2500', '07:20', MEMBER_IDS.farida],
    ['RECEIPT', '3250.5', '08:05'],
  ];
  return rows.map(([type, amount, time, memberId], index) => {
    const number = String(index + 1).padStart(2, '0');
    const kind = type === 'PAYOUT' ? 'PAYOUT' : 'RECEIPT';
    return {
      id: `5f000000-0000-4000-8000-0000000003${number}`,
      ...{ sessionId, type, amount },
      origin:
        type === 'TRANSFER_IN'
          ? { type: 'CASH_TRANSFER', id: TRANSFER_IDS.received, number: null, memberId: null }
          : {
              type: kind,
              id: `5f000000-0000-4000-8000-0000000004${number}`,
              number: `${kind === 'PAYOUT' ? 'P' : 'R'}000001${number}`,
              memberId: memberId ?? null,
            },
      at: `2026-09-07T${time}:00Z`,
    };
  });
}

/** The receipts behind the movements of the front counter, one from a bank and one not known yet. */
export const RECEIPT_IDS = {
  /** Daudi's cash, at the front counter: a fee, shares, and some held. */
  daudi: '5f000000-0000-4000-8000-000000000402',
  /** Esther's, undone. */
  undone: '5f000000-0000-4000-8000-000000000403',
  bank: '5f000000-0000-4000-8000-000000000411',
  unknown: '5f000000-0000-4000-8000-000000000412',
  westlands: '5f000000-0000-4000-8000-000000000413',
} as const;

function receiptsSeed(sessionId: string): FakeReceipt[] {
  const receipt = (
    over: Pick<FakeReceipt, 'id' | 'number' | 'amount' | 'recordedAt'> & Partial<FakeReceipt>,
  ): FakeReceipt => ({
    ...{ organisationId: IDS.greenfield, channel: 'CASH', branchId: IDS.headOffice },
    ...{ accountId: null, sessionId, memberId: null, employerId: null, payer: null },
    ...{ businessDate: '2026-09-07', valueDate: '2026-09-07', reference: over.number },
    ...{ status: 'ALLOCATED', byPolicy: true, recordedBy: IDS.jane, reversedAt: null, parts: [] },
    ...over,
  });
  const part = (
    number: number,
    type: FakeReceiptPart['type'],
    reference: string,
    amount: string,
  ): FakeReceiptPart => ({
    id: `5f000000-0000-4000-8000-0000000005${String(number).padStart(2, '0')}`,
    ...{ type, reference, amount, branchId: IDS.headOffice },
  });
  const bank = { channel: 'BANK' as const, sessionId: null, recordedBy: IDS.checker };
  return [
    receipt({
      ...{ id: RECEIPT_IDS.bank, number: 'R00000011', amount: '4000' },
      ...{ ...bank, accountId: SETTLEMENT_IDS.bank, memberId: MEMBER_IDS.esther },
      ...{ businessDate: '2026-09-04', valueDate: '2026-09-03', payer: 'ESTHER GF-000005' },
      ...{ recordedAt: '2026-09-04T08:00:00Z', reference: 'FT26247XK1' },
      parts: [part(1, 'SHARES', SHARE_IDS.ordinary, '4000')],
    }),
    receipt({
      ...{ id: RECEIPT_IDS.unknown, number: 'R00000012', amount: '7500' },
      ...{ ...bank, accountId: SETTLEMENT_IDS.bank, status: 'IN_SUSPENSE' },
      ...{ recordedAt: '2026-09-07T05:10:00Z', reference: 'FT26250AB9' },
    }),
    receipt({
      ...{ id: RECEIPT_IDS.westlands, number: 'R00000013', amount: '900' },
      ...{ branchId: IDS.westlands, memberId: MEMBER_IDS.westlands, sessionId: null },
      ...{ recordedAt: '2026-09-07T05:20:00Z', recordedBy: IDS.checker },
      parts: [{ ...part(2, 'SHARES', SHARE_IDS.ordinary, '900'), branchId: IDS.westlands }],
    }),
    receipt({
      ...{ id: RECEIPT_IDS.daudi, number: 'R00000102', amount: '12500' },
      ...{ memberId: MEMBER_IDS.daudi, reference: 'SLIP-4471', payer: 'Brought by a neighbour' },
      recordedAt: '2026-09-07T06:15:00Z',
      parts: [
        part(3, 'FEE', 'cheque:5f000000-0000-4000-8000-000000000601', '500'),
        part(4, 'SHARES', SHARE_IDS.ordinary, '10000'),
        part(5, 'HELD', MEMBER_IDS.daudi, '2000'),
      ],
    }),
    receipt({
      ...{ id: RECEIPT_IDS.undone, number: 'R00000103', amount: '1000', status: 'REVERSED' },
      ...{ memberId: MEMBER_IDS.esther, reference: 'COUNTER-0A1B2C3D4E5F' },
      ...{ recordedAt: '2026-09-07T06:40:00Z', reversedAt: '2026-09-07T06:45:00Z' },
      parts: [part(6, 'SHARES', SHARE_IDS.ordinary, '1000')],
    }),
    receipt({
      ...{ id: '5f000000-0000-4000-8000-000000000406', number: 'R00000106', amount: '3250.5' },
      ...{ memberId: MEMBER_IDS.recorded, recordedAt: '2026-09-07T08:05:00Z' },
      parts: [part(7, 'SHARES', SHARE_IDS.savers, '3250.5')],
    }),
  ];
}

/** Daudi owes a fee and is behind on compulsory shares, and may buy others without a limit. */
function obligationsSeed(): FakeObligation[] {
  const owed = { memberId: MEMBER_IDS.daudi, branchId: IDS.headOffice };
  return [
    {
      ...{ ...owed, type: 'FEE', reference: 'cheque:5f000000-0000-4000-8000-000000000602' },
      ...{ name: null, due: '500', dueSince: '2026-08-31', accepts: '500' },
    },
    {
      ...{ ...owed, type: 'SHARES', reference: SHARE_IDS.ordinary, name: 'Ordinary shares' },
      ...{ due: '3000', dueSince: '2026-08-01', accepts: '20000' },
    },
    {
      ...{ ...owed, type: 'SHARES', reference: SHARE_IDS.savers, name: 'Savers shares' },
      ...{ due: '0', dueSince: null, accepts: null },
    },
    {
      ...{ memberId: MEMBER_IDS.westlands, branchId: IDS.westlands, type: 'SHARES' },
      ...{ reference: SHARE_IDS.ordinary, name: 'Ordinary shares' },
      ...{ due: '1500', dueSince: '2026-09-01', accepts: null },
    },
  ];
}

const RECEIPT_CODES = ['receipt.view', 'receipt.record', 'member.view'] as const;

function receiptsScenario(...till: Parameters<typeof myTillScenario>): RunState {
  const day = myTillScenario(...till);
  const front = day.tillSessions?.[0]?.id ?? '';
  return {
    ...withAdminPermission(day, ...RECEIPT_CODES),
    members: membersSeed(),
    employers: employersSeed(),
    receipts: receiptsSeed(front),
    obligations: obligationsSeed(),
  };
}

export const TELLER_APPROVAL_IDS = {
  /** Asked by the second checker at the side window. */
  asked: '5f000000-0000-4000-8000-000000000801',
  /** Above what a colleague may approve too. */
  tooMuch: '5f000000-0000-4000-8000-000000000802',
  used: '5f000000-0000-4000-8000-000000000803',
  rejected: '5f000000-0000-4000-8000-000000000804',
  /** Asked by Jane at the front counter. */
  own: '5f000000-0000-4000-8000-000000000805',
} as const;

/** What tellers asked to take above their limit; `own` is Jane's request, where there is one. */
function tellerLimitScenario(
  own: FakeTellerApproval['status'] | null = null,
  secondPerson = true,
): RunState {
  const state = withAdminPermission(receiptsScenario(), 'teller_transaction.approve');
  const [front, , ...others] = state.tillSessions ?? [];
  const side = others.find(({ tillId }) => tillId === TILL_IDS.done);
  if (!front || !side) throw new Error('Two tills are open.');
  const asked = (over: Partial<FakeTellerApproval> & { id: string }): FakeTellerApproval => ({
    ...{ organisationId: IDS.greenfield, sessionId: side.id, operation: 'RECEIPT' },
    ...{ memberId: MEMBER_IDS.daudi, amount: '620000', receiptId: null, status: 'PENDING' },
    ...{ requestedBy: IDS.checker, requestedAt: '2026-09-07T08:10:00Z' },
    ...{ decidedBy: null, decidedAt: null, decisionReason: null, selfApproved: false },
    ...over,
  });
  const decided = { decidedBy: IDS.jane, decidedAt: '2026-09-07T07:05:00Z' };
  return {
    ...state,
    tellerApprovals: [
      asked({ id: TELLER_APPROVAL_IDS.asked }),
      asked({
        ...{ id: TELLER_APPROVAL_IDS.tooMuch, amount: '2500000' },
        requestedAt: '2026-09-07T08:00:00Z',
      }),
      asked({
        ...{ id: TELLER_APPROVAL_IDS.used, amount: '750000', status: 'USED', ...decided },
        ...{ receiptId: RECEIPT_IDS.daudi, requestedAt: '2026-09-07T07:00:00Z' },
      }),
      asked({
        ...{ id: TELLER_APPROVAL_IDS.rejected, amount: '900000', status: 'REJECTED', ...decided },
        ...{ decisionReason: 'Take it through the bank.', requestedAt: '2026-09-07T06:50:00Z' },
      }),
      ...(own === null
        ? []
        : [
            asked({
              ...{ id: TELLER_APPROVAL_IDS.own, sessionId: front.id, amount: '600000' },
              ...{ requestedBy: IDS.jane, requestedAt: '2026-09-07T08:20:00Z', status: own },
              ...(own === 'APPROVED' && { ...decided, decidedBy: IDS.checker }),
            }),
          ]),
    ],
    ...(!secondPerson && {
      tenantSettings: [
        ...state.tenantSettings,
        {
          organisationId: IDS.greenfield,
          ...{ key: 'require_maker_checker_for_teller_limits', value: 'false' },
          ...{ valueType: 'BOOLEAN', sensitive: false },
        },
      ],
    }),
  };
}

export const PAYOUT_ACCOUNT_IDS = {
  /** Daudi's bank account, in use. */
  daudi: '5f000000-0000-4000-8000-000000001001',
  /** Another bank account for him, which waits; who proposed it is the scenario's. */
  asked: '5f000000-0000-4000-8000-000000001002',
  esther: '5f000000-0000-4000-8000-000000001003',
  rejected: '5f000000-0000-4000-8000-000000001004',
} as const;

const PAYOUT_ACCOUNT_CODES = [
  ...['payout.view', 'member_payout_account.propose', 'member_payout_account.approve'],
] as const;

function payoutAccountsScenario(proposedBy: string = IDS.checker, secondPerson = true): RunState {
  const state = withAdminPermission(receiptsScenario(), ...PAYOUT_ACCOUNT_CODES);
  const account = (
    over: Partial<FakePayoutAccount> & Pick<FakePayoutAccount, 'id' | 'memberId' | 'account'>,
  ): FakePayoutAccount => ({
    ...{ organisationId: IDS.greenfield, channel: 'BANK', status: 'APPROVED', preferred: true },
    ...{ holderName: 'Daudi Sample', bankCode: '01', branchCode: '094', selfApproved: false },
    ...{ proposedBy: IDS.jane, proposedAt: '2026-08-10T07:00:00Z', endedAt: null },
    ...{ decidedBy: IDS.checker, decidedAt: '2026-08-10T09:00:00Z', decisionReason: null },
    ...over,
  });
  return {
    ...state,
    payoutAccounts: [
      account({ id: PAYOUT_ACCOUNT_IDS.daudi, memberId: MEMBER_IDS.daudi, account: '0110234567' }),
      account({
        ...{ id: PAYOUT_ACCOUNT_IDS.asked, memberId: MEMBER_IDS.daudi, account: '0550001122' },
        ...{ status: 'PENDING', proposedBy, proposedAt: '2026-09-07T07:20:00Z' },
        ...{ decidedBy: null, decidedAt: null, bankCode: '11' },
      }),
      account({
        ...{ id: PAYOUT_ACCOUNT_IDS.esther, memberId: MEMBER_IDS.esther, account: '+254712000188' },
        ...{ channel: 'MOBILE_MONEY', holderName: 'Esther Sample' },
        ...{ bankCode: null, branchCode: null, proposedAt: '2026-08-12T07:00:00Z' },
      }),
      account({
        ...{ id: PAYOUT_ACCOUNT_IDS.rejected, memberId: MEMBER_IDS.esther, account: '0220009901' },
        ...{ status: 'REJECTED', holderName: 'E Sample', proposedAt: '2026-09-02T07:00:00Z' },
        decisionReason: 'The name is not on the bank card.',
      }),
    ],
    ...(!secondPerson && {
      tenantSettings: [
        ...state.tenantSettings,
        {
          organisationId: IDS.greenfield,
          ...{ key: 'require_maker_checker_for_member_payout_accounts', value: 'false' },
          ...{ valueType: 'BOOLEAN', sensitive: false },
        },
      ],
    }),
  };
}

export const PAYOUT_IDS = {
  /** A dividend of Daudi's a colleague released, to be paid by bank. */
  bank: '5f000000-0000-4000-8000-000000001101',
  /** Money held for Esther, in cash; who released it is the scenario's. */
  cash: '5f000000-0000-4000-8000-000000001102',
  /** Sent to Esther's phone by a payment file, and not confirmed yet. */
  sent: '5f000000-0000-4000-8000-000000001103',
  failed: '5f000000-0000-4000-8000-000000001104',
  westlands: '5f000000-0000-4000-8000-000000001105',
  /** Farida has no account of the kind it asks for. */
  noAccount: '5f000000-0000-4000-8000-000000001106',
  /** Daudi's, approved in cash: one a teller pays alone, and one above their limit. */
  ready: '5f000000-0000-4000-8000-000000001107',
  large: '5f000000-0000-4000-8000-000000001108',
  /** Savings of Esther and of Daudi, which nobody approves: one within a teller's limit, one above. */
  savings: '5f000000-0000-4000-8000-000000001113',
  largeSavings: '5f000000-0000-4000-8000-000000001114',
  /** Esther's, approved to be paid by cheque. */
  byCheque: '5f000000-0000-4000-8000-000000001109',
  /** Paid by the cheques below. */
  written: '5f000000-0000-4000-8000-000000001110',
  own: '5f000000-0000-4000-8000-000000001111',
  presented: '5f000000-0000-4000-8000-000000001112',
} as const;

function payoutsScenario(releasedBy: string = IDS.checker, secondPerson = true): RunState {
  const state = withAdminPermission(
    payoutAccountsScenario(),
    ...['payout.prepare', 'payout.approve', 'journal.reverse'],
  );
  let made = 100;
  const payout = (over: Partial<FakePayout> & Pick<FakePayout, 'id' | 'memberId' | 'amount'>) => ({
    ...{
      organisationId: IDS.greenfield,
      branchId: IDS.headOffice,
      sourceModule: 'shares' as const,
    },
    ...{ number: `P${String(++made).padStart(8, '0')}`, channel: 'BANK' as const, rowVersion: 0 },
    ...{ status: 'PENDING' as const, batchId: null, accountId: null, sessionId: null },
    ...{ externalReference: null, failureCode: null, decisionReason: null },
    ...{ requestedBy: IDS.checker, requestedAt: '2026-09-05T07:00:00Z' },
    ...{ decidedBy: null, decidedAt: null },
    ...over,
  });
  const inFile = {
    ...{ batchId: '5f000000-0000-4000-8000-000000001201', accountId: SETTLEMENT_IDS.bank },
    ...{ decidedBy: IDS.checker, decidedAt: '2026-09-04T09:00:00Z' },
  };
  return {
    ...state,
    payouts: [
      payout({ id: PAYOUT_IDS.bank, memberId: MEMBER_IDS.daudi, amount: '5120.00' }),
      payout({
        ...{ id: PAYOUT_IDS.cash, memberId: MEMBER_IDS.esther, amount: '800.00', channel: 'CASH' },
        ...{ sourceModule: 'payments', requestedBy: releasedBy },
        requestedAt: '2026-09-07T07:10:00Z',
      }),
      payout({
        ...{ id: PAYOUT_IDS.sent, memberId: MEMBER_IDS.esther, amount: '2310.00' },
        ...{ channel: 'MOBILE_MONEY', status: 'ISSUED', requestedAt: '2026-09-04T07:00:00Z' },
        ...inFile,
      }),
      payout({
        ...{ id: PAYOUT_IDS.failed, memberId: MEMBER_IDS.daudi, amount: '1450.00' },
        ...{ status: 'FAILED', failureCode: 'NAME_MISMATCH', requestedAt: '2026-09-03T07:00:00Z' },
        ...inFile,
      }),
      payout({
        ...{ id: PAYOUT_IDS.westlands, memberId: MEMBER_IDS.westlands, amount: '3000.00' },
        ...{ branchId: IDS.westlands, channel: 'CASH', status: 'APPROVED' },
        ...{ decidedBy: IDS.jane, decidedAt: '2026-09-06T09:00:00Z' },
        requestedAt: '2026-09-06T07:00:00Z',
      }),
      payout({
        ...{ id: PAYOUT_IDS.noAccount, memberId: MEMBER_IDS.farida, amount: '640.00' },
        ...{ channel: 'MOBILE_MONEY', requestedAt: '2026-09-02T07:00:00Z' },
      }),
    ],
    ...(!secondPerson && {
      tenantSettings: [
        ...state.tenantSettings,
        {
          organisationId: IDS.greenfield,
          ...{ key: 'require_maker_checker_for_payout_batches', value: 'false' },
          ...{ valueType: 'BOOLEAN', sensitive: false },
        },
      ],
    }),
  };
}

/** Payouts a teller can pay from the front counter, which Jane holds with `cash` in it. */
function cashOutScenario(cash = '63250.5', approved = false): RunState {
  const state = withAdminPermission(payoutsScenario(), 'journal.post_inter_branch');
  const template = state.payouts?.find(({ id }) => id === PAYOUT_IDS.westlands);
  const session = state.tillSessions?.find(({ tillId }) => tillId === TILL_IDS.open);
  if (!template || !session) throw new Error('A payout is approved in cash and a till is open.');
  const daudi = { ...template, branchId: IDS.headOffice, memberId: MEMBER_IDS.daudi };
  const large = { ...daudi, id: PAYOUT_IDS.large, number: 'P00000108', amount: '600000.00' };
  return {
    ...state,
    tills: state.tills?.map((till) =>
      till.id === TILL_IDS.open ? { ...till, cashBalance: cash, cashLimit: null } : till,
    ),
    payouts: [
      ...(state.payouts ?? []),
      { ...daudi, id: PAYOUT_IDS.ready, number: 'P00000107', amount: '1250.00' },
      large,
    ],
    ...(approved && {
      tellerApprovals: [
        {
          ...{ id: TELLER_APPROVAL_IDS.own, organisationId: IDS.greenfield },
          ...{ sessionId: session.id, operation: 'PAYOUT' as const, payoutId: large.id },
          ...{ memberId: large.memberId, amount: large.amount, receiptId: null },
          ...{ status: 'APPROVED' as const, requestedBy: IDS.jane, selfApproved: false },
          ...{ requestedAt: '2026-09-07T08:20:00Z', decidedBy: IDS.checker },
          ...{ decidedAt: '2026-09-07T08:25:00Z', decisionReason: null },
        },
      ],
    }),
  };
}

/** The same till, with savings that members are taking out (platform #595). */
function savingsOutScenario(): RunState {
  const state = cashOutScenario('900000');
  const template = state.payouts?.find(({ id }) => id === PAYOUT_IDS.cash);
  if (!template) throw new Error('A payout waits in cash.');
  const savings = { ...template, sourceModule: 'deposits' as const, tellerDecides: true };
  return {
    ...state,
    payouts: [
      ...(state.payouts ?? []),
      { ...savings, id: PAYOUT_IDS.savings, number: 'P00000113', amount: '2000.00' },
      {
        ...{ ...savings, id: PAYOUT_IDS.largeSavings, number: 'P00000114', amount: '550000.00' },
        memberId: MEMBER_IDS.daudi,
      },
    ],
  };
}

/** The cheques the institution wrote to pay members. */
export const WRITTEN_CHEQUE_IDS = {
  /** Written by a colleague, and not at the bank yet. */
  written: '5f000000-0000-4000-8000-000000001301',
  /** Written by Jane. */
  own: '5f000000-0000-4000-8000-000000001302',
  presented: '5f000000-0000-4000-8000-000000001303',
} as const;

function writtenChequesScenario(): RunState {
  const state = withAdminPermission(payoutsScenario(), 'journal.post_inter_branch');
  const template = state.payouts?.find(({ id }) => id === PAYOUT_IDS.westlands);
  if (!template) throw new Error('A payout is approved.');
  const payout = (over: Partial<FakePayout>): FakePayout => ({
    ...{ ...template, branchId: IDS.headOffice, channel: 'CHEQUE', accountId: SETTLEMENT_IDS.bank },
    ...over,
  });
  const cheque = (
    over: Pick<FakeCheque, 'id' | 'payoutId' | 'chequeNumber'> & Partial<FakeCheque>,
  ): FakeCheque => ({
    ...{ organisationId: IDS.greenfield, direction: 'OUT', status: 'ISSUED', receiptId: null },
    ...{ accountId: SETTLEMENT_IDS.bank, bankCode: null, chequeDate: '2026-09-04', drawer: null },
    ...{ settledOn: null, bounceReason: null, bounceFee: null, bounceFeePaid: null },
    ...{ writtenBy: IDS.checker, writtenAt: '2026-09-04T09:00:00Z' },
    ...over,
  });
  return {
    ...state,
    payouts: [
      ...(state.payouts ?? []),
      payout({
        ...{ id: PAYOUT_IDS.byCheque, number: 'P00000109', memberId: MEMBER_IDS.esther },
        ...{ amount: '12500.00', accountId: null },
      }),
      payout({
        ...{ id: PAYOUT_IDS.written, number: 'P00000110', memberId: MEMBER_IDS.daudi },
        ...{ amount: '80000.00', status: 'ISSUED' },
      }),
      payout({
        ...{ id: PAYOUT_IDS.own, number: 'P00000111', memberId: MEMBER_IDS.esther },
        ...{ amount: '12000.00', status: 'ISSUED' },
      }),
      payout({
        ...{ id: PAYOUT_IDS.presented, number: 'P00000112', memberId: MEMBER_IDS.farida },
        ...{ amount: '4300.00', status: 'CONFIRMED', externalReference: '000908' },
      }),
    ],
    cheques: [
      cheque({
        ...{ id: WRITTEN_CHEQUE_IDS.written, payoutId: PAYOUT_IDS.written },
        chequeNumber: '000912',
      }),
      cheque({
        ...{ id: WRITTEN_CHEQUE_IDS.own, payoutId: PAYOUT_IDS.own, chequeNumber: '000911' },
        ...{ writtenBy: IDS.jane, writtenAt: '2026-09-03T09:00:00Z', chequeDate: '2026-09-03' },
      }),
      cheque({
        ...{ id: WRITTEN_CHEQUE_IDS.presented, payoutId: PAYOUT_IDS.presented },
        ...{ chequeNumber: '000908', status: 'PRESENTED', settledOn: '2026-09-04' },
        ...{ writtenAt: '2026-09-01T09:00:00Z', chequeDate: '2026-09-01' },
      }),
    ],
  };
}

/** The files that pay members, and the payouts their scenario adds. */
export const PAYMENT_FILE_IDS = {
  /** Sent from the main bank account: one of its payouts failed, and one isn't known yet. */
  made: '5f000000-0000-4000-8000-000000001201',
  /** Two payouts wait in it for a second person; who made it is the scenario's. */
  pending: '5f000000-0000-4000-8000-000000001202',
  /** Approved, with one payout that is still being booked. */
  booking: '5f000000-0000-4000-8000-000000001203',
  rejected: '5f000000-0000-4000-8000-000000001204',
} as const;

function paymentFilesScenario(madeBy: string = IDS.checker, secondPerson = true): RunState {
  const state = payoutsScenario(IDS.checker, secondPerson);
  const template = state.payouts?.find(({ id }) => id === PAYOUT_IDS.bank);
  const bankAccount = state.payoutAccounts?.find(({ id }) => id === PAYOUT_ACCOUNT_IDS.daudi);
  if (!template || !bankAccount) throw new Error('Daudi is owed a dividend, paid by bank.');
  let made = 200;
  const payout = (
    over: Partial<FakePayout> & Pick<FakePayout, 'memberId' | 'amount'>,
  ): FakePayout => ({
    ...template,
    id: `5f000000-0000-4000-8000-00000000${String(1120 + (++made - 200))}`,
    number: `P${String(made).padStart(8, '0')}`,
    requestedAt: '2026-09-06T07:00:00Z',
    ...over,
  });
  const file = (
    over: Pick<FakePaymentFile, 'id' | 'count' | 'total' | 'proposedAt'> & Partial<FakePaymentFile>,
  ): FakePaymentFile => ({
    ...{ organisationId: IDS.greenfield, accountId: SETTLEMENT_IDS.bank },
    ...{ layoutId: FILE_LAYOUT_IDS.payouts, status: 'PENDING', proposedBy: IDS.checker },
    ...{ decidedBy: null, decidedAt: null, decisionReason: null, selfApproved: false },
    ...{ exportedAt: null, rowVersion: 0 },
    ...over,
  });
  const pending = { batchId: PAYMENT_FILE_IDS.pending };
  const booking = {
    ...{ batchId: PAYMENT_FILE_IDS.booking, accountId: SETTLEMENT_IDS.bank },
    ...{ decidedBy: IDS.jane, decidedAt: '2026-09-06T10:00:00Z' },
  };
  return {
    ...state,
    payouts: [
      ...(state.payouts ?? []),
      payout({ memberId: MEMBER_IDS.esther, amount: '1200.00', ...pending }),
      payout({ memberId: MEMBER_IDS.daudi, amount: '950.00', ...pending }),
      payout({ memberId: MEMBER_IDS.daudi, amount: '300.00', status: 'APPROVED', ...booking }),
      payout({ memberId: MEMBER_IDS.esther, amount: '410.00', status: 'ISSUED', ...booking }),
      // These wait beside Daudi's dividend for a file from the bank account. Farida has no account.
      payout({ memberId: MEMBER_IDS.esther, amount: '2000.00' }),
      payout({ memberId: MEMBER_IDS.farida, amount: '900.00' }),
    ],
    payoutAccounts: [
      ...(state.payoutAccounts ?? []),
      {
        ...bankAccount,
        ...{ id: '5f000000-0000-4000-8000-000000001009', memberId: MEMBER_IDS.esther },
        preferred: false,
      },
    ],
    paymentFiles: [
      file({
        ...{ id: PAYMENT_FILE_IDS.made, count: 2, total: '3760.00', status: 'EXPORTED' },
        ...{ proposedAt: '2026-09-04T08:00:00Z', decidedBy: IDS.jane },
        ...{ decidedAt: '2026-09-04T09:00:00Z', exportedAt: '2026-09-04T09:10:00Z' },
      }),
      file({
        ...{ id: PAYMENT_FILE_IDS.pending, count: 2, total: '2150.00' },
        ...{ proposedAt: '2026-09-07T08:00:00Z', proposedBy: madeBy },
      }),
      file({
        ...{ id: PAYMENT_FILE_IDS.booking, count: 2, total: '710.00', status: 'APPROVED' },
        ...{ proposedAt: '2026-09-06T08:00:00Z', decidedBy: IDS.jane },
        decidedAt: '2026-09-06T10:00:00Z',
      }),
      file({
        ...{ id: PAYMENT_FILE_IDS.rejected, count: 1, total: '5120.00', status: 'REJECTED' },
        ...{ proposedAt: '2026-09-05T08:00:00Z', decidedBy: IDS.jane },
        ...{ decidedAt: '2026-09-05T09:00:00Z', decisionReason: 'Daudi asked us to wait a day.' },
      }),
    ],
  };
}

// #579: what the statements and the books don't agree on (V121), in the 5f block.
export const DIFFERENCE_IDS = {
  /** 3,760.00 the bank took for one payment file, two days late. */
  file: '5f000000-0000-4000-8000-000000001501',
  /** 105.00 of interest, which journal 1005 records. */
  interest: '5f000000-0000-4000-8000-000000001502',
  /** 7,500.00 of receipt R00000012. */
  receipt: '5f000000-0000-4000-8000-000000001503',
  /** Esther's 4,000.00, of which the bank shows 3,900.00. */
  amount: '5f000000-0000-4000-8000-000000001504',
  /** Esther's payout, which no statement shows. */
  notShown: '5f000000-0000-4000-8000-000000001505',
  transfer: '5f000000-0000-4000-8000-000000001506',
  balance: '5f000000-0000-4000-8000-000000001507',
  settled: '5f000000-0000-4000-8000-000000001508',
  /** What was missing came after all. */
  settledItself: '5f000000-0000-4000-8000-000000001509',
} as const;

function differencesScenario(importedBy: string = IDS.checker, independent = true): RunState {
  const { statements, statementLines, settlementAccounts } = statementsScenario();
  const files = paymentFilesScenario(IDS.checker);
  const state = withAdminPermission(
    files,
    ...['statement.view', 'statement.import', 'reconciliation_exception.resolve'],
    ...['receipt.view', 'journal.view', 'till.view'],
  );
  const lines: FakeStatementLine[] = [];
  const line = (
    direction: FakeStatementLine['direction'],
    amount: string,
    details: string,
    result: FakeStatementLine['result'] = 'UNMATCHED',
  ): string => {
    const id = `5f000000-0000-4000-8000-${String(1521 + lines.length).padStart(12, '0')}`;
    lines.push({
      ...{ id, statementId: STATEMENT_IDS.waiting, lineNumber: 20 + lines.length },
      ...{ bookedOn: '2026-09-04', direction, amount, details, result },
      ...{ reference: `FT26247RC${String(lines.length + 1)}`, counterparty: null },
      memberNumber: null,
    });
    return id;
  };
  const difference = (
    over: Pick<FakeDifference, 'id' | 'problem'> & Partial<FakeDifference>,
  ): FakeDifference => ({
    ...{ organisationId: IDS.greenfield, accountId: SETTLEMENT_IDS.bank, lineId: null },
    ...{ record: null, statementId: null, open: true, foundOn: '2026-09-07' },
    ...{ settleBy: '2026-09-10', escalatedOn: null, resolution: null, settledBy: null },
    ...{ settledAt: null, journalId: null, note: null, involved: false },
    ...over,
  });
  const settled = { open: false, foundOn: '2026-09-03', settledAt: '2026-09-04T09:20:00Z' };
  return {
    ...state,
    settlementAccounts,
    treasuryTransfers: bankMovementsSeed()
      .filter(({ id }) => id === MOVEMENT_IDS.late)
      .map((movement) => ({ ...movement, id: MOVEMENT_IDS.overdue })),
    statements: statements?.map((one) => ({ ...one, uploadedBy: importedBy })),
    paymentFiles: state.paymentFiles?.map((file) => ({
      ...file,
      decidedBy: file.decidedBy === null ? null : IDS.checker,
    })),
    differences: [
      difference({
        ...{ id: DIFFERENCE_IDS.file, problem: 'UNEXPLAINED_OUT', foundOn: '2026-09-04' },
        ...{ settleBy: '2026-09-05', escalatedOn: '2026-09-06' },
        lineId: line('OUT', '3760.00', 'BULK PAYMENTS'),
      }),
      difference({
        ...{ id: DIFFERENCE_IDS.interest, problem: 'UNEXPLAINED_IN' },
        lineId: line('IN', '105.00', 'INTEREST AUG'),
      }),
      difference({
        ...{ id: DIFFERENCE_IDS.receipt, problem: 'UNEXPLAINED_IN' },
        lineId: line('IN', '7500.00', 'TRANSFER'),
      }),
      difference({
        ...{ id: DIFFERENCE_IDS.amount, problem: 'AMOUNT_DIFFERS' },
        record: { kind: 'RECEIPT', id: RECEIPT_IDS.bank },
        lineId: line('IN', '3900.00', 'DEP GF-000005'),
      }),
      difference({
        ...{ id: DIFFERENCE_IDS.notShown, problem: 'NOT_ON_STATEMENT' },
        record: { kind: 'PAYOUT', id: PAYOUT_IDS.sent },
      }),
      difference({
        ...{ id: DIFFERENCE_IDS.transfer, problem: 'TRANSFER_OVERDUE', settleBy: null },
        record: { kind: 'TRANSFER', id: MOVEMENT_IDS.overdue },
      }),
      difference({
        ...{ id: DIFFERENCE_IDS.balance, problem: 'BALANCE_DIFFERS' },
        ...{ accountId: SETTLEMENT_IDS.float, statementId: STATEMENT_IDS.settled },
      }),
      difference({
        ...{ id: DIFFERENCE_IDS.settled, problem: 'UNEXPLAINED_OUT', ...settled },
        ...{ resolution: 'PROVIDER_CORRECTED', settledBy: IDS.jane, involved: true },
        note: 'The bank took the charge twice and gave one back on 3 September.',
        lineId: line('OUT', '60.00', 'CHARGES', 'IGNORED'),
      }),
      difference({
        ...{ id: DIFFERENCE_IDS.settledItself, problem: 'NOT_ON_STATEMENT', ...settled },
        record: { kind: 'RECEIPT', id: RECEIPT_IDS.bank },
      }),
    ],
    statementLines: [...(statementLines ?? []), ...lines],
    tenantSettings: independent
      ? state.tenantSettings
      : [
          ...state.tenantSettings,
          {
            organisationId: IDS.greenfield,
            key: 'require_maker_checker_for_payment_exceptions',
            value: 'false',
            valueType: 'BOOLEAN',
            sensitive: false,
          },
        ],
  };
}

// #577: money nobody recognises (V119), in the 5f block.
export const UNIDENTIFIED_IDS = {
  /** 3,200.00 into the float, three days late; one answer was rejected. */
  late: '5f000000-0000-4000-8000-000000001601',
  /** 4,500.00, which a colleague says is Daudi's. */
  asked: '5f000000-0000-4000-8000-000000001602',
  /** 60,000.00, which Jane says is the tea factory's. */
  own: '5f000000-0000-4000-8000-000000001603',
  /** The 7,500.00 of receipt R00000012. */
  new: '5f000000-0000-4000-8000-000000001604',
  found: '5f000000-0000-4000-8000-000000001605',
  sentBack: '5f000000-0000-4000-8000-000000001606',
} as const;

function unidentifiedScenario(secondPerson = true): RunState {
  const state = withAdminPermission(
    receiptsScenario(),
    ...['suspense.resolve', 'suspense.approve', 'journal.view', 'employer.view'],
  );
  const template = state.receipts?.find(({ id }) => id === RECEIPT_IDS.unknown);
  if (!template) throw new Error('Nobody knows whose R00000012 is.');
  const receipts: FakeReceipt[] = [];
  const came = (
    number: number,
    amount: string,
    businessDate: string,
    payer: string,
    over: Partial<FakeReceipt> = {},
  ): string => {
    const id = `5f000000-0000-4000-8000-${String(1620 + number).padStart(12, '0')}`;
    receipts.push({
      ...{ ...template, id, amount, payer, businessDate, valueDate: businessDate },
      ...{ number: `R000000${String(20 + number)}`, reference: `FT2624${String(number)}UM7` },
      ...{ recordedAt: `${businessDate}T07:30:00Z`, ...over },
    });
    return id;
  };
  const claim = (
    number: number,
    over: Pick<FakeSuspenseClaim, 'kind' | 'reason'> & Partial<FakeSuspenseClaim>,
  ): FakeSuspenseClaim => ({
    id: `5f000000-0000-4000-8000-${String(1640 + number).padStart(12, '0')}`,
    ...{ memberId: null, employerId: null, refundReference: null, status: 'PENDING' },
    ...{ requestedBy: IDS.checker, requestedAt: '2026-09-07T06:00:00Z', decidedBy: null },
    ...{ decidedAt: null, decisionReason: null },
    ...over,
  });
  const waits = {
    status: 'OPEN',
    settleBy: '2026-09-11',
    escalatedOn: null,
    closedOn: null,
  } as const;
  const decided = {
    ...{ requestedAt: '2026-09-04T09:00:00Z', decidedBy: IDS.jane },
    decidedAt: '2026-09-04T12:00:00Z',
  };
  return {
    ...state,
    settlementAccounts: settlementAccountsSeed(IDS.checker),
    suspenseItems: [
      {
        ...{ ...waits, id: UNIDENTIFIED_IDS.late, openedOn: '2026-09-01' },
        ...{ settleBy: '2026-09-04', escalatedOn: '2026-09-05' },
        receiptId: came(1, '3200', '2026-09-01', 'J MWANGI', {
          ...{ channel: 'MOBILE_MONEY', accountId: SETTLEMENT_IDS.float },
        }),
        claims: [
          claim(1, {
            ...{ kind: 'IDENTIFY', memberId: MEMBER_IDS.esther, status: 'REJECTED', ...decided },
            reason: 'She pays on this day every month.',
            decisionReason: 'Esther says she paid nothing in September.',
          }),
        ],
      },
      {
        ...{ ...waits, id: UNIDENTIFIED_IDS.asked, openedOn: '2026-09-04' },
        receiptId: came(2, '4500', '2026-09-04', 'DAUDI K SHARES'),
        claims: [
          claim(2, {
            ...{ kind: 'IDENTIFY', memberId: MEMBER_IDS.daudi },
            reason: 'Daudi brought the bank slip to the counter.',
          }),
        ],
      },
      {
        ...{ ...waits, id: UNIDENTIFIED_IDS.own, openedOn: '2026-09-04' },
        receiptId: came(3, '60000', '2026-09-04', 'KTF SALARIES AUG'),
        claims: [
          claim(3, {
            ...{ kind: 'EMPLOYER', employerId: EMPLOYER_IDS.tea, requestedBy: IDS.jane },
            reason: 'Their accountant confirmed it by phone.',
          }),
        ],
      },
      {
        ...{ ...waits, id: UNIDENTIFIED_IDS.new, openedOn: '2026-09-07' },
        ...{ receiptId: RECEIPT_IDS.unknown, claims: [] },
      },
      {
        ...{ id: UNIDENTIFIED_IDS.found, status: 'IDENTIFIED', openedOn: '2026-09-02' },
        ...{ settleBy: '2026-09-07', escalatedOn: null, closedOn: '2026-09-04' },
        receiptId: came(4, '1500', '2026-09-02', 'ESTHER', {
          ...{ status: 'ALLOCATED', memberId: MEMBER_IDS.esther },
        }),
        claims: [
          claim(4, {
            ...{ kind: 'IDENTIFY', memberId: MEMBER_IDS.esther, status: 'APPROVED', ...decided },
            reason: 'She sent a photo of the slip.',
          }),
        ],
      },
      {
        ...{ id: UNIDENTIFIED_IDS.sentBack, status: 'REFUNDED', openedOn: '2026-09-02' },
        ...{ settleBy: '2026-09-07', escalatedOn: null, closedOn: '2026-09-04' },
        receiptId: came(5, '820', '2026-09-02', 'WRONG ACCOUNT', {
          ...{ status: 'REVERSED', reversedAt: '2026-09-04T12:00:00Z' },
        }),
        claims: [
          claim(5, {
            ...{ kind: 'REFUND', refundReference: 'FT26247RV2', status: 'APPROVED', ...decided },
            reason: 'The bank wrote that the sender took it back.',
          }),
        ],
      },
    ],
    receipts: [...receipts, ...(state.receipts ?? [])],
    tenantSettings: secondPerson
      ? state.tenantSettings
      : [
          ...state.tenantSettings,
          {
            organisationId: IDS.greenfield,
            key: 'require_maker_checker_for_suspense_resolutions',
            value: 'false',
            valueType: 'BOOLEAN',
            sensitive: false,
          },
        ],
  };
}

/** What was asked to be undone: a colleague's waits, for a receipt Jane didn't record. */
export const UNDO_RECEIPT_IDS = {
  /** Cash the second checker took by mistake at the side window; who asks is the scenario's. */
  asked: '5f000000-0000-4000-8000-000000000421',
  /** Taken there too, with nobody asking. */
  open: '5f000000-0000-4000-8000-000000000422',
  /** Taken on an earlier day of the front counter, which is closed. */
  closed: '5f000000-0000-4000-8000-000000000423',
} as const;

function undoScenario(askedBy: string | null = IDS.checker, secondPerson = true): RunState {
  const state = withAdminPermission(
    receiptsScenario(),
    ...['receipt.request_reversal', 'receipt.approve_reversal', 'journal.reverse'],
  );
  const sessions = state.tillSessions ?? [];
  const side = sessions.find(({ tillId, status }) => tillId === TILL_IDS.done && status === 'OPEN');
  const past = sessions.find(({ status }) => status === 'CLOSED');
  if (!side || !past) throw new Error('There is an open till and a closed day.');
  const template = state.receipts?.find(({ id }) => id === RECEIPT_IDS.daudi);
  if (!template) throw new Error('Daudi paid.');
  const cash = (
    over: Pick<FakeReceipt, 'id' | 'number' | 'amount' | 'recordedAt'> & Partial<FakeReceipt>,
  ): FakeReceipt => ({
    ...template,
    ...{ sessionId: side.id, recordedBy: IDS.checker, payer: null, reference: over.number },
    parts: template.parts
      .slice(1, 2)
      .map((part) => ({ ...part, id: over.id.replace('0004', '0009'), amount: over.amount })),
    ...over,
  });
  const request = (over: Partial<FakeUndoRequest> & { id: string }): FakeUndoRequest => ({
    ...{ organisationId: IDS.greenfield, receiptId: RECEIPT_IDS.bank, outcome: null },
    ...{ requestReason: 'The slip belongs to somebody else.', status: 'REJECTED' },
    ...{ requestedBy: IDS.jane, requestedAt: '2026-09-04T09:00:00Z', decidedBy: IDS.checker },
    ...{ decidedAt: '2026-09-04T09:30:00Z', decisionReason: null, selfApproved: false },
    ...over,
  });
  return {
    ...state,
    receipts: [
      ...(state.receipts ?? []),
      cash({
        ...{ id: UNDO_RECEIPT_IDS.asked, number: 'R00000107', amount: '4000' },
        recordedAt: '2026-09-07T08:30:00Z',
      }),
      cash({
        ...{ id: UNDO_RECEIPT_IDS.open, number: 'R00000108', amount: '1500' },
        recordedAt: '2026-09-07T08:35:00Z',
      }),
      cash({
        ...{ id: UNDO_RECEIPT_IDS.closed, number: 'R00000090', amount: '700' },
        ...{ sessionId: past.id, businessDate: past.businessDate, valueDate: past.businessDate },
        recordedAt: `${past.businessDate}T08:00:00Z`,
      }),
    ],
    undoRequests: [
      request({
        id: '5f000000-0000-4000-8000-000000000901',
        decisionReason: 'The bank slip has her number.',
      }),
      request({
        ...{ id: '5f000000-0000-4000-8000-000000000902', receiptId: RECEIPT_IDS.undone },
        ...{ status: 'APPROVED', outcome: 'REVERSED', requestReason: 'Counted twice.' },
        ...{ requestedAt: '2026-09-07T06:42:00Z', decidedAt: '2026-09-07T06:45:00Z' },
      }),
      ...(askedBy === null
        ? []
        : [
            request({
              ...{ id: '5f000000-0000-4000-8000-000000000903', status: 'PENDING' },
              ...{ receiptId: UNDO_RECEIPT_IDS.asked, requestedBy: askedBy },
              ...{ requestedAt: '2026-09-07T08:40:00Z', decidedBy: null, decidedAt: null },
              requestReason: 'Typed 4,000 instead of 400.',
            }),
          ]),
    ],
    ...(!secondPerson && {
      tenantSettings: [
        ...state.tenantSettings,
        {
          organisationId: IDS.greenfield,
          ...{ key: 'require_maker_checker_for_receipt_reversals', value: 'false' },
          ...{ valueType: 'BOOLEAN', sensitive: false },
        },
      ],
    }),
  };
}

/** The receipts, with the accounts money arrives in. */
const moneyInScenario = (): RunState => ({
  ...withAdminPermission(receiptsScenario(), 'employer.view'),
  settlementAccounts: settlementAccountsSeed(IDS.checker),
});

export const CHEQUE_IDS = {
  waiting: '5f000000-0000-4000-8000-000000000701',
  /** Recorded by Jane. */
  own: '5f000000-0000-4000-8000-000000000702',
  cleared: '5f000000-0000-4000-8000-000000000703',
  bounced: '5f000000-0000-4000-8000-000000000704',
  /** The institution's own. */
  issued: '5f000000-0000-4000-8000-000000000705',
  /** Where a member's cheque waits at Head Office. */
  clearing: '5f000000-0000-4000-8000-000000000709',
} as const;

/** The receipts, with a member's cheque in each state and one the institution drew. */
function chequesScenario(): RunState {
  const base = withAdminPermission(moneyInScenario(), 'receipt.approve_reversal', 'bylaw.view');
  const accounts = settlementAccountsSeed(IDS.checker);
  const last = accounts.at(-1);
  if (!last) throw new Error('There are accounts.');
  const cheque = (
    over: Pick<FakeCheque, 'id' | 'chequeNumber'> & Partial<FakeCheque>,
  ): FakeCheque => ({
    ...{ organisationId: IDS.greenfield, direction: 'IN', status: 'RECEIVED', payoutId: null },
    ...{ accountId: SETTLEMENT_IDS.bank, bankCode: '01', chequeDate: '2026-09-02', drawer: null },
    ...{ receiptId: over.id.replace('0000000007', '0000000008'), settledOn: null },
    ...{ bounceReason: null, bounceFee: null, bounceFeePaid: null },
    ...over,
  });
  const receipt = (
    { receiptId, chequeNumber }: FakeCheque,
    over: Pick<FakeReceipt, 'number' | 'amount' | 'memberId' | 'recordedAt'> & Partial<FakeReceipt>,
  ): FakeReceipt => ({
    ...{ id: receiptId ?? '', organisationId: IDS.greenfield, channel: 'CHEQUE' },
    ...{ branchId: IDS.headOffice, accountId: CHEQUE_IDS.clearing, sessionId: null },
    ...{ employerId: null, businessDate: '2026-09-04', valueDate: '2026-09-04', payer: null },
    ...{ status: 'UNCLEARED', byPolicy: true, recordedBy: IDS.checker, reversedAt: null },
    ...{ reference: `CHEQUE:01:${chequeNumber}:${over.memberId ?? ''}`, parts: [] },
    ...over,
  });
  const waiting = cheque({ id: CHEQUE_IDS.waiting, chequeNumber: '000184', drawer: 'Umoja Farm' });
  const own = cheque({ id: CHEQUE_IDS.own, chequeNumber: '000077' });
  const cleared = cheque({
    ...{ id: CHEQUE_IDS.cleared, chequeNumber: '551200', status: 'CLEARED' },
    settledOn: '2026-09-04',
  });
  const bounced = cheque({
    ...{ id: CHEQUE_IDS.bounced, chequeNumber: '009931', status: 'BOUNCED' },
    ...{ settledOn: '2026-09-04', bounceReason: 'INSUFFICIENT_FUNDS' },
    ...{ bounceFee: '500', bounceFeePaid: '200' },
  });
  return {
    ...base,
    bylaws: bylawsScenario().bylaws,
    settlementAccounts: [
      ...accounts,
      {
        ...last,
        ...{ id: CHEQUE_IDS.clearing, code: 'CHEQUES_IN', name: 'Cheques waiting to clear' },
        ...{ status: 'APPROVED', decisionReason: null },
      },
    ],
    cheques: [
      cleared,
      bounced,
      cheque({
        ...{ id: CHEQUE_IDS.issued, chequeNumber: '700001', direction: 'OUT', status: 'ISSUED' },
        ...{ receiptId: null, payoutId: '5f000000-0000-4000-8000-000000000799', bankCode: null },
      }),
      waiting,
      own,
    ],
    receipts: [
      ...(base.receipts ?? []),
      receipt(cleared, {
        ...{ number: 'R00000021', amount: '8000', memberId: MEMBER_IDS.esther },
        ...{ status: 'ALLOCATED', recordedAt: '2026-09-01T08:00:00Z' },
      }),
      receipt(bounced, {
        ...{ number: 'R00000022', amount: '15000', memberId: MEMBER_IDS.daudi },
        ...{ status: 'BOUNCED', recordedAt: '2026-09-01T09:00:00Z' },
      }),
      receipt(waiting, {
        ...{ number: 'R00000023', amount: '45000', memberId: MEMBER_IDS.daudi },
        recordedAt: '2026-09-04T08:20:00Z',
      }),
      receipt(own, {
        ...{ number: 'R00000024', amount: '2500', memberId: MEMBER_IDS.esther },
        ...{ recordedBy: IDS.jane, recordedAt: '2026-09-04T09:20:00Z' },
      }),
    ],
  };
}

/** Jane has the front counter open, the second checker the vault and the side window. */
function myTillScenario(
  day: Partial<FakeTillSession> = {},
  till: Partial<FakeTill> = {},
  denominations: string | null = '1000,500,200,100,50,20,10,5,1,0.5',
): RunState {
  const base = withAdminPermission(tillsScenario(), ...MY_TILL_CODES);
  const [first, ...others] = tillSessionsSeed(IDS.checker);
  if (!first) throw new Error('The tills have a first day.');
  const front = { ...first, tellerId: IDS.jane, ...day };
  const sessions = others
    .filter(({ businessDate, tillId }) => businessDate !== '2026-09-07' || tillId === TILL_IDS.done)
    .map((session) =>
      session.tillId === TILL_IDS.done
        ? {
            ...session,
            ...{ status: 'OPEN' as const, expected: null, counted: null, denominations: null },
            closedAt: null,
          }
        : session,
    );
  const vaultDay: FakeTillSession = {
    ...first,
    ...{ id: '5f000000-0000-4000-8000-000000000109', tillId: TILL_IDS.vault },
    openingBalance: '895000',
  };
  return {
    ...base,
    tills: tillsSeed().map((seeded) =>
      seeded.id === TILL_IDS.open
        ? { ...seeded, cashBalance: '63250.5', ...till }
        : seeded.id === TILL_IDS.done
          ? { ...seeded, cashBalance: '41000' }
          : seeded,
    ),
    tillSessions: [front, vaultDay, ...sessions],
    tillMovements: movementsSeed(front.id),
    cashTransfers: transfersSeed(),
    ...(denominations !== null && {
      tenantSettings: [
        ...base.tenantSettings,
        {
          organisationId: IDS.greenfield,
          ...{ key: 'cash_denominations', value: denominations },
          ...{ valueType: 'STRING', sensitive: false },
        },
      ],
    }),
  };
}

/** The front counter's holder asked to send all of its cash to the vault. */
function ownTransferScenario(secondPerson: boolean): RunState {
  const state = myTillScenario();
  const [seeded] = transfersSeed();
  if (!seeded) throw new Error('There is a first transfer.');
  const own: FakeCashTransfer = {
    ...seeded,
    ...{ id: TRANSFER_IDS.own, fromTillId: TILL_IDS.open, toTillId: TILL_IDS.vault },
    ...{ amount: '20000', status: 'PENDING', requestReason: null, requestedBy: IDS.jane },
    ...{ requestedAt: '2026-09-07T09:40:00Z', decidedBy: null, decidedAt: null },
    ...{ selfApproved: false, receivedBy: null, receivedAt: null, journalEntryId: null },
  };
  return {
    ...state,
    cashTransfers: [...(state.cashTransfers ?? []), own],
    ...(!secondPerson && {
      tenantSettings: [
        ...state.tenantSettings,
        {
          organisationId: IDS.greenfield,
          ...{ key: 'require_maker_checker_for_cash_transfers', value: 'false' },
          ...{ valueType: 'BOOLEAN', sensitive: false },
        },
      ],
    }),
  };
}

/** Money between the vault, the bank and the float (platform #576), in the 5f block. */
export const MOVEMENT_IDS = {
  /** From the vault to the bank, asked for by the second checker. */
  asked: '5f000000-0000-4000-8000-000000001701',
  /** From the bank to the float, asked for by whoever signs in. */
  own: '5f000000-0000-4000-8000-000000001702',
  /** From the vault to the bank, approved. */
  ready: '5f000000-0000-4000-8000-000000001703',
  /** From the bank to the float: a statement shows it, three days late. */
  late: '5f000000-0000-4000-8000-000000001704',
  /** From the bank to the vault. */
  cash: '5f000000-0000-4000-8000-000000001705',
  /** From the float to the bank, whose statement doesn't show it. */
  notShown: '5f000000-0000-4000-8000-000000001706',
  arrived: '5f000000-0000-4000-8000-000000001707',
  /** The one the differences are about. */
  overdue: '5f000000-0000-4000-8000-000000001590',
} as const;

function bankMovementsSeed(): FakeTreasuryTransfer[] {
  const vault = { kind: 'VAULT', id: TILL_IDS.vault } as const;
  const bank = { kind: 'ACCOUNT', id: SETTLEMENT_IDS.bank } as const;
  const float = { kind: 'ACCOUNT', id: SETTLEMENT_IDS.float } as const;
  const movement = (
    over: Pick<FakeTreasuryTransfer, 'id' | 'from' | 'to' | 'amount'> &
      Partial<FakeTreasuryTransfer>,
  ): FakeTreasuryTransfer => ({
    ...{ organisationId: IDS.greenfield, status: 'PENDING', expectedOn: '2026-09-08' },
    ...{ requestReason: null, requestedBy: IDS.checker, requestedAt: '2026-09-07T06:00:00Z' },
    ...{ decidedBy: null, decidedAt: null, decisionReason: null, selfApproved: false },
    ...{ reference: null, sentBy: null, sentJournalId: null, receivedBy: null },
    ...{ receivedAt: null, receivedJournalId: null, cancelledBy: null, cancelledAt: null },
    cancelReason: null,
    ...over,
  });
  const approved = { status: 'APPROVED', decidedBy: IDS.jane } as const;
  const sent = {
    status: 'SENT',
    decidedBy: IDS.jane,
    sentBy: IDS.checker,
    sentJournalId: '5f000000-0000-4000-8000-000000001791',
  } as const;
  return [
    movement({
      ...{ id: MOVEMENT_IDS.asked, from: vault, to: bank, amount: '400000' },
      ...{ requestReason: 'More than the vault may keep.', requestedAt: '2026-09-07T09:30:00Z' },
    }),
    movement({
      ...{ id: MOVEMENT_IDS.own, from: bank, to: float, amount: '50000' },
      ...{ requestedBy: IDS.jane, requestedAt: '2026-09-07T09:10:00Z' },
    }),
    movement({
      ...{ id: MOVEMENT_IDS.ready, from: vault, to: bank, amount: '75000', ...approved },
      ...{ decidedAt: '2026-09-07T08:40:00Z', requestedAt: '2026-09-07T08:20:00Z' },
    }),
    movement({
      ...{ id: MOVEMENT_IDS.cash, from: bank, to: vault, amount: '60000', ...sent },
      ...{ expectedOn: '2026-09-07', requestedAt: '2026-09-07T07:00:00Z' },
      ...{ decidedAt: '2026-09-07T07:05:00Z', reference: 'CHQ 000771' },
    }),
    movement({
      ...{ id: MOVEMENT_IDS.notShown, from: float, to: bank, amount: '30000', ...sent },
      ...{ expectedOn: '2026-09-07', requestedAt: '2026-09-06T07:00:00Z' },
      decidedAt: '2026-09-06T07:05:00Z',
    }),
    movement({
      ...{ id: MOVEMENT_IDS.late, from: bank, to: float, amount: '500000', ...sent },
      ...{ expectedOn: '2026-09-04', requestedAt: '2026-09-03T07:00:00Z' },
      ...{ decidedAt: '2026-09-03T07:05:00Z', reference: 'FT26246FL01' },
    }),
    movement({
      ...{ id: MOVEMENT_IDS.arrived, from: vault, to: bank, amount: '300000', ...sent },
      ...{ status: 'RECEIVED', expectedOn: '2026-09-02', requestedAt: '2026-09-01T07:00:00Z' },
      ...{ decidedAt: '2026-09-01T07:05:00Z', receivedBy: IDS.jane },
      ...{ receivedAt: '2026-09-02T08:00:00Z' },
      receivedJournalId: '5f000000-0000-4000-8000-000000001792',
    }),
  ];
}

/** Whoever signs in holds the vault. */
function movementsScenario(): RunState {
  const base = statementsScenario();
  const state = withAdminPermission(
    base,
    ...['till.view', 'till.manage', 'till_session.supervise', 'journal.reverse'],
    ...MY_TILL_CODES,
  );
  const [first] = tillSessionsSeed(IDS.checker);
  if (!first) throw new Error('The tills have a first day.');
  return {
    ...state,
    settlementAccounts: state.settlementAccounts?.map((account) => {
      if (account.id === SETTLEMENT_IDS.bank) return { ...account, balance: '1284650' };
      if (account.id !== SETTLEMENT_IDS.float) return account;
      return { ...account, floatMinimum: '100000', balance: '62400' };
    }),
    tills: tillsSeed(),
    tillSessions: [
      first,
      {
        ...{ ...first, id: '5f000000-0000-4000-8000-000000000109', tillId: TILL_IDS.vault },
        ...{ tellerId: IDS.jane, openingBalance: '895000' },
      },
    ],
    tillMovements: [],
    treasuryTransfers: bankMovementsSeed(),
    statementLines: [
      ...(state.statementLines ?? []),
      {
        ...{ id: '5f000000-0000-4000-8000-000000001781', statementId: STATEMENT_IDS.settled },
        ...{ lineNumber: 9, bookedOn: '2026-09-05', direction: 'IN', amount: '500000.00' },
        ...{ reference: 'QX77FLOAT', details: 'FLOAT TOP UP', counterparty: null },
        ...{ memberNumber: null, result: 'UNMATCHED' },
      },
    ],
  };
}

// #553: the share products and their terms (V101), in the 5a block.
export const SHARE_IDS = {
  ordinary: '5a000000-0000-4000-8000-000000000001',
  savers: '5a000000-0000-4000-8000-000000000002',
  /** Created, with no terms yet. */
  school: '5a000000-0000-4000-8000-000000000003',
  ordinaryFirst: '5a000000-0000-4000-8000-000000000011',
  ordinaryApproved: '5a000000-0000-4000-8000-000000000012',
  saversApproved: '5a000000-0000-4000-8000-000000000013',
  /** The pending version of `shares-pending` and its like. */
  ordinaryPending: '5a000000-0000-4000-8000-000000000014',
  mappingSet: '5a000000-0000-4000-8000-000000000021',
  otherMappingSet: '5a000000-0000-4000-8000-000000000022',
} as const;

function shareTerms(
  overrides: Partial<FakeShareProductVersion> &
    Pick<
      FakeShareProductVersion,
      'id' | 'productId' | 'versionNumber' | 'status' | 'effectiveFrom' | 'parValue' | 'minimumPaid'
    >,
): FakeShareProductVersion {
  const pending = overrides.status === 'PENDING';
  return {
    effectiveTo: null,
    transferable: true,
    refundRule: 'NEVER',
    seizableOnDefault: false,
    mappingSetId: SHARE_IDS.mappingSet,
    regulatorApprovalReference: null,
    proposedBy: IDS.checker,
    proposedAt: '2026-07-02T09:00:00Z',
    decidedBy: pending ? null : IDS.jane,
    decidedAt: pending ? null : '2026-07-03T09:00:00Z',
    decisionReason: null,
    rowVersion: pending ? 0 : 1,
    ...overrides,
  };
}

/** The by-laws of `bylaws`, whose least share capital is KES 20,000, and three products: one
 * compulsory with two versions, one voluntary with one, and one without terms. */
function sharesScenario(pendingProposer?: string): RunState {
  const state = withAdminPermission(
    bylawsScenario(),
    'account_mapping.view',
    'share_product.view',
    'share_product.propose',
    'share_product.approve',
  );
  const product = (id: string, code: string, name: string, compulsory: boolean) => ({
    id,
    organisationId: IDS.greenfield,
    code,
    name,
    shareClass: compulsory ? ('COMPULSORY' as const) : ('VOLUNTARY' as const),
    currencyCode: 'KES',
    createdAt: '2026-06-01T08:00:00Z',
  });
  const mappingSet = (id: string, code: string, name: string) => ({
    id,
    code,
    name,
    description: null,
    status: 'APPROVED',
    statusReason: null,
    createdBy: IDS.checker,
    submittedBy: IDS.checker,
    submittedAt: '2026-06-01T08:00:00Z',
    decidedBy: IDS.jane,
    decidedAt: '2026-06-01T09:00:00Z',
    retiredBy: null,
    retiredAt: null,
    rowVersion: 2,
    mappings: {},
  });
  const versions = [
    shareTerms({
      id: SHARE_IDS.ordinaryFirst,
      productId: SHARE_IDS.ordinary,
      versionNumber: 1,
      status: 'SUPERSEDED',
      effectiveFrom: '2025-01-01',
      effectiveTo: '2025-12-31',
      parValue: '50',
      minimumPaid: '10000',
    }),
    shareTerms({
      id: SHARE_IDS.ordinaryApproved,
      productId: SHARE_IDS.ordinary,
      versionNumber: 2,
      status: 'APPROVED',
      effectiveFrom: '2026-01-01',
      parValue: '100',
      minimumPaid: '20000',
      regulatorApprovalReference: 'REG/2025/114',
    }),
    shareTerms({
      id: SHARE_IDS.saversApproved,
      productId: SHARE_IDS.savers,
      versionNumber: 1,
      status: 'APPROVED',
      effectiveFrom: '2026-01-01',
      parValue: '500',
      minimumPaid: '0',
      seizableOnDefault: true,
    }),
  ];
  if (pendingProposer !== undefined) {
    versions.push(
      shareTerms({
        id: SHARE_IDS.ordinaryPending,
        productId: SHARE_IDS.ordinary,
        versionNumber: 3,
        status: 'PENDING',
        effectiveFrom: '2027-01-01',
        parValue: '100',
        minimumPaid: '25000',
        transferable: false,
        regulatorApprovalReference: 'REG/2026/031',
        proposedBy: pendingProposer,
      }),
    );
  }
  return {
    ...state,
    mappingSets: [
      mappingSet(SHARE_IDS.mappingSet, 'SHARES', 'Member shares'),
      mappingSet(SHARE_IDS.otherMappingSet, 'SHARES-2', 'Member shares, second set'),
    ],
    shareProducts: [
      product(SHARE_IDS.ordinary, 'ORDINARY', 'Ordinary shares', true),
      product(SHARE_IDS.savers, 'SAVERS', 'Savers shares', false),
      product(SHARE_IDS.school, 'SCHOOL', 'School shares', false),
    ],
    shareProductVersions: versions,
    sharePack: { compulsory_shares_seizable: false, share_terms_increase_requires_approval: true },
  };
}

/** `deposit_product` and `deposit_product_version` (V126), in the 60 block. */
export const DEPOSIT_IDS = {
  deposits: '60000000-0000-4000-8000-000000000001',
  ordinary: '60000000-0000-4000-8000-000000000002',
  fixed: '60000000-0000-4000-8000-000000000003',
  /** Created, with no rules yet. */
  holiday: '60000000-0000-4000-8000-000000000004',
  depositsApproved: '60000000-0000-4000-8000-000000000011',
  ordinaryFirst: '60000000-0000-4000-8000-000000000012',
  ordinaryApproved: '60000000-0000-4000-8000-000000000013',
  fixedApproved: '60000000-0000-4000-8000-000000000014',
  /** The pending versions of `deposits-pending` and its like. */
  ordinaryPending: '60000000-0000-4000-8000-000000000015',
  fixedPending: '60000000-0000-4000-8000-000000000016',
  mappingSet: '60000000-0000-4000-8000-000000000021',
  /** Approved, and mapping no account for deposits. */
  otherMappingSet: '60000000-0000-4000-8000-000000000022',
} as const;

type DepositTerms = FakeDepositProductVersion['terms'];
const SAVINGS_TERMS: DepositTerms = {
  effectiveFrom: '2026-01-01',
  dayCount: 'ACTUAL_365',
  mappingSetId: DEPOSIT_IDS.mappingSet,
  minimumInterestBalance: '1000',
  interestPayment: 'MONTHLY',
  rateTiers: [
    { from: '0', rate: '2' },
    { from: '50000', rate: '4' },
  ],
  tierMethod: 'WHOLE',
  minimumBalance: '500',
  withdrawalLimitCount: 4,
  withdrawalsFrom: null,
  withdrawalsTo: null,
  charges: { withdrawal: '30', monthly: null, belowMinimum: '50' },
  dormancyMonths: 12,
  termMonthsMin: null,
  termMonthsMax: null,
  callNoticeDays: null,
  earlyInterestPercent: null,
};
const FIXED_TERMS: DepositTerms = {
  ...SAVINGS_TERMS,
  minimumInterestBalance: '0',
  interestPayment: 'AT_MATURITY',
  rateTiers: [
    { from: '0', rate: '7' },
    { from: '500000', rate: '8.5' },
  ],
  minimumBalance: '0',
  withdrawalLimitCount: null,
  charges: null,
  dormancyMonths: null,
  termMonthsMin: 3,
  termMonthsMax: 24,
  earlyInterestPercent: '50',
};

function depositRules(
  overrides: Partial<FakeDepositProductVersion> &
    Pick<FakeDepositProductVersion, 'id' | 'productId' | 'versionNumber' | 'status' | 'terms'>,
): FakeDepositProductVersion {
  const pending = overrides.status === 'PENDING';
  return {
    effectiveTo: null,
    proposedBy: IDS.checker,
    proposedAt: '2026-07-02T09:00:00Z',
    decidedBy: pending ? null : IDS.jane,
    decidedAt: pending ? null : '2026-07-03T09:00:00Z',
    decisionReason: null,
    rowVersion: pending ? 0 : 1,
    ...overrides,
  };
}

/** One product of member deposits, and three of savings: ordinary with two versions, fixed with one,
 * and holiday savings without rules. Payments go through receipts, which deposits need. */
function depositsScenario(pendingProposer?: string): RunState {
  const state = withAdminPermission(
    greenfieldTenant(),
    'account_mapping.view',
    'bosa_product.view',
    'bosa_product.propose',
    'bosa_product.approve',
    'savings_product.view',
    'savings_product.propose',
    'savings_product.approve',
  );
  const product = (
    id: string,
    code: string,
    name: string,
    productType: FakeDepositProductType,
  ): FakeDepositProduct => ({
    id,
    organisationId: IDS.greenfield,
    code,
    name,
    productType,
    currencyCode: 'KES',
    createdAt: '2026-06-01T08:00:00Z',
  });
  const mappingSet = (id: string, code: string, name: string, roles: readonly string[]) => ({
    id,
    code,
    name,
    description: null,
    status: 'APPROVED',
    statusReason: null,
    createdBy: IDS.checker,
    submittedBy: IDS.checker,
    submittedAt: '2026-06-01T08:00:00Z',
    decidedBy: IDS.jane,
    decidedAt: '2026-06-01T09:00:00Z',
    retiredBy: null,
    retiredAt: null,
    rowVersion: 2,
    mappings: Object.fromEntries(roles.map((role) => [role, `account of ${role}`])),
  });
  const { deposits, ordinary, fixed, holiday } = DEPOSIT_IDS;
  const versions = [
    depositRules({
      id: DEPOSIT_IDS.depositsApproved,
      productId: deposits,
      versionNumber: 1,
      status: 'APPROVED',
      terms: {
        ...SAVINGS_TERMS,
        interestPayment: 'YEARLY',
        rateTiers: [],
        tierMethod: null,
        minimumBalance: '0',
        withdrawalLimitCount: null,
        charges: null,
        dormancyMonths: null,
      },
    }),
    depositRules({
      id: DEPOSIT_IDS.ordinaryFirst,
      productId: ordinary,
      versionNumber: 1,
      status: 'SUPERSEDED',
      effectiveTo: '2025-12-31',
      terms: {
        ...SAVINGS_TERMS,
        effectiveFrom: '2025-01-01',
        rateTiers: [{ from: '0', rate: '3' }],
        charges: null,
      },
    }),
    depositRules({
      id: DEPOSIT_IDS.ordinaryApproved,
      productId: ordinary,
      versionNumber: 2,
      status: 'APPROVED',
      terms: SAVINGS_TERMS,
    }),
    depositRules({
      id: DEPOSIT_IDS.fixedApproved,
      productId: fixed,
      versionNumber: 1,
      status: 'APPROVED',
      terms: FIXED_TERMS,
    }),
  ];
  if (pendingProposer !== undefined) {
    versions.push(
      depositRules({
        id: DEPOSIT_IDS.ordinaryPending,
        productId: ordinary,
        versionNumber: 3,
        status: 'PENDING',
        proposedBy: pendingProposer,
        terms: {
          ...SAVINGS_TERMS,
          effectiveFrom: '2026-10-01',
          rateTiers: [
            { from: '0', rate: '2.5' },
            { from: '50000', rate: '4.5' },
          ],
          charges: { withdrawal: '35', monthly: null, belowMinimum: '50' },
        },
      }),
      depositRules({
        id: DEPOSIT_IDS.fixedPending,
        productId: fixed,
        versionNumber: 2,
        status: 'PENDING',
        proposedBy: pendingProposer,
        terms: { ...FIXED_TERMS, effectiveFrom: '2026-10-01', earlyInterestPercent: '40' },
      }),
    );
  }
  return {
    ...state,
    mappingSets: [
      mappingSet(DEPOSIT_IDS.mappingSet, 'DEPOSITS', 'Deposits and savings', [
        'MEMBER_DEPOSITS',
        'SAVINGS_DEPOSITS',
      ]),
      mappingSet(DEPOSIT_IDS.otherMappingSet, 'SHARES', 'Member shares', ['SHARE_CAPITAL']),
    ],
    depositProducts: [
      product(deposits, 'DEPOSITS', 'Monthly deposits', 'MEMBER_DEPOSIT'),
      product(ordinary, 'ORDINARY', 'Everyday savings', 'ORDINARY'),
      product(fixed, 'FIXED', 'Fixed deposit', 'FIXED'),
      product(holiday, 'HOLIDAY', 'Holiday savings', 'HOLIDAY'),
    ],
    depositProductVersions: versions,
    depositPack: {
      productTypesAllowed: [
        ...(['MEMBER_DEPOSIT', 'ORDINARY', 'TARGET'] as const),
        ...(['CHILDREN', 'HOLIDAY', 'FIXED', 'CALL'] as const),
      ],
    },
    tenantSettings: [...state.tenantSettings, storedSetting('payments_through_receipts', 'true')],
  };
}

/** `loan_product`, `loan_product_version` (V139) and `approval_policy` (V138), in the 64 block. */
export const LOAN_IDS = {
  normal: '64000000-0000-4000-8000-000000000001',
  emergency: '64000000-0000-4000-8000-000000000002',
  /** Created, with no rules yet. */
  school: '64000000-0000-4000-8000-000000000003',
  normalFirst: '64000000-0000-4000-8000-000000000011',
  normalApproved: '64000000-0000-4000-8000-000000000012',
  emergencyApproved: '64000000-0000-4000-8000-000000000013',
  /** In `loan-payouts` alone. */
  schoolApproved: '64000000-0000-4000-8000-000000000015',
  /** The pending version of `loans-pending` and its like. */
  normalPending: '64000000-0000-4000-8000-000000000014',
  mappingSet: '64000000-0000-4000-8000-000000000021',
  /** Approved, and mapping no account for loans. */
  otherMappingSet: '64000000-0000-4000-8000-000000000022',
  policy: '64000000-0000-4000-8000-000000000031',
  /** A policy of its own code that waits for a second person. */
  pendingPolicy: '64000000-0000-4000-8000-000000000032',
  /** On the board, with the checker's login. */
  boardMember: '64000000-0000-4000-8000-000000000041',
  /** The wife of the board member, whose end waits for approval. */
  relative: '64000000-0000-4000-8000-000000000042',
  pendingInsider: '64000000-0000-4000-8000-000000000043',
  formerManager: '64000000-0000-4000-8000-000000000044',
  capitalBefore: '64000000-0000-4000-8000-000000000051',
  capital: '64000000-0000-4000-8000-000000000052',
  pendingCapital: '64000000-0000-4000-8000-000000000053',
} as const;

const LOAN_TERMS: FakeLoanTerms = {
  amount_min: '5000',
  amount_max: '500000',
  interest: {
    method: 'REDUCING_ANNUITY',
    annual_rate: '12',
    late_interest: 'ACTUAL_BALANCE',
    day_count: 'ACTUAL_365',
  },
  repayment: {
    frequency: 'MONTHLY',
    instalments_min: 3,
    instalments_max: 36,
    principal_grace: 0,
    interest_grace: 0,
    due_day: 5,
    first_instalment_days: 15,
    rounding_step: '1',
    allocation_order: ['PENALTY', 'FEE', 'INTEREST', 'PRINCIPAL'],
    prepayment_mode: 'REDUCE_TERM',
  },
  appraisal: {
    rules: [
      { type: 'DEPOSIT_MULTIPLE', limit: '3' },
      { type: 'NET_PAY', limit: '33' },
      { type: 'TENURE', limit: '6' },
    ],
    route: ['APPRAISAL', 'EMPLOYER_CONFIRMATION'],
    new_member_months: 12,
  },
  security: [{ kind: 'DEPOSITS', cover_percent: '30' }],
  charges: [
    {
      code: 'PROCESSING',
      name: 'Processing fee',
      basis: 'PERCENT',
      value: '1',
      minimum: '200',
      maximum: '5000',
      timing: 'DEDUCTED',
      role: 'FEES',
    },
    {
      code: 'INSURANCE',
      name: 'Loan insurance',
      basis: 'PERCENT',
      value: '0.5',
      minimum: null,
      maximum: null,
      timing: 'DEDUCTED',
      role: 'INSURANCE_PAYABLE',
    },
  ],
  penalty: {
    basis: 'PERCENT',
    value: '5',
    base: 'INSTALMENT',
    grace_days: 7,
    monthly: true,
    maximum: '2000',
  },
  offer: { acceptance_methods: ['SIGNED_AGREEMENT'], days: 14 },
  top_up_allowed: true,
  tranches_allowed: false,
  authority_approval_reference: null,
  mapping_set_id: LOAN_IDS.mappingSet,
  approval_policy_id: LOAN_IDS.policy,
};

const lendingDecision = (
  status: FakeLendingDecision['status'],
  proposedBy: string = IDS.checker,
): FakeLendingDecision => ({
  status,
  proposedBy,
  proposedAt: '2026-07-02T09:00:00Z',
  decidedBy: status === 'PENDING' ? null : IDS.jane,
  decidedAt: status === 'PENDING' ? null : '2026-07-03T09:00:00Z',
  decisionReason: null,
});

const loanRules = (
  version: Omit<FakeLoanProductVersion, 'effectiveTo' | 'rowVersion'> & { effectiveTo?: string },
): FakeLoanProductVersion => ({
  ...version,
  effectiveTo: version.effectiveTo ?? null,
  rowVersion: version.decision.status === 'PENDING' ? 0 : 1,
});

/** Four entries of the register, the newest last. */
function loanInsidersSeed(pendingProposer?: string): FakeLoanInsider[] {
  const entry = (
    id: string,
    memberId: string,
    capacity: FakeLoanInsider['capacity'],
    effectiveFrom: string,
    more: Partial<FakeLoanInsider> = {},
  ): FakeLoanInsider => ({
    id,
    organisationId: IDS.greenfield,
    memberId,
    capacity,
    relatedToMemberId: null,
    relationship: null,
    userId: null,
    effectiveFrom,
    end: null,
    decision: lendingDecision('APPROVED'),
    rowVersion: 1,
    ...more,
  });
  return [
    entry(LOAN_IDS.formerManager, MEMBER_IDS.dormant, 'MANAGER', '2022-01-01', {
      end: {
        endsOn: '2026-05-31',
        proposedBy: IDS.jane,
        proposedAt: '2026-05-20T09:00:00Z',
        agreedBy: IDS.checker,
        agreedAt: '2026-05-21T09:00:00Z',
      },
    }),
    entry(LOAN_IDS.boardMember, MEMBER_IDS.daudi, 'BOARD', '2024-03-01', { userId: IDS.checker }),
    entry(LOAN_IDS.relative, MEMBER_IDS.esther, 'RELATED', '2024-03-01', {
      relatedToMemberId: MEMBER_IDS.daudi,
      relationship: 'SPOUSE',
      end: {
        endsOn: '2026-09-30',
        proposedBy: pendingProposer ?? IDS.checker,
        proposedAt: '2026-07-02T09:00:00Z',
        agreedBy: null,
        agreedAt: null,
      },
    }),
    entry(LOAN_IDS.pendingInsider, MEMBER_IDS.farida, 'COMMITTEE', '2026-07-01', {
      decision: lendingDecision('PENDING', pendingProposer),
      rowVersion: 0,
    }),
  ];
}

/** The figure of last year, this year's, and, where somebody proposes, one that waits. */
function coreCapitalSeed(pendingProposer?: string): FakeCoreCapital[] {
  const figure = (
    id: string,
    asOf: string,
    amount: string,
    sourceNote: string,
    decision = lendingDecision('APPROVED'),
  ): FakeCoreCapital => ({
    id,
    organisationId: IDS.greenfield,
    asOf,
    amount,
    currencyCode: 'KES',
    sourceNote,
    decision,
    rowVersion: decision.status === 'PENDING' ? 0 : 1,
  });
  return [
    figure(LOAN_IDS.capitalBefore, '2024-12-31', '71500000.00', 'Audited accounts 2024'),
    figure(LOAN_IDS.capital, '2025-12-31', '84000000.00', 'Audited accounts 2025'),
    ...(pendingProposer === undefined
      ? []
      : [
          figure(
            LOAN_IDS.pendingCapital,
            '2026-06-30',
            '88250000.00',
            'Half-year return to the regulator',
            lendingDecision('PENDING', pendingProposer),
          ),
        ]),
  ];
}

/** Normal loans with two versions, emergency loans with one, and school fees loans without rules.
 * Payments go through receipts, which loans need, and the by-laws allow three times the deposits. */
function loansScenario(pendingProposer?: string): RunState {
  const state = withAdminPermission(
    bylawsScenario(),
    'account_mapping.view',
    'loan_policy.view',
    'loan_policy.propose',
    'loan_policy.approve',
    'loan_product.view',
    'loan_product.propose',
    'loan_product.approve',
    'loan_insider.view',
    'loan_insider.propose',
    'loan_insider.approve',
    'core_capital.view',
    'core_capital.propose',
    'core_capital.approve',
  );
  const product = (id: string, code: string, name: string) => ({
    id,
    organisationId: IDS.greenfield,
    code,
    name,
    currencyCode: 'KES',
  });
  const mappingSet = (id: string, code: string, name: string, roles: readonly string[]) => ({
    id,
    code,
    name,
    description: null,
    status: 'APPROVED',
    statusReason: null,
    createdBy: IDS.checker,
    submittedBy: IDS.checker,
    submittedAt: '2026-06-01T08:00:00Z',
    decidedBy: IDS.jane,
    decidedAt: '2026-06-01T09:00:00Z',
    retiredBy: null,
    retiredAt: null,
    rowVersion: 2,
    mappings: Object.fromEntries(roles.map((role) => [role, `account of ${role}`])),
  });
  const policy = (
    id: string,
    code: string,
    name: string,
    status: FakeLendingDecision['status'],
    proposer?: string,
  ): FakeLoanPolicy => ({
    id,
    organisationId: IDS.greenfield,
    code,
    name,
    versionNumber: 1,
    effectiveFrom: status === 'PENDING' ? '2026-10-01' : '2025-01-01',
    effectiveTo: null,
    currencyCode: 'KES',
    stages: [
      {
        sequence: 1,
        stage_type: 'APPROVAL',
        band_from: '0.00',
        band_to: '100000.00',
        flags: [],
        scope: 'BRANCH',
        quorum: 1,
        rejection_rule: 'ANY_REJECTS',
        may_override_appraisal: false,
      },
      {
        sequence: 2,
        stage_type: 'COMMITTEE',
        band_from: '100000.00',
        band_to: null,
        flags: [],
        scope: 'TENANT',
        quorum: 3,
        rejection_rule: 'MAJORITY',
        may_override_appraisal: true,
      },
      {
        sequence: 3,
        stage_type: 'BOARD',
        band_from: '0.00',
        band_to: null,
        flags: ['INSIDER'],
        scope: 'TENANT',
        quorum: 2,
        rejection_rule: 'MAJORITY',
        may_override_appraisal: false,
      },
    ],
    decision: lendingDecision(status, proposer),
    rowVersion: status === 'PENDING' ? 0 : 1,
  });
  const versions = [
    loanRules({
      id: LOAN_IDS.normalFirst,
      productId: LOAN_IDS.normal,
      versionNumber: 1,
      effectiveFrom: '2025-01-01',
      effectiveTo: '2025-12-31',
      terms: { ...LOAN_TERMS, interest: { ...LOAN_TERMS.interest, annual_rate: '14' } },
      decision: lendingDecision('SUPERSEDED'),
    }),
    loanRules({
      id: LOAN_IDS.normalApproved,
      productId: LOAN_IDS.normal,
      versionNumber: 2,
      effectiveFrom: '2026-01-01',
      terms: LOAN_TERMS,
      decision: lendingDecision('APPROVED'),
    }),
    loanRules({
      id: LOAN_IDS.emergencyApproved,
      productId: LOAN_IDS.emergency,
      versionNumber: 1,
      effectiveFrom: '2026-01-01',
      terms: {
        ...LOAN_TERMS,
        amount_min: '1000',
        amount_max: '50000',
        interest: {
          ...LOAN_TERMS.interest,
          method: 'FLAT',
          annual_rate: '10',
          late_interest: 'AS_SCHEDULED',
        },
        repayment: { ...LOAN_TERMS.repayment, instalments_min: 1, instalments_max: 12 },
        appraisal: {
          rules: [{ type: 'DEPOSIT_MULTIPLE', limit: '2' }],
          route: ['APPRAISAL', 'SECURITY_CONFIRMATION'],
          new_member_months: null,
        },
        security: [{ kind: 'GUARANTORS', cover_percent: '100' }],
        charges: [],
        penalty: null,
        top_up_allowed: false,
      },
      decision: lendingDecision('APPROVED'),
    }),
  ];
  if (pendingProposer !== undefined) {
    versions.push(
      loanRules({
        id: LOAN_IDS.normalPending,
        productId: LOAN_IDS.normal,
        versionNumber: 3,
        effectiveFrom: '2026-10-01',
        terms: {
          ...LOAN_TERMS,
          amount_max: '750000',
          interest: { ...LOAN_TERMS.interest, annual_rate: '13' },
          repayment: { ...LOAN_TERMS.repayment, instalments_max: 48 },
          tranches_allowed: true,
        },
        decision: lendingDecision('PENDING', pendingProposer),
      }),
    );
  }
  return {
    ...state,
    mappingSets: [
      mappingSet(LOAN_IDS.mappingSet, 'LOANS', 'Member loans', [
        ...['PRINCIPAL', 'INTEREST_RECEIVABLE', 'INTEREST_INCOME', 'FEE_RECEIVABLE'],
        ...['FEE_INCOME', 'PENALTY_INCOME', 'INSURANCE_PAYABLE'],
      ]),
      mappingSet(LOAN_IDS.otherMappingSet, 'SHARES', 'Member shares', ['SHARE_CAPITAL']),
    ],
    loanCommitteeRequired: false,
    loanPolicies: [
      policy(LOAN_IDS.policy, 'STANDARD', 'Standard loans', 'APPROVED'),
      policy(LOAN_IDS.pendingPolicy, 'LARGE', 'Large loans', 'PENDING', pendingProposer),
    ],
    members: membersSeed(),
    loanInsiders: loanInsidersSeed(pendingProposer),
    coreCapital: coreCapitalSeed(pendingProposer),
    borrowerLimits: { secured: '25', other: '10' },
    loanProducts: [
      product(LOAN_IDS.normal, 'NORMAL', 'Normal loan'),
      product(LOAN_IDS.emergency, 'EMERGENCY', 'Emergency loan'),
      product(LOAN_IDS.school, 'SCHOOL', 'School fees loan'),
    ],
    loanProductVersions: versions,
    tenantSettings: [...state.tenantSettings, storedSetting('payments_through_receipts', 'true')],
  };
}

/** `deposit_account` and `deposit_movement` (V127), in the 60 block. */
export const DEPOSIT_ACCOUNT_IDS = {
  /** The recorded member's four: deposits, everyday savings, savings with a name, a fixed deposit. */
  deposits: '60100000-0000-4000-8000-000000000001',
  savings: '60100000-0000-4000-8000-000000000002',
  schoolFees: '60100000-0000-4000-8000-000000000003',
  fixed: '60100000-0000-4000-8000-000000000004',
  /** Daudi's savings for a child. */
  child: '60100000-0000-4000-8000-000000000005',
  frozen: '60100000-0000-4000-8000-000000000006',
  westlands: '60100000-0000-4000-8000-000000000007',
  dormant: '60100000-0000-4000-8000-000000000008',
  /** Member deposits, paid back when their member left. */
  exited: '60100000-0000-4000-8000-000000000009',
  childProduct: '60000000-0000-4000-8000-000000000005',
  targetProduct: '60000000-0000-4000-8000-000000000006',
} as const;

/** The loans of `loan-accounts`, whose ids follow their last digits (`loanIdOf`). */
export const LOAN_ACCOUNT_IDS = {
  /** The recorded member's, paid on time. */
  running: loanIdOf(1),
  /** Daudi's, late since 5 July with a penalty. */
  late: loanIdOf(2),
  /** Farida's, two days late. */
  justLate: loanIdOf(3),
  /** The recorded member's first loan, cleared early. */
  repaid: loanIdOf(4),
  /** Of another branch. */
  westlands: loanIdOf(5),
  /** Esther's, given another plan of payments, its overdue amount added to it. */
  changed: loanIdOf(6),
  /** The dormant member's, brought in with the opening balances. */
  broughtIn: loanIdOf(7),
  /** Paid out by a file the bank sent back, and so undone. */
  undone: loanIdOf(8),
} as const;

/** Members' loans at each stage of their life, on 7 September 2026. */
function loanAccountsSeed(products: RunState): Pick<RunState, 'loans' | 'loanMovements'> {
  const termsOf = (versionId: string) => {
    const version = products.loanProductVersions?.find(({ id }) => id === versionId);
    if (!version) throw new Error(`No loan rules ${versionId}`);
    return version.terms;
  };
  const normal = { productId: LOAN_IDS.normal, versionId: LOAN_IDS.normalApproved };
  const emergency = { productId: LOAN_IDS.emergency, versionId: LOAN_IDS.emergencyApproved };
  type Given = Omit<SeededLoan, 'terms' | 'loan'> & {
    of: typeof normal | typeof emergency;
    member: string;
    lent: string;
    on: string;
    branchId?: string;
    loan?: Partial<FakeLoan>;
  };
  const make = ({ of, member, lent, on, branchId, loan, ...given }: Given) =>
    seededLoan({
      ...given,
      terms: termsOf(of.versionId),
      loan: {
        organisationId: IDS.greenfield,
        loanNumber: `L-${String(given.n).padStart(6, '0')}`,
        memberId: member,
        branchId: branchId ?? IDS.headOffice,
        applicationId: `64400000-0000-4000-8000-${String(given.n).padStart(12, '0')}`,
        ...of,
        lent,
        replacesLoanId: null,
        paidOutOn: on,
        payouts: [
          {
            id: loanPayoutId(given.n),
            amount: lent,
            keptBack: of === normal ? (Number(lent) * 0.015).toFixed(2) : '0.00',
            cleared: '0.00',
            channel: 'SAVINGS',
            depositAccountId: DEPOSIT_ACCOUNT_IDS.savings,
            payoutId: null,
            paidBy: IDS.checker,
            returnedOn: null,
            createdAt: `${on}T09:30:00Z`,
          },
        ],
        ...loan,
      },
    });
  const made = [
    make({
      ...{ n: 1, of: normal, member: MEMBER_IDS.recorded, lent: '120000.00', on: '2026-03-10' },
      ...{ instalments: 24, paid: 6 },
      loan: {
        replacesLoanId: LOAN_ACCOUNT_IDS.repaid,
        deductions: [
          {
            ...{ period: '2026-08-01', employerId: EMPLOYER_IDS.tea, kind: 'SHORT' },
            ...{ expected: '5642.00', credited: '4000.00' },
          },
        ],
      },
    }),
    make({
      ...{ n: 2, of: normal, member: MEMBER_IDS.daudi, lent: '80000.00', on: '2026-02-10' },
      ...{ instalments: 18, paid: 4 },
    }),
    make({
      ...{ n: 3, of: emergency, member: MEMBER_IDS.farida, lent: '30000.00', on: '2026-06-12' },
      ...{ instalments: 6, paid: 2 },
    }),
    make({
      ...{ n: 4, of: emergency, member: MEMBER_IDS.recorded, lent: '24000.00', on: '2025-11-03' },
      ...{ instalments: 12, paid: 3, clearedOn: '2026-03-10' },
    }),
    make({
      ...{ n: 5, of: normal, member: MEMBER_IDS.westlands, lent: '200000.00', on: '2026-05-04' },
      ...{ instalments: 36, paid: 4, branchId: IDS.westlands },
    }),
    make({
      ...{ n: 6, of: normal, member: MEMBER_IDS.esther, lent: '60000.00', on: '2026-01-12' },
      ...{ instalments: 12, paid: 3 },
    }),
    make({
      ...{ n: 7, of: normal, member: MEMBER_IDS.dormant, lent: '45000.00', on: '2026-07-01' },
      ...{ instalments: 10, paid: 2 },
      loan: { applicationId: null, loanNumber: 'OLD/2024/0117', payouts: [] },
    }),
    make({
      ...{ n: 8, of: emergency, member: MEMBER_IDS.esther, lent: '10000.00', on: '2026-08-20' },
      ...{ instalments: 4, paid: 0 },
    }),
  ];
  const at = (n: number) => {
    const found = made[n - 1];
    if (!found) throw new Error(`No seeded loan ${n}`);
    return found;
  };
  at(2).movements.push(
    loanMovement(2, 50, 'PENALTY', '2026-07-13', { penalty: '260.00' }),
    loanMovement(2, 51, 'PENALTY', '2026-08-13', { penalty: '260.00' }),
  );
  // Three instalments were missed; what was overdue joined the loan, which got twelve more months.
  const overdue = loanMovement(6, 50, 'ARREARS_CAPITALISED', '2026-07-20', {
    ...{ principal: '1284.00', interest: '-1284.00' },
  });
  const changed = at(6);
  changed.movements.push(overdue);
  const left = changed.movements.reduce((sum, { parts }) => sum + Number(parts.principal), 0);
  changed.loan.plans.push(planLines(termsOf(LOAN_IDS.normalApproved), left, 12, '2026-07-20'));
  changed.loan.changes = [
    {
      ...{
        id: '64500000-0000-4000-8000-000000000006',
        kind: 'RESTRUCTURE',
        fromPlan: 1,
        toPlan: 2,
      },
      applicationId: '64400000-0000-4000-8000-000000000106',
      ...{ daysLateBefore: 76, capitalisedMovementId: overdue.id },
      ...{ appliedOn: '2026-07-20', appliedBy: IDS.checker },
    },
  ];
  Object.assign(changed.loan, { plan: 2, paid: 2 });
  changed.movements.push(
    ...(changed.loan.plans[1] ?? []).slice(0, 2).map((line) =>
      loanMovement(6, 60 + line.number, 'REPAYMENT', line.dueOn, {
        ...{ principal: `-${line.principal}`, interest: `-${line.interest}` },
      }),
    ),
  );
  const undone = at(8);
  undone.loan.status = 'CANCELLED';
  undone.loan.closedOn = '2026-08-24';
  undone.loan.payouts = undone.loan.payouts.map((payout) => ({
    ...payout,
    ...{ channel: 'BANK', depositAccountId: null, returnedOn: '2026-08-24' },
  }));
  undone.movements.push(
    loanMovement(...([8, 2, 'REVERSAL', '2026-08-24', { principal: '-10000.00' }] as const), {
      reversesMovementId: undone.movements[0]?.id ?? null,
    }),
  );
  return {
    loans: made.map(({ loan }) => loan),
    loanMovements: made.flatMap(({ movements }) => movements),
  };
}

/** Someone who looks after the members' loans. */
function loanAccountsScenario(...codes: string[]): RunState {
  const products = loansScenario();
  return {
    ...withAdminPermission(membersScenario(), 'loan.view', 'loan_product.view', ...codes),
    loanProducts: products.loanProducts,
    loanProductVersions: products.loanProductVersions,
    loanPolicies: products.loanPolicies,
    mappingSets: products.mappingSets,
    tenantSettings: products.tenantSettings,
    ...loanAccountsSeed(products),
  };
}

/** Applications at every point of their way, by number. */
export const APPLICATION_IDS = {
  /** Jane's own, for the recorded member, with a question left open. */
  draft: applicationIdOf(101),
  /** The checker's, sent back to them. */
  sentBack: applicationIdOf(102),
  /** Daudi's, who is on the board: at the appraisal, and past its last day. */
  overdue: applicationIdOf(103),
  /** Esther's, written down by Jane: at the approval, to be decided tomorrow. */
  own: applicationIdOf(104),
  /** Of another branch, at the committee. */
  westlands: applicationIdOf(105),
  offered: applicationIdOf(106),
  accepted: applicationIdOf(107),
  refused: applicationIdOf(108),
  /** In `loan-decisions` alone: at the approval, with every check passed, and at the security step. */
  toApprove: applicationIdOf(109),
  unsecured: applicationIdOf(110),
  /** In `loan-payouts` alone: a group's offer, a loan in parts of which one is paid, one that Jane
   * approved and one whose money came back. */
  group: applicationIdOf(111),
  inParts: applicationIdOf(112),
  approvedByJane: applicationIdOf(113),
  cameBack: applicationIdOf(114),
  /** In `loan-changes` alone: Daudi's smaller payments and the dormant member's new dates, both agreed
   * (Jane approved the second), Farida's to decide on and Esther's top-up to pay out. */
  toStart: applicationIdOf(121),
  startByOther: applicationIdOf(122),
  changeToDecide: applicationIdOf(123),
  topUp: applicationIdOf(124),
} as const;
export const APPLICATION_PAPER_ID = '64600000-0000-4000-8000-000000000001';

function loanApplicationsSeed(): FakeLoanApplication[] {
  const normal = { productId: LOAN_IDS.normal, versionId: LOAN_IDS.normalApproved };
  const emergency = { productId: LOAN_IDS.emergency, versionId: LOAN_IDS.emergencyApproved };
  const here = { branchId: IDS.headOffice };
  const byChecker = { ...here, capturedBy: IDS.checker };
  const byJane = { ...here, capturedBy: IDS.jane };
  const passed = (type: 'APPRAISAL' | 'EMPLOYER_CONFIRMATION', by: string = IDS.checker) => ({
    type,
    status: 'PASSED' as const,
    decided: { decided_by: by, outcome: 'CONFIRM' as const },
  });
  const form = {
    id: APPLICATION_PAPER_ID,
    type: 'APPLICATION_FORM',
    contentType: 'application/pdf',
    content: Buffer.from('%PDF-1.4 signed form').toString('base64'),
    addedBy: IDS.jane,
    addedAt: '2026-08-31T07:40:00Z',
  };
  return [
    {
      ...{ number: 101, ...normal, ...byJane, memberId: MEMBER_IDS.recorded, amount: '50000.00' },
      ...{ purpose: 'School fees for two children', sector: 'EDUCATION', insider: null },
      documents: [form],
      finances: {
        ...{ marital_status: 'MARRIED', dependants: 3, monthly_income: '78000.00' },
        ...{ monthly_deductions: '14500.00', monthly_expenses: '28000.00', assets_value: null },
        other_loans: [{ lender: 'A bank', outstanding: '40000.00', monthly_instalment: '4200.00' }],
      },
    },
    {
      ...{ number: 102, ...emergency, ...byChecker, memberId: MEMBER_IDS.farida },
      ...{ amount: '15000.00', instalments: 6, purpose: 'Hospital bill', round: 1 },
      statusReason: 'The payslip is of last year. Attach the latest one.',
      route: [
        {
          type: 'APPRAISAL' as const,
          status: 'RETURNED' as const,
          decided: {
            ...{ decided_by: IDS.jane, outcome: 'RETURN' as const },
            reason: 'The payslip is of last year. Attach the latest one.',
          },
        },
        { type: 'SECURITY_CONFIRMATION' as const, status: 'SKIPPED' as const },
        { type: 'APPROVAL' as const, status: 'SKIPPED' as const },
      ],
    },
    {
      ...{ number: 103, ...normal, ...byChecker, memberId: MEMBER_IDS.esther, amount: '60000.00' },
      ...{ purpose: 'Dairy cows', sector: 'AGRICULTURE', insider: true, flags: ['INSIDER'] },
      ...{ status: 'IN_REVIEW' as const, submittedOn: '2026-08-22', decideBy: '2026-09-05' },
      finances: {
        ...{ marital_status: 'SINGLE', dependants: 0, monthly_income: '90000.00' },
        ...{ monthly_deductions: '18000.00', monthly_expenses: null, assets_value: '650000.00' },
        other_loans: [],
      },
      route: [
        { type: 'APPRAISAL' as const, status: 'OPEN' as const },
        { type: 'EMPLOYER_CONFIRMATION' as const },
        { type: 'APPROVAL' as const },
        { type: 'BOARD' as const, quorum: 2 },
      ],
    },
    {
      ...{ number: 104, ...normal, ...byJane, memberId: MEMBER_IDS.esther, amount: '40000.00' },
      ...{ purpose: 'Stock for a shop', sector: 'TRADE', decideBy: '2026-09-08' },
      status: 'IN_REVIEW' as const,
      route: [
        passed('APPRAISAL'),
        passed('EMPLOYER_CONFIRMATION'),
        { type: 'APPROVAL' as const, status: 'OPEN' as const },
      ],
    },
    {
      ...{ number: 105, ...normal, memberId: MEMBER_IDS.westlands, amount: '150000.00' },
      ...{ branchId: IDS.westlands, capturedBy: IDS.checker, instalments: 24 },
      ...{ status: 'IN_REVIEW' as const, decideBy: '2026-09-15', purpose: 'A second-hand van' },
      route: [
        passed('APPRAISAL'),
        passed('EMPLOYER_CONFIRMATION'),
        { type: 'COMMITTEE' as const, quorum: 3, status: 'OPEN' as const },
      ],
    },
    {
      ...{
        number: 106,
        ...normal,
        ...byChecker,
        memberId: MEMBER_IDS.recorded,
        amount: '30000.00',
      },
      ...{ status: 'OFFERED' as const, approvedAmount: '30000.00', decidedOn: '2026-09-03' },
      offerExpiresOn: '2026-09-17',
      route: [
        passed('APPRAISAL'),
        {
          type: 'APPROVAL' as const,
          status: 'PASSED' as const,
          decided: { decided_by: IDS.jane, outcome: 'APPROVE' as const },
        },
      ],
    },
    {
      ...{ number: 107, ...normal, ...byJane, memberId: MEMBER_IDS.esther, amount: '25000.00' },
      ...{ status: 'ACCEPTED' as const, approvedAmount: '20000.00', decidedOn: '2026-09-02' },
      ...{ offerExpiresOn: '2026-09-16', acceptedAt: '2026-09-04T09:15:00Z' },
      route: [
        passed('APPRAISAL'),
        {
          type: 'APPROVAL' as const,
          status: 'PASSED' as const,
          decided: {
            ...{ decided_by: IDS.checker, outcome: 'APPROVE' as const, amount: '20000.00' },
            ...{ overridden_rules: ['TENURE'], reason: 'Long known to the branch.' },
          },
        },
      ],
    },
    {
      ...{ number: 108, ...normal, ...byChecker, memberId: MEMBER_IDS.dormant, amount: '90000.00' },
      ...{ status: 'REJECTED' as const, refusalCode: 'INCOME_TOO_LOW', decidedOn: '2026-09-02' },
      route: [
        {
          type: 'APPRAISAL' as const,
          status: 'REJECTED' as const,
          decided: {
            ...{ decided_by: IDS.jane, outcome: 'REJECT' as const },
            reason: 'The payments would take most of the pay.',
          },
        },
        { type: 'APPROVAL' as const, status: 'SKIPPED' as const },
      ],
    },
  ].map((given) => seededApplication(IDS.greenfield, given));
}

const DECIDES_LOANS = [
  ...['loan.appraise', 'loan.recommend', 'loan.approve'],
  ...['loan.committee_approve', 'loan.board_approve'],
];
function loanApplicationsScenario(...codes: string[]): RunState {
  return { ...loanAccountsScenario(...codes), loanApplications: loanApplicationsSeed() };
}

/** Offers to sign and agreed loans to pay out, at Head Office. School fees loans are paid in parts. */
function loanPayoutsScenario(...codes: string[]): RunState {
  const state = loanApplicationsScenario(...codes);
  const savings = depositAccountsScenario();
  const normal = { productId: LOAN_IDS.normal, versionId: LOAN_IDS.normalApproved };
  const school = { productId: LOAN_IDS.school, versionId: LOAN_IDS.schoolApproved };
  const terms: FakeLoanTerms = { ...LOAN_TERMS, tranches_allowed: true };
  const agreed = (by: string) => [
    {
      type: 'APPROVAL' as const,
      status: 'PASSED' as const,
      decided: { decided_by: by, outcome: 'APPROVE' as const },
    },
  ];
  const at = { branchId: IDS.headOffice, capturedBy: IDS.jane, decidedOn: '2026-08-12' };
  const accepted = {
    ...{ offerExpiresOn: '2026-08-26', acceptedAt: '2026-08-14T09:15:00Z' },
    status: 'ACCEPTED' as const,
  };
  const more = [
    {
      ...{ number: 111, ...normal, ...at, memberId: GROUP_MEMBER_ID, amount: '90000.00' },
      ...{ status: 'OFFERED' as const, approvedAmount: '90000.00', decidedOn: '2026-09-04' },
      ...{ offerExpiresOn: '2026-09-18', purpose: 'A grain store', route: agreed(IDS.checker) },
    },
    {
      ...{ number: 112, ...school, ...at, memberId: MEMBER_IDS.recorded, amount: '60000.00' },
      ...{ ...accepted, status: 'DISBURSED' as const, approvedAmount: '60000.00' },
      ...{ purpose: 'School fees by term', route: agreed(IDS.checker) },
    },
    {
      ...{ number: 113, ...normal, ...at, memberId: MEMBER_IDS.esther, amount: '35000.00' },
      ...{ ...accepted, approvedAmount: '35000.00', route: agreed(IDS.jane) },
      ...{ capturedBy: IDS.checker, purpose: 'A roof' },
    },
    {
      ...{ number: 114, ...normal, ...at, memberId: MEMBER_IDS.recorded, amount: '20000.00' },
      ...{ ...accepted, approvedAmount: '20000.00', route: agreed(IDS.checker) },
      purpose: 'A sewing machine',
    },
  ].map((given) => seededApplication(IDS.greenfield, given));
  const payout = { cleared: '0.00', payoutId: null, paidBy: IDS.checker, returnedOn: null };
  const base = {
    ...{ organisationId: IDS.greenfield, branchId: IDS.headOffice, replacesLoanId: null },
    memberId: MEMBER_IDS.recorded,
  };
  const inParts = seededLoan({
    ...{ n: 112, terms, instalments: 12, paid: 0 },
    loan: {
      ...{ ...base, ...school, loanNumber: 'L-000112', applicationId: applicationIdOf(112) },
      ...{ lent: '20000.00', paidOutOn: '2026-08-24' },
      payouts: [
        {
          ...{ ...payout, id: loanPayoutId(112), amount: '20000.00', keptBack: '900.00' },
          ...{ channel: 'SAVINGS', depositAccountId: DEPOSIT_ACCOUNT_IDS.savings },
          createdAt: '2026-08-24T09:30:00Z',
        },
      ],
    },
  });
  const cameBack = seededLoan({
    ...{ n: 114, terms: LOAN_TERMS, instalments: 12, paid: 0 },
    loan: {
      ...{ ...base, ...normal, loanNumber: 'L-000114', applicationId: applicationIdOf(114) },
      ...{ lent: '20000.00', paidOutOn: '2026-08-18', status: 'CANCELLED', closedOn: '2026-08-25' },
      payouts: [
        {
          ...{ ...payout, id: loanPayoutId(114), amount: '20000.00', keptBack: '300.00' },
          ...{ channel: 'BANK', depositAccountId: null, returnedOn: '2026-08-25' },
          createdAt: '2026-08-18T10:00:00Z',
        },
      ],
    },
  });
  return {
    ...state,
    members: [
      ...(state.members ?? []),
      member({
        ...{ id: GROUP_MEMBER_ID, displayName: 'Tujenge Example Group', memberNumber: 'GF-000060' },
        ...{ memberType: 'GROUP', mandateRule: 'ANY_TWO' },
        signatories: [
          { memberId: MEMBER_IDS.recorded, role: 'Chair' },
          { memberId: MEMBER_IDS.esther, role: 'Treasurer' },
          { memberId: MEMBER_IDS.farida, role: 'Secretary' },
          { memberId: MEMBER_IDS.suspended, role: 'Patron' },
        ],
      }),
    ],
    depositProducts: savings.depositProducts,
    depositProductVersions: savings.depositProductVersions,
    depositAccounts: savings.depositAccounts,
    loanProductVersions: [
      ...(state.loanProductVersions ?? []),
      loanRules({
        ...{ id: LOAN_IDS.schoolApproved, productId: LOAN_IDS.school, versionNumber: 1 },
        ...{ effectiveFrom: '2026-01-01', terms, decision: lendingDecision('APPROVED') },
      }),
    ],
    // What was paid is a part of the approved amount.
    loans: [...(state.loans ?? []), { ...inParts.loan, lent: '60000.00' }, cameBack.loan],
    loanMovements: [...(state.loanMovements ?? []), ...inParts.movements],
    loanApplications: [...(state.loanApplications ?? []), ...more],
  };
}

/** Changes to the loans that run: two agreed ones to start, a top-up to pay out and one to decide on. */
function loanChangesScenario(...codes: string[]): RunState {
  const state = loanPayoutsScenario(...codes);
  const normal = { productId: LOAN_IDS.normal, versionId: LOAN_IDS.normalApproved };
  const emergency = { productId: LOAN_IDS.emergency, versionId: LOAN_IDS.emergencyApproved };
  const approvedBy = (by: string) => ({
    type: 'APPROVAL' as const,
    status: 'PASSED' as const,
    decided: { decided_by: by, outcome: 'APPROVE' as const },
  });
  const byChecker = { branchId: IDS.headOffice, capturedBy: IDS.checker };
  const agreed = {
    ...{ status: 'ACCEPTED' as const, decidedOn: '2026-09-03', offerExpiresOn: '2026-09-17' },
    acceptedAt: '2026-09-04T09:15:00Z',
  };
  const more = [
    {
      ...{ number: 121, ...normal, ...byChecker, ...agreed, memberId: MEMBER_IDS.daudi },
      ...{ kind: 'RESTRUCTURE' as const, changesLoanId: LOAN_ACCOUNT_IDS.late },
      ...{ amount: '70000.00', approvedAmount: '70000.00', instalments: 24 },
      ...{ flags: ['RESTRUCTURE'], purpose: 'Sales fell after the drought' },
      route: [approvedBy(IDS.checker)],
    },
    {
      ...{ number: 122, ...normal, ...byChecker, ...agreed, memberId: MEMBER_IDS.dormant },
      ...{ kind: 'RESCHEDULE' as const, changesLoanId: LOAN_ACCOUNT_IDS.broughtIn },
      ...{ amount: '45000.00', approvedAmount: '45000.00', flags: ['RESTRUCTURE'] },
      route: [approvedBy(IDS.jane)],
    },
    {
      ...{ number: 123, ...emergency, ...byChecker, memberId: MEMBER_IDS.farida },
      ...{ kind: 'RESTRUCTURE' as const, changesLoanId: LOAN_ACCOUNT_IDS.justLate },
      ...{ amount: '25000.00', flags: ['RESTRUCTURE'], status: 'IN_REVIEW' as const },
      ...{ decideBy: '2026-09-12', purpose: 'Hours were cut at work' },
      finances: {
        ...{ marital_status: 'SINGLE', dependants: 1, monthly_income: '52000.00' },
        ...{ monthly_deductions: '6000.00', monthly_expenses: null, assets_value: null },
        other_loans: [],
      },
      route: [{ type: 'APPROVAL' as const, status: 'OPEN' as const }],
    },
    {
      ...{ number: 124, ...normal, ...byChecker, ...agreed, memberId: MEMBER_IDS.esther },
      ...{ kind: 'TOP_UP' as const, changesLoanId: LOAN_ACCOUNT_IDS.changed },
      ...{ amount: '90000.00', approvedAmount: '90000.00', flags: ['TOP_UP'] },
      ...{ purpose: 'A second shop', route: [approvedBy(IDS.checker)] },
    },
  ].map((given) => seededApplication(IDS.greenfield, given));
  return {
    ...state,
    loanApplications: [...(state.loanApplications ?? []), ...more],
    authorityLimits: [
      approvedUserLimit(
        ...([
          '18500000-0000-4000-8000-000000000022',
          IDS.jane,
          'LOAN_APPROVE',
          '100000.00',
        ] as const),
      ),
    ],
  };
}
const GROUP_MEMBER_ID = '1e000000-0000-4000-8000-000000000060';

/** What Jane may decide on: a loan within her limit, one without security, and one that the committee
 * votes on, where somebody voted already. Her own limit is `limit`; `null` sets none. */
export const WAIVER_IDS = {
  /** The checker's, of the penalties of Daudi's late loan. */
  penalties: '64900000-0000-4000-8000-000000000001',
  /** Jane's own, of interest on the recorded member's loan. */
  own: '64900000-0000-4000-8000-000000000002',
  /** The checker's, of a loan of another branch. */
  westlands: '64900000-0000-4000-8000-000000000003',
  rejected: '64900000-0000-4000-8000-000000000004',
};

/** Parts of loans that somebody asked not to collect, and set-up that waits for a decision. With no
 * limit of her own, Jane can't approve a waiver. */
function loanWaiversScenario(limit: string | null, ...codes: string[]): RunState {
  const state = loanAccountsScenario(
    ...['loan_waiver.request', 'loan_waiver.approve', 'loan_product.approve'],
    ...['loan_policy.view', 'loan_policy.approve', 'loan_insider.view', 'loan_insider.approve'],
    ...['core_capital.view', 'core_capital.approve', ...codes],
  );
  const setUp = loansScenario(IDS.checker);
  const waiver = (
    id: string,
    loanId: string,
    kind: FakeLoanWaiver['kind'],
    amount: string,
    reason: string,
    decision = lendingDecision('PENDING'),
  ): FakeLoanWaiver => ({
    ...{ id, loanId, kind, amount, reason, decision, movementId: null },
    rowVersion: decision.status === 'PENDING' ? 0 : 1,
  });
  return {
    ...state,
    loanProductVersions: setUp.loanProductVersions,
    loanPolicies: setUp.loanPolicies,
    loanInsiders: setUp.loanInsiders,
    coreCapital: setUp.coreCapital,
    authorityLimits: limit
      ? [approvedUserLimit('18500000-0000-4000-8000-000000000041', IDS.jane, 'LOAN_WAIVE', limit)]
      : [],
    loanWaivers: [
      waiver(
        ...([WAIVER_IDS.penalties, LOAN_ACCOUNT_IDS.late, 'PENALTY_WAIVER', '400.00'] as const),
        'In hospital for the whole of July. The letter is in their file.',
      ),
      waiver(
        ...([WAIVER_IDS.own, LOAN_ACCOUNT_IDS.running, 'INTEREST_WAIVER', '50.00'] as const),
        'We booked their payment two days late.',
        lendingDecision('PENDING', IDS.jane),
      ),
      waiver(
        ...([
          WAIVER_IDS.westlands,
          LOAN_ACCOUNT_IDS.westlands,
          'INTEREST_WAIVER',
          '20.00',
        ] as const),
        'The branch was closed on the day they came to pay.',
      ),
      waiver(
        ...([WAIVER_IDS.rejected, LOAN_ACCOUNT_IDS.late, 'INTEREST_WAIVER', '900.00'] as const),
        'Sales fell after the drought.',
        {
          ...lendingDecision('REJECTED'),
          decisionReason: 'Ask for new payments instead: the interest is still earned.',
        },
      ),
    ],
  };
}

function loanDecisionsScenario(limit: string | null, ...codes: string[]): RunState {
  const state = loanApplicationsScenario(...codes, ...DECIDES_LOANS);
  const chair: FakeUser = {
    ...checker,
    id: '5d5d5d5d-5d5d-4d5d-8d5d-5d5d5d5d5d5d',
    username: 'committee.chair',
    email: 'committee.chair@greenfield.example',
    displayName: 'Committee Chair',
    keycloakSubject: 'e2e-keycloak-subject-chair',
  };
  const byChecker = { branchId: IDS.headOffice, capturedBy: IDS.checker, sector: null };
  const appraised = {
    type: 'APPRAISAL' as const,
    status: 'PASSED' as const,
    decided: { decided_by: chair.id, outcome: 'CONFIRM' as const },
  };
  const more = [
    {
      ...{ number: 109, productId: LOAN_IDS.normal, versionId: LOAN_IDS.normalApproved },
      ...{ ...byChecker, memberId: MEMBER_IDS.recorded, amount: '48000.00', round: 1 },
      ...{ purpose: 'A water tank', status: 'IN_REVIEW' as const, decideBy: '2026-09-11' },
      finances: {
        ...{ marital_status: 'MARRIED', dependants: 2, monthly_income: '95000.00' },
        ...{ monthly_deductions: '12000.00', monthly_expenses: '30000.00', assets_value: null },
        other_loans: [],
      },
      route: [appraised, { type: 'APPROVAL' as const, status: 'OPEN' as const }],
    },
    {
      ...{ number: 110, productId: LOAN_IDS.emergency, versionId: LOAN_IDS.emergencyApproved },
      ...{ ...byChecker, memberId: MEMBER_IDS.farida, amount: '12000.00', instalments: 6 },
      ...{ purpose: 'Medicine', status: 'IN_REVIEW' as const, decideBy: '2026-09-12', round: 1 },
      route: [
        appraised,
        { type: 'SECURITY_CONFIRMATION' as const, status: 'OPEN' as const },
        { type: 'APPROVAL' as const },
      ],
    },
  ].map((given) => seededApplication(IDS.greenfield, given));
  const voted = (state.loanApplications ?? []).map((application) => ({
    ...application,
    stages: application.stages.map((stage) => ({
      ...stage,
      decisions:
        stage.type === 'COMMITTEE'
          ? [
              {
                ...{ decided_by: chair.id, decided_at: '2026-09-04T10:00:00Z' },
                ...{ outcome: 'APPROVE' as const, amount: application.amount },
                ...{
                  overridden_rules: ['DEPOSIT_MULTIPLE', 'NET_PAY'],
                  reason: 'The van earns from the first day.',
                },
              },
            ]
          : stage.decisions,
    })),
  }));
  return {
    ...state,
    users: [...state.users, chair],
    memberships: [
      ...state.memberships,
      membership('33333333-3333-4333-8333-333333333335', IDS.greenfield, chair.id),
    ],
    loanApplications: [...voted, ...more],
    authorityLimits:
      limit === null
        ? []
        : [
            approvedUserLimit(
              '18500000-0000-4000-8000-000000000021',
              IDS.jane,
              'LOAN_APPROVE',
              limit,
            ),
          ],
  };
}

/** A teller's till beside the loans. */
function loanTillScenario(...codes: string[]): RunState {
  const loans = loanAccountsScenario();
  return {
    ...withAdminPermission(receiptsScenario(), ...codes),
    loanProducts: loans.loanProducts,
    loanProductVersions: loans.loanProductVersions,
    loans: loans.loans,
    loanMovements: loans.loanMovements,
  };
}

/** Six members' accounts. The recorded member's everyday savings have 31 movements: an opening
 * balance, 28 payments and a mistaken one that was undone. */
function depositAccountsSeed(): Pick<
  RunState,
  'depositAccounts' | 'depositMovements' | 'depositPlans'
> {
  const members = membersSeed();
  const account = (
    id: string,
    memberId: string,
    [productId, code]: readonly [string, string],
    more: Partial<FakeDepositAccount> = {},
  ): FakeDepositAccount => {
    const holder = members.find((candidate) => candidate.id === memberId);
    const bosa = productId === DEPOSIT_IDS.deposits;
    return {
      id,
      organisationId: IDS.greenfield,
      accountNumber: `${bosa ? 'D' : 'S'}-${holder?.memberNumber ?? ''}-${code}`,
      memberId,
      productId,
      branchId: holder?.homeBranchId ?? IDS.headOffice,
      status: 'OPEN',
      openedOn: '2026-01-05',
      closedOn: null,
      heldAmount: '0.00',
      accruedInterest: '0.00',
      interestRoute: null,
      name: null,
      target: null,
      child: null,
      lastMemberActivityOn: bosa ? null : '2026-08-28',
      dormantSince: null,
      termRunning: false,
      ...more,
    };
  };
  let count = 0;
  const movement = (
    accountId: string,
    type: FakeDepositMovement['type'],
    amount: string,
    valueDate: string,
    more: Partial<FakeDepositMovement> = {},
  ): FakeDepositMovement => {
    count += 1;
    const serial = String(count).padStart(12, '0');
    return {
      id: `60200000-0000-4000-8000-${serial}`,
      accountId,
      type,
      amount,
      valueDate,
      sourceReference: `${type.toLowerCase()}:${serial}`,
      journalEntryId: `60300000-0000-4000-8000-${serial}`,
      reversesMovementId: null,
      createdBy: IDS.checker,
      ...more,
    };
  };
  const ids = DEPOSIT_ACCOUNT_IDS;
  const deposits = [DEPOSIT_IDS.deposits, 'DEPOSITS'] as const;
  const everyday = [DEPOSIT_IDS.ordinary, 'ORDINARY'] as const;
  const day = (index: number) => String(index + 1).padStart(2, '0');
  const months = ['02', '03', '04', '05', '06', '07', '08'];
  const mistaken = movement(ids.savings, 'CREDIT', '5000.00', '2026-06-02');
  const plan = (serial: number, amount: string, from: string, createdAt: string) => ({
    id: `60400000-0000-4000-8000-${String(serial).padStart(12, '0')}`,
    accountId: ids.deposits,
    amount,
    from,
    createdAt,
    createdBy: IDS.checker,
  });
  return {
    // The second was stated over, for the same month.
    depositPlans: [
      plan(1, '2000.00', '2026-01-01', '2026-01-05T09:00:00Z'),
      plan(2, '2500.00', '2026-02-01', '2026-01-26T09:00:00Z'),
      plan(3, '3000.00', '2026-02-01', '2026-01-28T09:00:00Z'),
    ],
    depositAccounts: [
      account(ids.deposits, MEMBER_IDS.recorded, deposits, { heldAmount: '30000.00' }),
      account(ids.savings, MEMBER_IDS.recorded, everyday, { accruedInterest: '84.20' }),
      account(ids.schoolFees, MEMBER_IDS.recorded, [ids.targetProduct, 'TARGET'], {
        name: 'School fees',
        target: { amount: '60000.00', on: '2027-01-04' },
      }),
      account(ids.fixed, MEMBER_IDS.recorded, [DEPOSIT_IDS.fixed, 'FIXED'], { termRunning: true }),
      account(ids.child, MEMBER_IDS.daudi, [ids.childProduct, 'CHILDREN'], {
        child: { name: 'Amani Sample', bornOn: '2019-04-12' },
      }),
      account(ids.frozen, MEMBER_IDS.farida, everyday, { status: 'FROZEN' }),
      account(ids.westlands, MEMBER_IDS.westlands, deposits, { interestRoute: 'SAVINGS' }),
      account(ids.dormant, MEMBER_IDS.dormant, everyday, {
        status: 'DORMANT',
        openedOn: '2024-03-01',
        lastMemberActivityOn: '2025-02-14',
        dormantSince: '2026-02-14',
      }),
      account(ids.exited, MEMBER_IDS.exited, deposits, {
        status: 'CLOSED',
        closedOn: '2026-05-29',
      }),
    ],
    depositMovements: [
      movement(ids.deposits, 'OPENING', '45000.00', '2026-01-05'),
      ...months.map((month) => movement(ids.deposits, 'CREDIT', '3000.00', `2026-${month}-27`)),
      movement(ids.savings, 'OPENING', '10000.00', '2026-01-05'),
      ...Array.from({ length: 28 }, (_, index) =>
        movement(ids.savings, 'CREDIT', '500.00', `2026-02-${day(index)}`),
      ),
      mistaken,
      movement(ids.savings, 'REVERSAL', '-5000.00', '2026-06-03', {
        reversesMovementId: mistaken.id,
      }),
      movement(ids.schoolFees, 'TRANSFER_IN', '15000.00', '2026-03-02'),
      movement(ids.fixed, 'TRANSFER_IN', '100000.00', '2026-07-01'),
      movement(ids.child, 'CREDIT', '8000.00', '2026-04-06'),
      movement(ids.frozen, 'CREDIT', '12500.00', '2026-03-16'),
      movement(ids.westlands, 'CREDIT', '20000.00', '2026-01-05'),
      movement(ids.dormant, 'OPENING', '4300.00', '2026-01-05'),
      movement(ids.exited, 'OPENING', '36000.00', '2026-01-05'),
      movement(ids.exited, 'REFUND', '-36000.00', '2026-05-28'),
    ],
  };
}

/** The members of `members` with deposit and savings accounts, under the products of `deposits`. */
function depositAccountsScenario(...codes: string[]): RunState {
  const { mappingSets, depositProducts, depositProductVersions, depositPack, tenantSettings } =
    depositsScenario();
  const more = (id: string, code: 'CHILDREN' | 'TARGET', name: string): FakeDepositProduct => ({
    id,
    organisationId: IDS.greenfield,
    code,
    name,
    productType: code,
    currencyCode: 'KES',
    createdAt: '2026-06-01T08:00:00Z',
  });
  return {
    ...withAdminPermission(
      membersScenario(),
      'bosa_product.view',
      'savings_product.view',
      ...codes,
    ),
    mappingSets,
    depositProducts: [
      ...(depositProducts ?? []),
      more(DEPOSIT_ACCOUNT_IDS.childProduct, 'CHILDREN', "Children's savings"),
      more(DEPOSIT_ACCOUNT_IDS.targetProduct, 'TARGET', 'Saving for a goal'),
    ],
    depositProductVersions: [
      ...(depositProductVersions ?? []),
      ...[DEPOSIT_ACCOUNT_IDS.childProduct, DEPOSIT_ACCOUNT_IDS.targetProduct].map(
        (productId, index) =>
          depositRules({
            id: `60000000-0000-4000-8000-0000000000${String(41 + index)}`,
            productId,
            versionNumber: 1,
            status: 'APPROVED',
            terms: SAVINGS_TERMS,
          }),
      ),
    ],
    depositPack,
    tenantSettings,
    ...depositAccountsSeed(),
  };
}

/** `deposit-withdrawals`. */
export const WITHDRAWAL_IDS = {
  /** The company's everyday savings, for which two people sign. */
  companyAccount: '60100000-0000-4000-8000-000000000051',
  /** Announced on the recorded member's everyday savings: its days are over. */
  ready: '60500000-0000-4000-8000-000000000001',
  /** Announced later, so it still waits. */
  waiting: '60500000-0000-4000-8000-000000000002',
  /** Paid by a file that the bank sent back. */
  returned: '60500000-0000-4000-8000-000000000003',
  cancelled: '60500000-0000-4000-8000-000000000004',
} as const;

/** Someone who takes savings out, under by-laws that ask for a week's notice above 15,000. */
function depositWithdrawalsScenario(...codes: string[]): RunState {
  const state = depositAccountsScenario(
    ...[...VIEWS_DEPOSITS, 'savings.withdraw', 'savings.maintain', 'journal.post', 'payout.view'],
    ...codes,
  );
  const company = state.members?.find(({ memberType }) => memberType === 'CORPORATE');
  const template = state.depositAccounts?.find(({ id }) => id === DEPOSIT_ACCOUNT_IDS.savings);
  if (!company || !template) throw new Error('A company is a member and has savings.');
  const withdrawal = (
    over: Pick<FakeSavingsWithdrawal, 'id' | 'amount' | 'status'> & Partial<FakeSavingsWithdrawal>,
  ): FakeSavingsWithdrawal => ({
    ...{ accountId: template.id, noticeGivenOn: null, availableOn: null, signedBy: [] },
    ...{ payoutId: null, postedOn: null, requestedBy: IDS.checker },
    ...{ requestedAt: '2026-08-20T09:00:00Z' },
    ...over,
  });
  const returnedPayout = '60600000-0000-4000-8000-000000000003';
  return {
    ...state,
    members: state.members?.map((each) =>
      each === company
        ? {
            ...each,
            homeBranchId: IDS.headOffice,
            signatories: [
              { memberId: MEMBER_IDS.recorded, role: 'Director' },
              { memberId: MEMBER_IDS.daudi, role: 'Company secretary' },
            ],
          }
        : each,
    ),
    bylaws: state.bylaws?.map((version) => ({
      ...version,
      parameters: {
        ...version.parameters,
        withdrawal_notice_above: { amount: '15000', currency: 'KES' },
        withdrawal_notice_days: 7,
      },
    })),
    depositAccounts: [
      ...(state.depositAccounts ?? []),
      {
        ...template,
        id: WITHDRAWAL_IDS.companyAccount,
        accountNumber: `S-${company.memberNumber ?? ''}-ORDINARY`,
        memberId: company.id,
        accruedInterest: '0.00',
      },
    ],
    depositMovements: [
      ...(state.depositMovements ?? []),
      {
        id: '60200000-0000-4000-8000-000000000901',
        accountId: WITHDRAWAL_IDS.companyAccount,
        ...{ type: 'CREDIT', amount: '80000.00', valueDate: '2026-04-01' },
        sourceReference: 'credit:901',
        journalEntryId: '60300000-0000-4000-8000-000000000901',
        ...{ reversesMovementId: null, createdBy: IDS.checker },
      },
    ],
    payouts: [
      {
        ...{ id: returnedPayout, organisationId: IDS.greenfield, number: 'P00000090' },
        ...{ sourceModule: 'deposits', memberId: template.memberId, branchId: template.branchId },
        ...{ amount: '2500.00', channel: 'BANK', status: 'FAILED', batchId: null },
        ...{ accountId: null, sessionId: null, externalReference: null },
        ...{ failureCode: 'ACCOUNT_INVALID', requestedBy: IDS.checker },
        ...{ requestedAt: '2026-08-11T09:00:00Z', decidedBy: IDS.jane },
        ...{ decidedAt: '2026-08-12T09:00:00Z', decisionReason: null, rowVersion: 3 },
      },
    ],
    savingsWithdrawals: [
      withdrawal({
        ...{ id: WITHDRAWAL_IDS.returned, amount: '2500.00', status: 'RETURNED' },
        ...{ payoutId: returnedPayout, postedOn: '2026-08-11' },
        requestedAt: '2026-08-11T09:00:00Z',
      }),
      withdrawal({
        ...{ id: WITHDRAWAL_IDS.cancelled, amount: '18000.00', status: 'CANCELLED' },
        ...{ noticeGivenOn: '2026-08-14', availableOn: '2026-08-21' },
        requestedAt: '2026-08-14T09:00:00Z',
      }),
      withdrawal({
        ...{ id: WITHDRAWAL_IDS.ready, amount: '20000.00', status: 'NOTICE' },
        ...{ noticeGivenOn: '2026-08-28', availableOn: '2026-09-04' },
        requestedAt: '2026-08-28T09:00:00Z',
      }),
      withdrawal({
        ...{ id: WITHDRAWAL_IDS.waiting, amount: '16000.00', status: 'NOTICE' },
        ...{ noticeGivenOn: '2026-09-04', availableOn: '2026-09-11' },
        requestedAt: '2026-09-04T09:00:00Z',
      }),
    ],
  };
}

/** Jane's till, and savings members can take out at it. A `large` one holds more than the teller may
 * pay alone, and its by-laws ask for no notice. */
function tillSavingsScenario(large = false): RunState {
  const savings = depositWithdrawalsScenario();
  const till = cashOutScenario(large ? '900000' : '63250.5');
  const [mine] = savings.depositMovements ?? [];
  if (!mine) throw new Error('An account holds money.');
  return {
    ...savings,
    ...withAdminPermission(
      till,
      ...[...VIEWS_DEPOSITS, 'savings.withdraw', 'savings.maintain', 'journal.post'],
    ),
    members: savings.members,
    bylaws: large ? till.bylaws : savings.bylaws,
    mappingSets: [...(till.mappingSets ?? []), ...(savings.mappingSets ?? [])],
    payouts: [...(till.payouts ?? []), ...(savings.payouts ?? [])],
    depositMovements: [
      ...(savings.depositMovements ?? []),
      ...(large
        ? [
            {
              ...{ ...mine, id: '60200000-0000-4000-8000-000000000902', type: 'CREDIT' as const },
              ...{ accountId: DEPOSIT_ACCOUNT_IDS.savings, amount: '700000.00' },
              sourceReference: 'credit:902',
            },
          ]
        : []),
    ],
    obligations: [
      ...(till.obligations ?? []),
      ...[
        { reference: DEPOSIT_ACCOUNT_IDS.savings, name: 'Ordinary savings, S-GF-000001-ORDINARY' },
        { reference: DEPOSIT_ACCOUNT_IDS.deposits, name: 'Monthly deposits, D-GF-000001-DEPOSITS' },
      ].map((account) => ({
        ...{ ...account, memberId: MEMBER_IDS.recorded, type: 'DEPOSIT' as const },
        ...{ branchId: IDS.headOffice, due: '0', dueSince: null, accepts: null },
      })),
    ],
  };
}

/** Savings moved and used to pay: the recorded member owes a fee and is behind on shares, and the law lets
 * members move money to each other. */
function depositTransfersScenario(): RunState {
  const owed = { memberId: MEMBER_IDS.recorded, branchId: IDS.headOffice };
  return {
    ...depositWithdrawalsScenario(
      ...['savings.transfer', 'receipt.view', 'receipt.record', 'regulatory_policy.view'],
    ),
    memberTransfersAllowed: true,
    obligations: [
      {
        ...{ ...owed, type: 'FEE', reference: 'cheque:5f000000-0000-4000-8000-000000000603' },
        ...{ name: null, due: '500', dueSince: '2026-08-31', accepts: '500' },
      },
      {
        ...{ ...owed, type: 'SHARES', reference: SHARE_IDS.ordinary, name: 'Ordinary shares' },
        ...{ due: '1500', dueSince: '2026-08-01', accepts: '20000' },
      },
    ],
  };
}

/** `deposit-requests`. */
export const DEPOSIT_REQUEST_IDS = {
  /** Asked by the checker: to freeze the recorded member's everyday savings. */
  freeze: '60600000-0000-4000-8000-000000000001',
  /** Asked by the checker: a legal hold on the member deposits of Westlands. */
  legalHold: '60600000-0000-4000-8000-000000000002',
  /** Asked by the reader. */
  own: '60600000-0000-4000-8000-000000000003',
  rejected: '60600000-0000-4000-8000-000000000004',
} as const;

/** Someone who asks and approves, with requests of theirs and of the checker, new savings rules that
 * wait, and a pledge, a legal hold and a pledge given back on the recorded member's deposits. */
function depositRequestsScenario(): RunState {
  const state = depositAccountsScenario(
    ...[...VIEWS_DEPOSITS, ...KEEPS_DEPOSITS, 'savings_product.approve', 'journal.post'],
    ...['bosa_deposit.approve', 'savings.approve'],
  );
  const { deposits, savings, westlands, frozen, schoolFees } = DEPOSIT_ACCOUNT_IDS;
  const request = (
    id: string,
    accountId: string,
    kind: FakeDepositRequest['kind'],
    more: Partial<FakeDepositRequest> = {},
  ): FakeDepositRequest => ({
    ...{ id, accountId, kind, status: 'PENDING', reason: 'The member reported a stolen phone' },
    ...{ holdAmount: null, holdReference: null, holdId: null },
    ...{ requestedBy: IDS.checker, requestedAt: '2026-08-28T07:15:00Z' },
    ...{ decidedBy: null, decidedAt: null, decisionReason: null },
    ...more,
  });
  const hold = (
    serial: number,
    kind: FakeDepositHold['kind'],
    amount: string,
    reference: string,
    endedAt: string | null = null,
  ): FakeDepositHold => ({
    ...{ id: `60700000-0000-4000-8000-00000000000${String(serial)}`, accountId: deposits },
    ...{ kind, amount, reference, endedAt, status: endedAt === null ? 'ACTIVE' : 'RELEASED' },
    createdAt: `2026-0${String(serial + 2)}-10T08:00:00Z`,
  });
  return {
    ...state,
    depositProductVersions: [
      ...(state.depositProductVersions ?? []),
      ...(depositsScenario(IDS.checker).depositProductVersions ?? []).filter(
        ({ id }) => id === DEPOSIT_IDS.ordinaryPending,
      ),
    ],
    depositRequests: [
      request(DEPOSIT_REQUEST_IDS.freeze, savings, 'FREEZE'),
      request(DEPOSIT_REQUEST_IDS.legalHold, westlands, 'PLACE_HOLD', {
        ...{ holdAmount: '8000.00', holdReference: 'HCCC E214 of 2026' },
        ...{ reason: 'Order received from the court', requestedAt: '2026-08-27T11:40:00Z' },
      }),
      request(DEPOSIT_REQUEST_IDS.own, frozen, 'UNFREEZE', {
        ...{ requestedBy: IDS.jane, reason: 'The member came in with their ID' },
      }),
      request(DEPOSIT_REQUEST_IDS.rejected, schoolFees, 'FREEZE', {
        ...{ status: 'REJECTED', decidedBy: IDS.jane, decidedAt: '2026-08-20T09:30:00Z' },
        ...{ decisionReason: 'The phone was found', requestedAt: '2026-08-20T08:00:00Z' },
      }),
    ],
    depositHolds: [
      hold(1, 'LOAN_COLLATERAL', '20000.00', 'LN-000214'),
      hold(2, 'LEGAL', '10000.00', 'MCCC E77 of 2026'),
      hold(3, 'GUARANTEE_LIEN', '5000.00', 'LN-000198', '2026-07-31T09:00:00Z'),
    ],
  };
}

/** `deposit-terms`, in the 60 block. */
export const DEPOSIT_TERM_IDS = {
  callProduct: '60000000-0000-4000-8000-000000000007',
  /** The recorded member's call deposit, which runs. */
  call: '60100000-0000-4000-8000-000000000061',
  /** Their fixed deposit with nothing in it. */
  empty: '60100000-0000-4000-8000-000000000062',
  /** The company's fixed deposit, whose money waits to be placed. */
  company: '60100000-0000-4000-8000-000000000063',
  /** Asked by the checker: to end the recorded member's fixed deposit early. */
  ending: '60600000-0000-4000-8000-000000000005',
} as const;

/** Fixed and call deposits that run, one to place from other savings and one whose money waits.
 * `tax` is the pack's on interest, left out where it doesn't say. */
function depositTermsScenario(tax?: string): RunState {
  const state = depositWithdrawalsScenario('savings.transfer', 'savings.approve');
  const { fixed, savings } = DEPOSIT_ACCOUNT_IDS;
  const running = state.depositAccounts?.find(({ id }) => id === fixed);
  const company = state.depositAccounts?.find(({ id }) => id === WITHDRAWAL_IDS.companyAccount);
  const [any] = state.depositMovements ?? [];
  if (!running || !company || !any) throw new Error('The members have accounts.');
  const credit = (serial: number, accountId: string, amount: string): FakeDepositMovement => ({
    ...{ ...any, id: `60200000-0000-4000-8000-000000000${String(serial)}`, accountId, amount },
    ...{ type: 'CREDIT', valueDate: '2026-08-03', sourceReference: `credit:${String(serial)}` },
  });
  const term = (
    serial: number,
    over: Pick<FakeDepositTerm, 'accountId' | 'principal' | 'placedOn'> & Partial<FakeDepositTerm>,
  ): FakeDepositTerm => ({
    id: `60800000-0000-4000-8000-00000000000${String(serial)}`,
    ...{ status: 'RUNNING', ratePercent: '7', earlyInterestPercent: '50', months: 6 },
    ...{ noticeDays: null, maturesOn: null, calledOn: null, instruction: 'ROLL_PRINCIPAL' },
    ...{ transferTo: null, signedBy: [], endedOn: null, forfeited: null },
    ...over,
  });
  return {
    ...state,
    interestTaxPercent: tax,
    depositProducts: [
      ...(state.depositProducts ?? []),
      {
        ...{ id: DEPOSIT_TERM_IDS.callProduct, organisationId: IDS.greenfield },
        ...{ code: 'CALL', name: 'Call deposit', productType: 'CALL', currencyCode: 'KES' },
        createdAt: '2026-06-01T08:00:00Z',
      },
    ],
    depositProductVersions: [
      ...(state.depositProductVersions ?? []),
      depositRules({
        ...{ id: '60000000-0000-4000-8000-000000000043', versionNumber: 1, status: 'APPROVED' },
        productId: DEPOSIT_TERM_IDS.callProduct,
        terms: {
          ...FIXED_TERMS,
          ...{ rateTiers: [{ from: '0', rate: '5' }], termMonthsMin: null, termMonthsMax: null },
          callNoticeDays: 7,
        },
      }),
    ],
    depositAccounts: [
      ...(state.depositAccounts ?? []).map((account) =>
        account === running ? { ...running, accruedInterest: '1246.58' } : account,
      ),
      {
        ...{ ...running, id: DEPOSIT_TERM_IDS.call, productId: DEPOSIT_TERM_IDS.callProduct },
        ...{ accountNumber: 'S-GF-000001-CALL', accruedInterest: '219.18' },
      },
      {
        ...{ ...running, id: DEPOSIT_TERM_IDS.empty, termRunning: false },
        accountNumber: 'S-GF-000001-FIXED-2',
      },
      {
        ...{ ...running, id: DEPOSIT_TERM_IDS.company, termRunning: false },
        ...{ memberId: company.memberId, accountNumber: 'S-GF-000009-FIXED' },
      },
    ],
    depositMovements: [
      ...(state.depositMovements ?? []),
      credit(911, DEPOSIT_TERM_IDS.call, '50000.00'),
      credit(912, DEPOSIT_TERM_IDS.company, '250000.00'),
    ],
    depositTerms: [
      term(1, {
        ...{ accountId: fixed, principal: '90000.00', placedOn: '2026-01-01', ratePercent: '6.5' },
        ...{ status: 'ROLLED', maturesOn: '2026-07-01', endedOn: '2026-07-01' },
      }),
      term(2, {
        ...{ accountId: fixed, principal: '100000.00', placedOn: '2026-07-01' },
        ...{ maturesOn: '2027-01-01', instruction: 'TRANSFER', transferTo: savings },
      }),
      term(3, {
        ...{ accountId: DEPOSIT_TERM_IDS.call, principal: '50000.00', placedOn: '2026-08-03' },
        ...{ ratePercent: '5', months: null, noticeDays: 7, instruction: null },
      }),
    ],
  };
}

/** `deposits-behind`: three members behind with their monthly deposits, one of them at Westlands, and
 * the last days of interest of the everyday savings. */
function depositsBehindScenario(): RunState {
  const state = depositAccountsScenario(...VIEWS_DEPOSITS, 'journal.view');
  const day = (index: number, over: Partial<FakeInterestDay> = {}): FakeInterestDay => ({
    id: `61000000-0000-4000-8000-0000000000${String(10 + index)}`,
    ...{ productId: DEPOSIT_IDS.ordinary, branchId: IDS.headOffice, accounts: 962 },
    accruedOn: `2026-09-0${String(3 - index)}`,
    ...{ status: 'POSTED', posted: '4118.20', notTakenBack: '0.00' },
    journalEntryId: `60300000-0000-4000-8000-0000000008${String(10 + index)}`,
    ...over,
  });
  return {
    ...state,
    depositArrears: [
      {
        ...{ memberId: MEMBER_IDS.esther, overdue: '6000.00', expected: '9000.00' },
        since: '2026-07-01',
      },
      {
        ...{ memberId: MEMBER_IDS.farida, overdue: '2000.00', expected: '4000.00' },
        since: '2026-08-01',
      },
      {
        ...{ memberId: MEMBER_IDS.westlands, overdue: '1500.00', expected: '3000.00' },
        since: '2026-08-01',
      },
    ],
    interestDays: [
      day(0),
      day(1, { posted: '0.00', journalEntryId: null, accounts: 1 }),
      day(2, { status: 'PAYMENT_DUE', posted: '4102.65', notTakenBack: '12.40' }),
    ],
  };
}

/** `deposit-interest` (V131), in the 61 block. */
export const INTEREST_IDS = {
  /** Of 2025, whatever the scenario makes of it. */
  current: '61100000-0000-4000-8000-000000000001',
  /** Of 2024: everybody has it. */
  paid: '61100000-0000-4000-8000-000000000002',
  /** For members who leave: the one in force and the one that waits. */
  leaving: '61100000-0000-4000-8000-000000000003',
  leavingNext: '61100000-0000-4000-8000-000000000004',
  surplus: '61200000-0000-4000-8000-000000000001',
  /** Its books are still open, closed, and not over yet. */
  year2025: '61300000-0000-4000-8000-000000002025',
  year2024: '61300000-0000-4000-8000-000000002024',
  year2026: '61300000-0000-4000-8000-000000002026',
} as const;

/** The year 2025 is over and its last month still open. `current` says what there is of its interest;
 * nothing is declared for it without. Of the two members with deposits, the one at Westlands asked for
 * savings they don't have, so theirs stays owed. */
function depositInterestScenario(
  current: Partial<FakeInterestDeclaration> | null,
  ...codes: string[]
): RunState {
  const state = depositAccountsScenario(
    ...['bosa_deposit.view', 'bylaw.view', 'fiscal_period.view'],
    ...codes,
  );
  const year = (number: 2024 | 2025 | 2026) => ({
    id: INTEREST_IDS[`year${number}`],
    startDate: `${String(number)}-01-01`,
    endDate: `${String(number)}-12-31`,
  });
  const declaration = (
    id: string,
    over: Partial<FakeInterestDeclaration>,
  ): FakeInterestDeclaration => ({
    ...{ id, productId: DEPOSIT_IDS.deposits, kind: 'YEAR', status: 'PENDING', ratePercent: '9.5' },
    ...{ year: year(2025), appropriationId: null, effectiveFrom: null, minute: null },
    ...{ taxPercent: null, declaredBy: IDS.checker, declaredAt: '2026-09-02T08:15:00Z' },
    ...{ decidedBy: null, decidedAt: null, decisionReason: null, paid: {} },
    ...{ reversedBy: null, reversedOn: null, reversalReason: null },
    ...over,
  });
  const leaving = { kind: 'INTERIM', year: null } as const;
  return {
    ...state,
    bylaws: bylawsScenario().bylaws?.map((version) => ({
      ...version,
      parameters: { ...version.parameters, deposit_interest_basis: 'WEIGHTED_AVERAGE' },
    })),
    depositPack: {
      productTypesAllowed: state.depositPack?.productTypesAllowed ?? [],
      interestTaxPercent: '5',
    },
    fiscalYears: ([2024, 2025, 2026] as const).map((number) => ({
      ...year(number),
      code: `FY${String(number)}`,
      name: `Fiscal year ${String(number)}`,
    })),
    fiscalPeriods: ([2024, 2025, 2026] as const).map((number) => ({
      ...year(number),
      id: `61400000-0000-4000-8000-00000000${String(number)}`,
      fiscalYearId: year(number).id,
      number: 1,
      name: `The whole of ${String(number)}`,
      status: number === 2024 ? 'CLOSED' : 'OPEN',
    })),
    interestDeclarations: [
      declaration(INTEREST_IDS.paid, {
        ...{ status: 'PAID', ratePercent: '9', year: year(2024), minute: DIVIDEND_EVIDENCE },
        ...{ declaredAt: '2025-03-03T08:15:00Z', decidedBy: IDS.jane, taxPercent: '5' },
        decidedAt: '2025-03-04T09:00:00Z',
        paid: Object.fromEntries(
          [DEPOSIT_ACCOUNT_IDS.deposits, DEPOSIT_ACCOUNT_IDS.westlands].map((id) => [
            id,
            { route: 'DEPOSITS', on: '2025-03-10' },
          ]),
        ),
      }),
      declaration(INTEREST_IDS.leaving, {
        ...{ ...leaving, status: 'APPROVED', ratePercent: '7', effectiveFrom: '2026-02-02' },
        ...{ declaredAt: '2026-01-28T08:00:00Z', decidedBy: IDS.jane },
        decidedAt: '2026-01-29T08:00:00Z',
      }),
      declaration(INTEREST_IDS.leavingNext, {
        ...{ ...leaving, ratePercent: '7.25', effectiveFrom: '2026-10-01' },
        declaredAt: '2026-09-01T08:00:00Z',
      }),
      ...(current === null ? [] : [declaration(INTEREST_IDS.current, current)]),
    ],
  };
}

/** `deposit-unclaimed` (V135), in the 62 block. */
export const UNCLAIMED_IDS = {
  /** The dormant member's 4,300.00, whatever the scenario makes of it. */
  current: '62100000-0000-4000-8000-000000000002',
  /** 2,150.00 of a member at Westlands, which the reserve holds. */
  reserved: '62100000-0000-4000-8000-000000000001',
  reservedAccount: '62200000-0000-4000-8000-000000000001',
} as const;

/** Savings nobody used: the member and their family were told in June, and the days are over. */
function unclaimedScenario(current: Partial<FakeUnclaimedCase>, ...codes: string[]): RunState {
  const state = depositAccountsScenario(...['savings.view', 'journal.post'], ...codes);
  const { dormant } = DEPOSIT_ACCOUNT_IDS;
  const template = state.depositAccounts?.find(({ id }) => id === dormant);
  const [any] = state.depositMovements ?? [];
  if (!template || !any) throw new Error('The dormant member has savings.');
  const account: FakeDepositAccount = {
    ...{ ...template, id: UNCLAIMED_IDS.reservedAccount, memberId: MEMBER_IDS.westlands },
    ...{ accountNumber: 'S-GF-000016-ORDINARY', branchId: IDS.westlands, status: 'CLOSED' },
    closedOn: '2026-07-20',
  };
  const movement = (serial: number, over: Partial<FakeDepositMovement>): FakeDepositMovement => ({
    ...{ ...any, id: `62300000-0000-4000-8000-00000000000${String(serial)}` },
    ...{ accountId: account.id, sourceReference: `unclaimed:${String(serial)}` },
    ...over,
  });
  const one = (id: string, over: Partial<FakeUnclaimedCase>): FakeUnclaimedCase => ({
    ...{ id, accountId: dormant, presumedOn: '2026-02-14', destination: 'SOCIETY_RESERVE' },
    ...{ noticeDays: 60, needsMeeting: true, status: 'NOTIFIED', minute: null },
    ...{ memberToldOn: '2026-06-01', kinToldOn: '2026-06-08', proposedBy: null, proposedAt: null },
    ...{ returnReason: null, decidedBy: null, decidedAt: null, amount: null },
    externalReference: null,
    ...over,
  });
  return {
    ...state,
    depositAccounts: [...(state.depositAccounts ?? []), account],
    depositMovements: [
      ...(state.depositMovements ?? []),
      movement(1, { type: 'OPENING', amount: '2150.00', valueDate: '2026-01-05' }),
      movement(2, { type: 'UNCLAIMED', amount: '-2150.00', valueDate: '2026-07-20' }),
    ],
    unclaimedCases: [
      one(UNCLAIMED_IDS.current, current),
      one(UNCLAIMED_IDS.reserved, {
        ...{ accountId: account.id, status: 'RESERVED', minute: DIVIDEND_EVIDENCE },
        ...{ memberToldOn: '2026-05-04', kinToldOn: null, amount: '2150.00' },
        ...{ proposedBy: IDS.checker, proposedAt: '2026-07-17T08:00:00Z' },
        ...{ decidedBy: IDS.jane, decidedAt: '2026-07-20T09:00:00Z' },
      }),
    ],
  };
}

/** `deposit-leaving` (V136), in the 63 block. */
export const LEAVING_IDS = {
  /** 14,400.00 a nominee was sent and never got, at Head Office. */
  owed: '63100000-0000-4000-8000-000000000002',
  /** 3,200.00 of savings kept at Westlands, still owed too. */
  owedWestlands: '63100000-0000-4000-8000-000000000003',
  savingsAccount: '63200000-0000-4000-8000-000000000001',
  /** The checker's request, on the recorded member's deposits. */
  toDecide: '63300000-0000-4000-8000-000000000002',
  /** Jane's own, on their savings. */
  own: '63300000-0000-4000-8000-000000000003',
  approved: '63300000-0000-4000-8000-000000000001',
  exit: '1eb00000-0000-4000-8000-000000000063',
} as const;

/** The member who left has died: two nominees share their deposits. Daudi is leaving, and what they save
 * here holds the exit. */
function depositLeavingScenario(...codes: string[]): RunState {
  const state = depositAccountsScenario('bosa_deposit.view', 'savings.view', ...codes);
  const { exited, everyday, deposits, savings } = {
    ...DEPOSIT_ACCOUNT_IDS,
    everyday: DEPOSIT_ACCOUNT_IDS.dormant,
  };
  const template = state.depositAccounts?.find(({ id }) => id === everyday);
  if (!template) throw new Error('The dormant member has savings.');
  const nominee = (serial: number, fullName: string, allocationPercent: string) => ({
    id: `63400000-0000-4000-8000-00000000000${String(serial)}`,
    ...{ kind: 'NOMINEE' as const, fullName, relationship: 'Child', allocationPercent },
  });
  const nominees = [nominee(1, 'Neema Sample', '60.00'), nominee(2, 'Tumaini Sample', '40.00')];
  const refund = (
    id: string,
    accountId: string,
    to: 0 | 1,
    amount: string,
    status: 'SENT' | 'OWED',
  ): FakeDepositRefund => ({
    ...{ id, accountId, amount, status, attempt: 1, createdAt: '2026-05-28T09:00:00Z' },
    ...{ exitId: '1eb00000-0000-4000-8000-000000000062', nomineeId: nominees[to]?.id ?? null },
  });
  const offset = (id: string, over: Partial<FakeDepositOffset>): FakeDepositOffset => ({
    ...{ id, accountId: deposits, loan: LOAN_ACCOUNT_IDS.running, amount: '12000.00', parts: null },
    ...{ noticeGivenOn: '2026-08-03', status: 'PENDING' },
    reason: 'The member has not paid for four months',
    ...{ askedBy: IDS.checker, askedAt: '2026-08-31T08:15:00Z' },
    ...{ decidedBy: null, decidedAt: null, decisionReason: null },
    ...over,
  });
  return {
    ...state,
    members: state.members?.map((member) =>
      member.id === MEMBER_IDS.exited
        ? { ...member, relatedParties: nominees }
        : member.id === MEMBER_IDS.daudi
          ? { ...member, status: 'EXITING' }
          : member,
    ),
    memberExits: [
      {
        ...{ id: LEAVING_IDS.exit, memberId: MEMBER_IDS.daudi, kind: 'VOLUNTARY' },
        ...{ status: 'REQUESTED', previousStatus: 'ACTIVE', rowVersion: 0 },
        ...{ noticeGivenOn: '2026-07-01', effectiveOn: '2026-08-30', refundDueOn: '2026-10-29' },
        depositReasons: ['deposit_offset_pending', 'deposit_interest_rate_missing'],
        ...{ requestedBy: IDS.checker, requestedAt: '2026-07-01T08:00:00Z' },
      },
    ],
    depositAccounts: [
      ...(state.depositAccounts ?? []),
      {
        ...{ ...template, id: LEAVING_IDS.savingsAccount, memberId: MEMBER_IDS.exited },
        ...{ accountNumber: 'S-GF-000029-ORDINARY', branchId: IDS.westlands, status: 'CLOSED' },
        ...{ closedOn: '2026-05-28', dormantSince: null },
      },
    ],
    depositRefunds: [
      refund('63100000-0000-4000-8000-000000000001', exited, 0, '21600.00', 'SENT'),
      refund(LEAVING_IDS.owed, exited, 1, '14400.00', 'OWED'),
      refund(LEAVING_IDS.owedWestlands, LEAVING_IDS.savingsAccount, 0, '3200.00', 'OWED'),
    ],
    depositOffsets: [
      offset(LEAVING_IDS.approved, {
        ...{ status: 'APPROVED', loan: LOAN_ACCOUNT_IDS.repaid, amount: '6500.00' },
        parts: { principal: '6000.00', interest: '420.00', fees: '80.00' },
        ...{ askedAt: '2026-03-02T08:15:00Z', noticeGivenOn: '2026-02-02' },
        ...{ decidedBy: IDS.jane, decidedAt: '2026-03-04T09:00:00Z' },
      }),
      offset(LEAVING_IDS.toDecide, {}),
      offset(LEAVING_IDS.own, {
        ...{ accountId: savings, amount: '4000.00', askedBy: IDS.jane },
        askedAt: '2026-09-01T10:30:00Z',
      }),
    ],
  };
}

const OFFSETS_LOANS = [
  ...['loan.offset', 'bosa_deposit.view', 'bosa_deposit.offset', 'savings.view', 'savings.offset'],
  ...['share_account.view', 'share_offset.request', 'share_offset.approve', 'user.view'],
];

/** The members' loans beside their deposits, savings and shares, and the requests to pay one from
 * another. Daudi is leaving, and his loan is late; part of the recorded member's deposits is kept for
 * theirs. */
function loanOffsetsScenario(...codes: string[]): RunState {
  const loans = loanAccountsScenario(...codes);
  const deposits = depositLeavingScenario();
  const shares = shareRequestsScenario();
  const running = loans.loans?.find(({ id }) => id === LOAN_ACCOUNT_IDS.running);
  return {
    ...loans,
    members: deposits.members,
    memberExits: deposits.memberExits?.map((exit) => ({
      ...exit,
      depositReasons: ['deposit_offset_pending'],
      loanReasons: ['loan_running', 'loan_application_open'],
    })),
    depositProducts: deposits.depositProducts,
    depositProductVersions: deposits.depositProductVersions,
    depositAccounts: deposits.depositAccounts,
    depositMovements: deposits.depositMovements,
    depositOffsets: deposits.depositOffsets,
    depositHolds: [
      {
        ...{ id: '60700000-0000-4000-8000-000000000011', kind: 'LOAN_COLLATERAL' as const },
        ...{ accountId: DEPOSIT_ACCOUNT_IDS.deposits, amount: '20000.00', status: 'ACTIVE' },
        reference: `${running?.applicationId ?? ''}:${DEPOSIT_ACCOUNT_IDS.deposits}`,
        ...{ createdAt: '2026-03-10T08:00:00Z', endedAt: null },
      },
    ],
    shareProducts: shares.shareProducts,
    shareProductVersions: shares.shareProductVersions,
    shareAccounts: shares.shareAccounts,
    shareMovements: shares.shareMovements,
    shareOffsets: shares.shareOffsets,
  };
}

const MANAGES_UNCLAIMED = 'unclaimed_asset.manage';
const DECIDES_UNCLAIMED = 'unclaimed_asset.approve';
/** Everything the law asks for is there, and somebody proposed it. */
const unclaimedPending = (proposedBy: string): Partial<FakeUnclaimedCase> => ({
  ...{ status: 'PENDING', minute: DIVIDEND_EVIDENCE },
  ...{ proposedBy, proposedAt: '2026-09-02T08:15:00Z' },
});

const PREPARES_INTEREST = 'bosa_interest.prepare';
const DECIDES_INTEREST = ['bosa_interest.approve', 'journal.view', 'journal.reverse'];
/** Approved by neither the caller nor the declarer, so the caller may undo it. */
const INTEREST_POSTED = {
  status: 'POSTED',
  decidedBy: 'a1700000-0000-4000-8000-000000000003',
  decidedAt: '2026-09-03T09:00:00Z',
} satisfies Partial<FakeInterestDeclaration>;

/** The by-laws pay the interest out of the surplus, and an amount of 2025's is set aside for it. */
function depositInterestSurplusScenario(): RunState {
  const state = depositInterestScenario(null, PREPARES_INTEREST, 'appropriation.view');
  const [surplus] = dividendsScenario(null).appropriations ?? [];
  if (!surplus) throw new Error('A surplus was shared out.');
  return {
    ...state,
    bylaws: state.bylaws?.map((version) => ({
      ...version,
      parameters: { ...version.parameters, deposit_interest_source: 'SURPLUS' },
    })),
    appropriations: [
      {
        ...surplus,
        id: INTEREST_IDS.surplus,
        lines: [
          {
            kind: 'DEPOSIT_INTEREST',
            accountId: '5d100000-0000-4000-8000-000000000003',
            amount: '9000.000000',
          },
        ],
      },
    ],
  };
}

/** `deposit-instructions`, in the 60 block. */
export const INSTRUCTION_IDS = {
  /** To the recorded member's deposits, every month. */
  monthly: '60900000-0000-4000-8000-000000000001',
  /** To what they owe, whose last day failed. */
  owed: '60900000-0000-4000-8000-000000000002',
  paused: '60900000-0000-4000-8000-000000000003',
} as const;

/** What the recorded member wants moved from their everyday savings. */
function depositInstructionsScenario(): RunState {
  const { savings, deposits, schoolFees } = DEPOSIT_ACCOUNT_IDS;
  let serial = 10;
  const run = (
    dueOn: string,
    over: Partial<FakeStandingInstruction['runs'][number]> = {},
  ): FakeStandingInstruction['runs'][number] => ({
    id: `60900000-0000-4000-8000-0000000000${String((serial += 1))}`,
    ...{ dueOn, status: 'DONE', attempts: 1, attemptedOn: dueOn, failureCode: null },
    ...over,
  });
  const instruction = (
    over: Pick<FakeStandingInstruction, 'id' | 'amount'> & Partial<FakeStandingInstruction>,
  ): FakeStandingInstruction => ({
    ...{ accountId: savings, kind: 'FIXED_AMOUNT', target: 'DEPOSIT_ACCOUNT' },
    ...{ toAccountId: null, obligation: null, signedBy: [], frequency: 'MONTHLY' },
    ...{ givenOn: '2026-06-20', startsOn: '2026-07-05', endsOn: null, retries: 3 },
    ...{ nextRunOn: '2026-09-05', status: 'ACTIVE', runs: [] },
    ...over,
  });
  return {
    ...depositWithdrawalsScenario('savings.transfer'),
    standingInstructions: [
      instruction({
        ...{ id: INSTRUCTION_IDS.monthly, amount: '5000.00', toAccountId: deposits },
        runs: [run('2026-07-05'), run('2026-08-05')],
      }),
      instruction({
        ...{ id: INSTRUCTION_IDS.owed, amount: '1500.00', target: 'OBLIGATION' },
        ...{ obligation: 'SHARES', startsOn: '2026-09-01', nextRunOn: '2026-10-01' },
        runs: [
          run('2026-09-01', {
            ...{ status: 'FAILED', attempts: 4, attemptedOn: '2026-09-04' },
            failureCode: 'deposits.balance_insufficient',
          }),
        ],
      }),
      instruction({
        ...{ id: INSTRUCTION_IDS.paused, amount: '50000.00', kind: 'SWEEP_ABOVE' },
        ...{ toAccountId: schoolFees, frequency: 'QUARTERLY', startsOn: '2026-10-01' },
        ...{ nextRunOn: null, status: 'PAUSED' },
      }),
    ],
  };
}

const VIEWS_DEPOSITS = ['bosa_deposit.view', 'savings.view'];
const KEEPS_DEPOSITS = ['bosa_deposit.maintain', 'savings.maintain', 'bylaw.view'];

/** `share_account` and `share_movement` (V102), in the 5b block. */
export const SHARE_ACCOUNT_IDS = {
  /** The recorded member's two: ordinary shares at Head Office, and savers shares. */
  recorded: '5b000000-0000-4000-8000-000000000001',
  recordedSavers: '5b000000-0000-4000-8000-000000000101',
  daudi: '5b000000-0000-4000-8000-000000000004',
  westlands: '5b000000-0000-4000-8000-000000000016',
  /** Closed when its member left. */
  exited: '5b000000-0000-4000-8000-000000000029',
} as const;

/** Four members' share accounts. The recorded member's ordinary account has 31 movements: an opening
 * balance, 28 payments and a reversed one. */
function shareAccountsSeed(): Pick<RunState, 'shareAccounts' | 'shareMovements'> {
  const members = membersSeed();
  const account = (id: string, memberId: string, more: Partial<FakeShareAccount> = {}) => {
    const holder = members.find((candidate) => candidate.id === memberId);
    const savers = more.productId === SHARE_IDS.savers;
    return {
      id,
      organisationId: IDS.greenfield,
      accountNumber: `${holder?.memberNumber ?? ''}-${savers ? 'SAVERS' : 'ORDINARY'}`,
      memberId,
      productId: SHARE_IDS.ordinary,
      branchId: holder?.homeBranchId ?? IDS.headOffice,
      openedOn: '2026-01-05',
      closedOn: null,
      payoutRoute: null,
      ...more,
    };
  };
  let count = 0;
  const movement = (
    accountId: string,
    type: FakeShareMovement['type'],
    amount: string,
    valueDate: string,
    sourceReference: string,
    more: Partial<FakeShareMovement> = {},
  ): FakeShareMovement => {
    count += 1;
    const serial = String(count).padStart(12, '0');
    return {
      id: `5b100000-0000-4000-8000-${serial}`,
      accountId,
      type,
      amount,
      valueDate,
      sourceReference,
      journalEntryId: `5b200000-0000-4000-8000-${serial}`,
      reversesMovementId: null,
      reason: null,
      createdBy: IDS.checker,
      ...more,
    };
  };
  const { recorded, recordedSavers, daudi, westlands, exited } = SHARE_ACCOUNT_IDS;
  const day = (index: number) => String(index + 1).padStart(2, '0');
  const payments = Array.from({ length: 28 }, (_, index) =>
    movement(
      recorded,
      'CONTRIBUTION',
      '500.00',
      `2026-02-${day(index)}`,
      `officer:RCT-${day(index)}`,
    ),
  );
  const mistaken = movement(
    recorded,
    'CONTRIBUTION',
    '5000.00',
    '2026-06-02',
    'officer:RCT-000131',
  );
  return {
    shareAccounts: [
      account(recorded, MEMBER_IDS.recorded),
      account(recordedSavers, MEMBER_IDS.recorded, {
        productId: SHARE_IDS.savers,
        payoutRoute: 'REINVEST',
      }),
      account(daudi, MEMBER_IDS.daudi),
      account(westlands, MEMBER_IDS.westlands),
      account(exited, MEMBER_IDS.exited, { closedOn: '2026-05-29' }),
    ],
    shareMovements: [
      movement(recorded, 'OPENING', '10000.00', '2026-01-05', 'opening:GF-000001-ORDINARY'),
      ...payments,
      mistaken,
      movement(recorded, 'REVERSAL', '-5000.00', '2026-06-03', `reversal:${mistaken.id}`, {
        reversesMovementId: mistaken.id,
        reason: 'Paid by another member',
        createdBy: IDS.jane,
      }),
      movement(recordedSavers, 'CONTRIBUTION', '1250.00', '2026-03-02', 'officer:RCT-000098'),
      movement(daudi, 'CONTRIBUTION', '20000.00', '2026-01-05', 'officer:RCT-000012'),
      movement(westlands, 'CONTRIBUTION', '15000.00', '2026-01-05', 'officer:RCT-000013'),
      movement(exited, 'CONTRIBUTION', '20000.00', '2026-01-05', 'officer:RCT-000014'),
      movement(exited, 'TRANSFER_OUT', '-20000.00', '2026-05-28', 'transfer:5b300000'),
    ],
  };
}

/** The members of `members` with share accounts, under the products and by-laws of `shares`. */
function shareAccountsScenario(...codes: string[]): RunState {
  const { bylaws, mappingSets, shareProducts, shareProductVersions, sharePack } = sharesScenario();
  return {
    ...withAdminPermission(membersScenario(), 'share_product.view', ...codes),
    bylaws,
    mappingSets,
    shareProducts,
    shareProductVersions,
    sharePack,
    ...shareAccountsSeed(),
  };
}

const sharePaymentsScenario = () =>
  shareAccountsScenario(
    'share_account.view',
    'share_movement.post',
    'share_movement.reverse',
    'journal.view',
    'journal.reverse',
  );

/** `share_transfer`, `share_reversal` and `share_offset` (V102, V103 and V105), in the 5b block. */
export const SHARE_REQUEST_IDS = {
  /** The recorded member's to Daudi, asked by the checker. */
  transfer: '5b400000-0000-4000-8000-000000000001',
  /** Jane's own. */
  ownTransfer: '5b400000-0000-4000-8000-000000000002',
  /** To a member of Westlands, so between two branches. */
  toWestlands: '5b400000-0000-4000-8000-000000000003',
  /** To somebody who is still an applicant. */
  toApplicant: '5b400000-0000-4000-8000-000000000004',
  rejected: '5b400000-0000-4000-8000-000000000005',
  /** Of the recorded member's payment RCT-05, recorded by the checker and asked by somebody else. */
  reversal: '5b500000-0000-4000-8000-000000000001',
  offset: '5b600000-0000-4000-8000-000000000001',
} as const;

function shareRequestsScenario(...codes: string[]): RunState {
  const { recorded, daudi } = SHARE_ACCOUNT_IDS;
  const state = shareAccountsScenario('share_account.view', ...codes);
  const open = {
    status: 'PENDING' as const,
    proposedBy: IDS.checker,
    decidedBy: null,
    decidedAt: null,
    decisionReason: null,
  };
  const transfer = (
    id: string,
    toMemberId: string,
    day: string,
    more: Partial<FakeShareTransfer> = {},
  ): FakeShareTransfer => ({
    ...open,
    id,
    fromAccountId: recorded,
    toMemberId,
    toAccountId: null,
    amount: '4000.00',
    reason: 'The member asked in writing',
    minuteReference: null,
    committeeMetOn: null,
    proposedAt: `2026-09-${day}T08:00:00Z`,
    ...more,
  });
  return {
    ...state,
    shareTransfers: [
      transfer(SHARE_REQUEST_IDS.transfer, MEMBER_IDS.daudi, '06'),
      transfer(SHARE_REQUEST_IDS.ownTransfer, MEMBER_IDS.esther, '05', {
        proposedBy: IDS.jane,
      }),
      transfer(SHARE_REQUEST_IDS.toWestlands, MEMBER_IDS.westlands, '04'),
      transfer(SHARE_REQUEST_IDS.toApplicant, MEMBER_IDS.draft, '03'),
      transfer(SHARE_REQUEST_IDS.rejected, MEMBER_IDS.farida, '01', {
        status: 'REJECTED',
        decidedBy: IDS.jane,
        decidedAt: '2026-09-02T08:00:00Z',
        decisionReason: 'The committee did not agree',
      }),
    ],
    shareReversals: [
      {
        ...open,
        id: SHARE_REQUEST_IDS.reversal,
        movementId:
          state.shareMovements?.find(({ sourceReference }) => sourceReference === 'officer:RCT-05')
            ?.id ?? '',
        accountId: recorded,
        reason: 'Posted to the wrong member',
        proposedAt: '2026-09-06T09:00:00Z',
      },
    ],
    shareOffsets: [
      {
        ...open,
        id: SHARE_REQUEST_IDS.offset,
        accountId: daudi,
        kind: 'DEFAULT_SEIZURE',
        loanReference: LOAN_ACCOUNT_IDS.late,
        amount: '20000.00',
        noticeGivenOn: '2026-07-01',
        approvingOfficers: [IDS.checker],
        reason: 'Ninety days without a payment',
        proposedAt: '2026-09-06T10:00:00Z',
      },
    ],
  };
}

const decidesShareRequests = () =>
  shareRequestsScenario(
    'share_movement.reverse',
    'share_transfer.request',
    'share_transfer.approve',
    'share_offset.request',
    'share_offset.approve',
    'journal.view',
    'journal.reverse',
  );

/** `dividend_declaration` (V106), in the 5c block, on appropriations of the 5d block. */
export const DIVIDEND_IDS = {
  /** Of the surplus of 2025, whatever the scenario makes of it. */
  current: '5c000000-0000-4000-8000-000000000001',
  /** Of 2024: posted, and paid where members chose shares. */
  paid: '5c000000-0000-4000-8000-000000000002',
  surplus2025: '5d000000-0000-4000-8000-000000000001',
  surplus2024: '5d000000-0000-4000-8000-000000000002',
} as const;

/** Two surpluses with an amount set aside for a dividend. The dividend of 2024 is paid; `current` says
 * what there is of the one of 2025, and nothing is declared from it without. */
function dividendsScenario(current: Partial<FakeDividend> | null, ...codes: string[]): RunState {
  const surplus = (id: string, year: number): FakeAppropriation => ({
    id,
    yearEndDate: `${String(year)}-12-31`,
    agmDate: `${String(year + 1)}-08-28`,
    postingDate: `${String(year + 1)}-09-07`,
    surplusSource: 'LEDGER',
    netSurplus: '500000.000000',
    minimumPercent: '20.0000',
    narrative: null,
    status: 'POSTED',
    statusReason: null,
    createdBy: IDS.checker,
    submittedBy: IDS.checker,
    submittedAt: `${String(year + 1)}-09-07T07:00:00Z`,
    decidedBy: IDS.jane,
    decidedAt: `${String(year + 1)}-09-07T07:30:00Z`,
    postingRequestId: null,
    reversedBy: null,
    reversedAt: null,
    reversalPostingRequestId: null,
    rowVersion: 2,
    lines: [
      {
        kind: 'STATUTORY_RESERVE',
        accountId: '5d100000-0000-4000-8000-000000000001',
        amount: '100000.000000',
      },
      {
        kind: 'DIVIDEND',
        accountId: '5d100000-0000-4000-8000-000000000002',
        amount: '10000.000000',
      },
    ],
  });
  const declared = (
    id: string,
    appropriationId: string,
    more: Partial<FakeDividend>,
  ): FakeDividend => ({
    id,
    appropriationId,
    status: 'DRAFT',
    rates: [
      { productId: SHARE_IDS.ordinary, percent: '12.5' },
      { productId: SHARE_IDS.savers, percent: '8' },
    ],
    worked: true,
    evidence: null,
    regulatorReference: null,
    taxPercent: null,
    returnReason: null,
    submittedBy: null,
    submittedAt: null,
    approvedBy: null,
    approvedAt: null,
    reversedBy: null,
    reversedAt: null,
    reversalReason: null,
    paid: {},
    createdBy: IDS.checker,
    createdAt: '2026-09-07T08:00:00Z',
    ...more,
  });
  return {
    ...shareAccountsScenario('share_account.view', 'dividend.view', ...codes),
    appropriations: [
      surplus(DIVIDEND_IDS.surplus2025, 2025),
      surplus(DIVIDEND_IDS.surplus2024, 2024),
    ],
    dividendPack: { taxPercent: '5.0000', regulatorRequired: true },
    dividends: [
      declared(DIVIDEND_IDS.paid, DIVIDEND_IDS.surplus2024, {
        ...DIVIDEND_PENDING,
        status: 'POSTED',
        taxPercent: '5.0000',
        approvedBy: IDS.jane,
        approvedAt: '2025-09-08T09:00:00Z',
        createdAt: '2025-09-07T08:00:00Z',
        submittedAt: '2025-09-07T09:00:00Z',
        paid: { [SHARE_ACCOUNT_IDS.recordedSavers]: 'REINVEST' },
      }),
      ...(current === null
        ? []
        : [declared(DIVIDEND_IDS.current, DIVIDEND_IDS.surplus2025, current)]),
    ],
  };
}

/** `%PDF-1.4`, enough of a file for the fake document store. */
const DIVIDEND_EVIDENCE = { contentType: 'application/pdf', content: 'JVBERi0xLjQ=' };
const DIVIDEND_PENDING = {
  status: 'PENDING_APPROVAL',
  evidence: DIVIDEND_EVIDENCE,
  regulatorReference: 'SASRA/DIV/2026/014',
  submittedBy: IDS.checker,
  submittedAt: '2026-09-07T09:00:00Z',
} satisfies Partial<FakeDividend>;
const PREPARES_DIVIDENDS = ['dividend.prepare', 'appropriation.view'];
const DECIDES_DIVIDENDS = ['dividend.approve', 'journal.view', 'journal.reverse'];

/** Turns off the second person for dividends. */
const withOwnDividendsApproved = (state: RunState): RunState => ({
  ...state,
  tenantSettings: [
    ...state.tenantSettings,
    {
      organisationId: IDS.greenfield,
      key: 'require_maker_checker_for_dividends',
      value: 'false',
      valueType: 'BOOLEAN',
      sensitive: false,
    },
  ],
});

/** Three members behind with their compulsory shares, one of them at Westlands. */
const sharesBehindScenario = (): RunState => ({
  ...shareAccountsScenario('share_account.view'),
  shareArrears: [
    {
      memberId: MEMBER_IDS.esther,
      milestone: 'INITIAL',
      dueOn: '2026-08-01',
      required: '5000.00',
      paid: '1250.00',
    },
    {
      memberId: MEMBER_IDS.farida,
      milestone: 'FULL',
      dueOn: '2026-07-15',
      required: '20000.00',
      paid: '0.00',
    },
    {
      memberId: MEMBER_IDS.westlands,
      milestone: 'FULL',
      dueOn: '2026-09-01',
      required: '20000.00',
      paid: '15000.00',
    },
  ],
});

/** Daudi has died. Their first nominee already has a part of the shares. */
function shareNomineesScenario(): RunState {
  const state = shareAccountsScenario('share_account.view', 'share_transfer.request');
  const nominee = (serial: number, fullName: string, allocationPercent: string) => ({
    id: `1e300000-0000-4000-8000-00000000004${String(serial)}`,
    kind: 'NOMINEE' as const,
    fullName,
    relationship: 'Child',
    contact: '+254700000102',
    allocationPercent,
  });
  return {
    ...state,
    members: state.members?.map((member) =>
      member.id === MEMBER_IDS.daudi
        ? {
            ...member,
            status: 'EXITING',
            relatedParties: [
              nominee(1, 'Neema Sample', '40.00'),
              nominee(2, 'Tumaini Sample', '50.00'),
            ],
          }
        : member,
    ),
    memberExits: [
      {
        id: '1eb00000-0000-4000-8000-000000000041',
        memberId: MEMBER_IDS.daudi,
        kind: 'DECEASED',
        status: 'REQUESTED',
        noticeGivenOn: '2026-08-20',
        effectiveOn: '2026-08-20',
        previousStatus: 'ACTIVE',
        requestedBy: IDS.checker,
        requestedAt: '2026-08-20T08:00:00Z',
        rowVersion: 0,
      },
    ],
    shareMovements: [
      ...(state.shareMovements ?? []),
      {
        id: '5b100000-0000-4000-8000-000000000901',
        accountId: SHARE_ACCOUNT_IDS.daudi,
        type: 'TRANSFER_OUT',
        amount: '-8000.00',
        valueDate: '2026-08-28',
        sourceReference: 'transfer:5b400000-0000-4000-8000-000000000041',
        journalEntryId: '5b200000-0000-4000-8000-000000000901',
        reversesMovementId: null,
        reason: null,
        createdBy: IDS.checker,
      },
    ],
  };
}

// Layer 15 (profile) seed IDs — 15000000-… per the lane rules; never reused.
const PROFILE_IDS = {
  legacyRole: '15000000-0000-4000-8000-000000000001',
  legacyGrant: '15000000-0000-4000-8000-000000000002',
  branchAdminGrant: '15000000-0000-4000-8000-000000000003',
} as const;

/**
 * A DISABLED role (which grants nothing) and TENANT_ADMIN a second time, through a BRANCH grant:
 * `/auth/me` lists each ACTIVE role once, so neither shows (BG-23). Spreads `greenfieldTenant()`
 * so collections later layers add still carry over.
 */
function profileRoles(): RunState {
  const state = greenfieldTenant();
  return {
    ...state,
    roles: [
      ...state.roles,
      {
        ...role(PROFILE_IDS.legacyRole, IDS.greenfield, 'LEGACY_TELLER', 'Legacy teller', [
          'user.suspend',
        ]),
        systemRole: false,
        status: 'DISABLED',
      },
    ],
    roleAssignments: [
      ...state.roleAssignments,
      tenantRoleAssignment(
        PROFILE_IDS.legacyGrant,
        IDS.greenfield,
        IDS.jane,
        PROFILE_IDS.legacyRole,
      ),
      {
        ...tenantRoleAssignment(
          PROFILE_IDS.branchAdminGrant,
          IDS.greenfield,
          IDS.jane,
          IDS.tenantAdminRole,
        ),
        scopeType: 'BRANCH',
        branchId: IDS.headOffice,
      },
    ],
  };
}

/** Layer 08 seed IDs (lane rules §5). */
export const BRANCH_SCENARIO_IDS = {
  mary: '08000000-0000-4000-8000-000000000001',
  peter: '08000000-0000-4000-8000-000000000002',
  maryMembership: '08000000-0000-4000-8000-000000000003',
  peterMembership: '08000000-0000-4000-8000-000000000004',
  karen: '08000000-0000-4000-8000-000000000005',
  thikaRoad: '08000000-0000-4000-8000-000000000006',
  kisumu: '08000000-0000-4000-8000-000000000007',
  oldTown: '08000000-0000-4000-8000-000000000008',
  maryAtWestlands: '08000000-0000-4000-8000-000000000009',
  peterAtWestlands: '08000000-0000-4000-8000-00000000000a',
  peterAtHeadOffice: '08000000-0000-4000-8000-00000000000b',
  thikaRoadDraftEvent: '08000000-0000-4000-8000-00000000000c',
  karenDraftEvent: '08000000-0000-4000-8000-00000000000d',
} as const;

/** Real TENANT_ADMIN codes (contract §J), granted only in this scenario so `default` stays the
 * read-only gating scenario (e2e/branches.spec.ts "offers no mutations without the permissions"). */
const BRANCH_ADMIN_CODES = [
  'branch.create',
  'branch.update',
  'branch.approve',
  'branch.suspend',
  'branch.reactivate',
  'branch.close',
  'user.assign_branch',
  'user.revoke_branch',
];

function branchDraftEvent(
  id: string,
  branchId: string,
  actorUserId: string,
  occurredAt: string,
): FakeAuditEvent {
  return {
    id,
    organisationId: IDS.greenfield,
    occurredAt,
    actorUserId,
    actorType: 'USER',
    branchId: null,
    entityType: 'BRANCH',
    entityId: branchId,
    action: 'branch.create_draft',
    outcome: 'SUCCESS',
    severity: 'INFO',
    reason: null,
    beforeJson: null,
    afterJson: '{"status":"DRAFT"}',
    metadataJson: '{}',
  };
}

/**
 * Layer 08: a copy of `default` plus two staff members, one branch per lifecycle state, and
 * Westlands assignments — Mary's HOME is her only one (the last-assignment 409), Peter also holds
 * Head Office. Thika Road was drafted by Mary (so Jane may activate it); Karen by Jane.
 */
function branchesScenario(): RunState {
  const state = greenfieldTenant();
  const ids = BRANCH_SCENARIO_IDS;
  const person = (id: string, username: string, displayName: string): FakeUser => ({
    id,
    username,
    email: `${username}@greenfield.example`,
    displayName,
    status: 'ACTIVE',
    keycloakSubject: `e2e-${username}`,
  });
  const staff = (id: string, userId: string): FakeMembership => ({
    ...membership(id, IDS.greenfield, userId),
    type: 'STAFF',
  });
  const extra = (
    id: string,
    code: string,
    name: string,
    overrides: Partial<FakeBranch>,
  ): FakeBranch => ({
    ...branch(id, IDS.greenfield, code, name, 'OPERATIONS'),
    ...overrides,
  });
  return {
    ...state,
    users: [
      ...state.users,
      person(ids.mary, 'mary.wanjiku', 'Mary Wanjiku'),
      person(ids.peter, 'peter.otieno', 'Peter Otieno'),
    ],
    memberships: [
      ...state.memberships,
      staff(ids.maryMembership, ids.mary),
      staff(ids.peterMembership, ids.peter),
    ],
    branches: [
      ...state.branches,
      extra(ids.karen, 'KAREN', 'Karen Branch', {
        status: 'DRAFT',
        draftedBy: IDS.jane,
        createdAt: '2026-09-01T08:00:00Z',
      }),
      extra(ids.thikaRoad, 'THIKA_ROAD', 'Thika Road Branch', {
        status: 'PENDING_APPROVAL',
        draftedBy: ids.mary,
        parentBranchId: IDS.headOffice,
        createdAt: '2026-09-02T08:00:00Z',
      }),
      extra(ids.kisumu, 'KISUMU', 'Kisumu Branch', {
        status: 'SUSPENDED',
        statusReason: 'Cash audit in progress',
        createdAt: '2026-08-01T08:00:00Z',
      }),
      // A long name: the 375 px a11y cases prove it never scrolls the page (index item 4).
      extra(
        ids.oldTown,
        'OLD_TOWN',
        'Old Town Branch — Moi Avenue, Tom Mboya Street and River Road Customer Service Centre',
        {
          status: 'CLOSED',
          statusReason: 'Merged into Westlands',
          createdAt: '2026-07-15T08:00:00Z',
        },
      ),
    ],
    branchAssignments: [
      ...state.branchAssignments,
      assignment(ids.maryAtWestlands, IDS.greenfield, ids.mary, IDS.westlands, 'HOME'),
      assignment(ids.peterAtWestlands, IDS.greenfield, ids.peter, IDS.westlands, 'OPERATE'),
      assignment(ids.peterAtHeadOffice, IDS.greenfield, ids.peter, IDS.headOffice, 'HOME'),
    ],
    roles: state.roles.map((candidate) => ({
      ...candidate,
      permissions: [...candidate.permissions, ...BRANCH_ADMIN_CODES],
    })),
    auditEvents: [
      ...state.auditEvents,
      branchDraftEvent(ids.thikaRoadDraftEvent, ids.thikaRoad, ids.mary, '2026-09-02T08:00:00Z'),
      branchDraftEvent(ids.karenDraftEvent, ids.karen, IDS.jane, '2026-09-01T08:00:00Z'),
    ],
  };
}

/** bg-adopt 09 seed IDs (lane rules §5). */
export const BRANCH_SCOPED_IDS = {
  role: 'a9000000-0000-4000-8000-000000000001',
  grant: 'a9000000-0000-4000-8000-000000000002',
  westlandsGrant: 'a9000000-0000-4000-8000-000000000003',
  viewerRole: 'a9000000-0000-4000-8000-000000000004',
  viewerGrant: 'a9000000-0000-4000-8000-000000000005',
} as const;

/** The codes `branches-branch-scoped` holds only at Head Office. */
const HEAD_OFFICE_ONLY = [
  'branch.view',
  'branch_assignment.view',
  'user.assign_branch',
  'user.revoke_branch',
  ...BRANCH_ADMIN_CODES,
];

/**
 * bg-adopt 09 (BG-03): `branches`, with Jane's branch codes on a BRANCH grant at Head Office
 * instead of her tenant role. The platform checks the target branch, so she reads and acts on Head
 * Office (with it selected, for a mutation's own gate) and is refused every other branch with 403.
 */
function branchesBranchScopedScenario(): RunState {
  const state = withoutPermission(branchesScenario(), ...HEAD_OFFICE_ONLY);
  return {
    ...state,
    roles: [
      ...state.roles,
      {
        ...role(BRANCH_SCOPED_IDS.role, IDS.greenfield, 'HEAD_OFFICE_ADMIN', 'Head office admin', [
          ...new Set(HEAD_OFFICE_ONLY),
        ]),
        systemRole: false,
      },
    ],
    roleAssignments: [
      ...state.roleAssignments,
      {
        ...tenantRoleAssignment(
          BRANCH_SCOPED_IDS.grant,
          IDS.greenfield,
          IDS.jane,
          BRANCH_SCOPED_IDS.role,
        ),
        scopeType: 'BRANCH',
        branchId: IDS.headOffice,
      },
    ],
  };
}

/**
 * BG-03: `branches-branch-scoped`, with the same role granted at Westlands too. A mutation's own gate
 * reads the selected context and the service the target, so with either branch selected Jane acts
 * on both, and at All branches on neither.
 */
function branchesTwoBranchScopedScenario(): RunState {
  const state = branchesBranchScopedScenario();
  return {
    ...state,
    roleAssignments: [
      ...state.roleAssignments,
      {
        ...tenantRoleAssignment(
          BRANCH_SCOPED_IDS.westlandsGrant,
          IDS.greenfield,
          IDS.jane,
          BRANCH_SCOPED_IDS.role,
        ),
        scopeType: 'BRANCH',
        branchId: IDS.westlands,
      },
    ],
  };
}

/** Layer 09 seed IDs (lane rules §5). The fake permission catalogue (routes/roles.mts) numbers
 * its own ids from …0100 in the same prefix. */
export const ROLE_SCENARIO_IDS = {
  grace: '09000000-0000-4000-8000-000000000001',
  graceMembership: '09000000-0000-4000-8000-000000000002',
  graceAtWestlands: '09000000-0000-4000-8000-000000000003',
  tom: '09000000-0000-4000-8000-000000000004',
  tomMembership: '09000000-0000-4000-8000-000000000005',
  tomAtHeadOffice: '09000000-0000-4000-8000-000000000006',
  teller: '09000000-0000-4000-8000-000000000007',
  opsSupervisor: '09000000-0000-4000-8000-000000000008',
  loansOfficer: '09000000-0000-4000-8000-000000000009',
  branchManager: '09000000-0000-4000-8000-00000000000a',
  compliance: '09000000-0000-4000-8000-00000000000b',
  graceTellerAtWestlands: '09000000-0000-4000-8000-00000000000c',
  tomTeller: '09000000-0000-4000-8000-00000000000d',
  janeCompliance: '09000000-0000-4000-8000-00000000000e',
  janeLoansOfficer: '09000000-0000-4000-8000-00000000000f',
  cashDesk: '09000000-0000-4000-8000-000000000010',
  tomCashDesk: '09000000-0000-4000-8000-000000000011',
} as const;

/** Real TENANT_ADMIN codes (contract §J), granted only in this scenario so `default` stays the
 * read-only gating scenario (e2e/roles.spec.ts "offers no mutations without the permissions"). */
const ROLE_ADMIN_CODES = [
  'role.create',
  'role.update',
  'role.activate',
  'role.deactivate',
  'role.archive',
  'role.assign_permission',
  'role.remove_permission',
  'user.assign_role',
  'user.revoke_role',
];

/**
 * Layer 09: a copy of `default` plus two staff members (Grace HOME at Westlands, Tom HOME at Head
 * Office), a second system role, and four custom roles (one DISABLED, one long-named), plus an
 * ARCHIVED one Tom once held (ADR 0035). Grace holds Teller at Westlands only and Tom holds it
 * institution-wide. Jane holds the long-named role, so she can revoke her own assignment and keep
 * her access through TENANT_ADMIN.
 */
function rolesScenario(): RunState {
  const state = greenfieldTenant();
  const ids = ROLE_SCENARIO_IDS;
  const person = (id: string, username: string, displayName: string): FakeUser => ({
    id,
    username,
    email: `${username}@greenfield.example`,
    displayName,
    status: 'ACTIVE',
    keycloakSubject: `e2e-${username}`,
  });
  const staff = (id: string, userId: string): FakeMembership => ({
    ...membership(id, IDS.greenfield, userId),
    type: 'STAFF',
  });
  const custom = (
    id: string,
    code: string,
    name: string,
    permissions: string[],
    createdAt: string,
    overrides: Partial<FakeRole> = {},
  ): FakeRole => ({
    ...role(id, IDS.greenfield, code, name, permissions),
    systemRole: false,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  });
  return {
    ...state,
    users: [
      ...state.users,
      person(ids.grace, 'grace.achieng', 'Grace Achieng'),
      person(ids.tom, 'tom.kiprop', 'Tom Kiprop'),
    ],
    memberships: [
      ...state.memberships,
      staff(ids.graceMembership, ids.grace),
      staff(ids.tomMembership, ids.tom),
    ],
    branchAssignments: [
      ...state.branchAssignments,
      assignment(ids.graceAtWestlands, IDS.greenfield, ids.grace, IDS.westlands, 'HOME'),
      assignment(ids.tomAtHeadOffice, IDS.greenfield, ids.tom, IDS.headOffice, 'HOME'),
    ],
    roles: [
      ...state.roles.map((candidate) => ({
        ...candidate,
        permissions: [...candidate.permissions, ...ROLE_ADMIN_CODES],
      })),
      {
        ...role(ids.branchManager, IDS.greenfield, 'BRANCH_MANAGER', 'Branch manager', [
          'branch.view',
          'branch.suspend',
          'user.assign_branch',
          'business_date.view',
        ]),
        createdAt: '2026-07-01T08:05:00Z',
      },
      custom(
        ids.loansOfficer,
        'LOANS_OFFICER',
        'Loans officer',
        ['user.view'],
        '2026-07-20T08:00:00Z',
        {
          status: 'DISABLED',
          description: 'Retired with the old loans desk.',
        },
      ),
      custom(
        ids.teller,
        'TELLER',
        'Teller',
        ['business_date.view', 'branch.view'],
        '2026-08-01T08:00:00Z',
        {
          description: 'Front-desk cash and member service.',
        },
      ),
      custom(
        ids.opsSupervisor,
        'OPS_SUPERVISOR',
        'Operations supervisor',
        ['business_date.view', 'cob.start', 'business_date.advance'],
        '2026-08-10T08:00:00Z',
      ),
      // A long name: the 375 px a11y cases prove it never scrolls the page (index item 4).
      custom(
        ids.compliance,
        'COMPLIANCE',
        'Compliance, risk and internal audit reviewer for member savings and credit operations',
        ['audit.view'],
        '2026-08-20T08:00:00Z',
      ),
      // Archived roles leave the default list; their assignments were revoked first.
      custom(ids.cashDesk, 'CASH_DESK', 'Cash desk', ['branch.view'], '2026-06-01T08:00:00Z', {
        status: 'ARCHIVED',
      }),
    ],
    roleAssignments: [
      ...state.roleAssignments,
      {
        ...tenantRoleAssignment(ids.tomCashDesk, IDS.greenfield, ids.tom, ids.cashDesk),
        status: 'REVOKED',
      },
      {
        ...tenantRoleAssignment(ids.graceTellerAtWestlands, IDS.greenfield, ids.grace, ids.teller),
        scopeType: 'BRANCH',
        branchId: IDS.westlands,
      },
      tenantRoleAssignment(ids.tomTeller, IDS.greenfield, ids.tom, ids.teller),
      tenantRoleAssignment(ids.janeCompliance, IDS.greenfield, IDS.jane, ids.compliance),
    ],
  };
}

/** Layer 16 seed IDs (lane rules §5). `otherOperator` is only a maker id: no user row needs it. */
export const TENANT_SCENARIO_IDS = {
  umoja: '16000000-0000-4000-8000-000000000001',
  harambee: '16000000-0000-4000-8000-000000000002',
  mwangaza: '16000000-0000-4000-8000-000000000003',
  pwani: '16000000-0000-4000-8000-000000000004',
  kilimo: '16000000-0000-4000-8000-000000000005',
  nairobiMetro: '16000000-0000-4000-8000-000000000006',
  otherOperator: '16000000-0000-4000-8000-000000000007',
} as const;

/** A checker's reason at the platform's bound (500 characters), in words around one unbroken
 * 70-character path: the 375 px cases prove a returned draft's Overview wraps it (Review Focus 5). */
export const LONG_RETURN_REASON = (
  'Attach the board resolution and the registration certificate ' +
  '(CS-2019-0042/registration-certificate/board-resolution-2026-09-01.pdf), and correct the ' +
  'registration number. '
)
  .repeat(4)
  .slice(0, 500);

/** Real platform codes (PLATFORM_SUPER_ADMIN holds all 80, contract §J), granted only here, so that
 * `platform-operator` stays the read-only gating scenario (e2e/platform-tenants.spec.ts). */
const PLATFORM_TENANT_CODES = [
  'regulatory_pack.view',
  // V65 (#513): the platform binding mutations.
  'regulatory_binding.request',
  'regulatory_binding.approve',
  'tenant.create',
  'tenant.update_draft',
  'tenant.submit_for_approval',
  'tenant.approve',
  'tenant.reject',
  'tenant.suspend',
  'tenant.reactivate',
  'tenant.deprovision',
  'tenant.bootstrap_retry',
];

/**
 * Layer 16: a copy of `platform-operator` plus one institution per lifecycle state. Jane drafted
 * Umoja, which a checker returned for changes with a 500-character reason (BG-01). Another operator
 * drafted Mwangaza and Jane submitted it, so she can't approve it; another operator drafted and
 * submitted Harambee, so she can. The three requests hold the first administrator they were
 * drafted with (BG-14). Pwani's bootstrap failed, and the long-named one was rejected.
 */
function platformTenantsScenario(): RunState {
  const state = platformOperator();
  const ids = TENANT_SCENARIO_IDS;
  const on = (date: string) => ({ createdAt: date, updatedAt: date });
  return {
    ...state,
    organisations: [
      ...state.organisations,
      organisation(ids.umoja, 'umoja-teachers', 'Umoja Teachers SACCO', {
        ...on('2026-09-05T08:00:00Z'),
        status: 'DRAFT',
        bootstrapStatus: 'DRAFT',
        createdBy: IDS.jane,
        regulatoryPackCode: 'KE-SASRA-NWDT',
        // Another maker chose Umoja's pack, so Jane (who created the draft) may not change it.
        packRequestedBy: ids.otherOperator,
        legalName: 'Umoja Teachers Co-operative Society Ltd',
        statusReason: LONG_RETURN_REASON,
        admin: {
          email: 'wanjiku@umoja.example',
          username: 'wanjiku.kamau',
          displayName: 'Wanjiku Kamau',
          phoneE164: '+254712000201',
          sendApplicationInvite: true,
        },
      }),
      organisation(ids.harambee, 'harambee-farmers', 'Harambee Farmers SACCO', {
        ...on('2026-09-04T08:00:00Z'),
        status: 'PENDING_APPROVAL',
        bootstrapStatus: 'PENDING_ACTIVATION',
        // Tanzania: the deployment serves only the Kenyan and Tanzanian packs (V64).
        countryCode: 'TZ',
        baseCurrencyCode: 'TZS',
        timezone: 'Africa/Dar_es_Salaam',
        regulatoryPackCode: 'TZ-TCDC-TIER3A',
        packRequestedBy: ids.otherOperator,
        createdBy: ids.otherOperator,
        submittedBy: ids.otherOperator,
        legalName: 'Harambee Farmers Savings and Credit Co-operative Society Ltd',
        registrationNumber: 'CS/2018/0117',
        admin: {
          email: 'okello@harambee.example',
          username: 'james.okello',
          displayName: 'James Okello',
          phoneE164: '+256712000202',
          sendApplicationInvite: false,
        },
      }),
      organisation(ids.mwangaza, 'mwangaza-savings', 'Mwangaza Savings SACCO', {
        ...on('2026-09-03T08:00:00Z'),
        status: 'PENDING_APPROVAL',
        bootstrapStatus: 'PENDING_ACTIVATION',
        regulatoryPackCode: 'KE-SASRA-NWDT',
        packRequestedBy: ids.otherOperator,
        createdBy: ids.otherOperator,
        submittedBy: IDS.jane,
        admin: {
          email: 'achieng@mwangaza.example',
          username: 'achieng.odhiambo',
          displayName: 'Achieng Odhiambo',
          phoneE164: '+254712000203',
          sendApplicationInvite: false,
        },
      }),
      organisation(ids.pwani, 'pwani-fishermen', 'Pwani Fishermen SACCO', {
        ...on('2026-08-20T08:00:00Z'),
        bootstrapStatus: 'FAILED',
        // One of V24's closed set (InitialAdministratorBootstrapFailureCode), never free text.
        bootstrapFailureCode: 'IDENTITY_PROVIDER_FAILED',
      }),
      organisation(ids.kilimo, 'kilimo-bora', 'Kilimo Bora SACCO', {
        ...on('2026-08-10T08:00:00Z'),
        status: 'SUSPENDED',
      }),
      // A 100-character name, the backend's maximum: the 375 px a11y cases prove it never scrolls
      // the page (index item 4).
      organisation(
        ids.nairobiMetro,
        'nairobi-metro-teachers',
        'Nairobi Metropolitan Public Service Teachers and Allied Workers Savings and Credit Co-op Society Ltd',
        {
          ...on('2026-08-01T08:00:00Z'),
          status: 'REJECTED',
          bootstrapStatus: 'DRAFT',
          countryCode: 'TZ',
          baseCurrencyCode: 'TZS',
          timezone: 'Africa/Dar_es_Salaam',
        },
      ),
    ],
    roles: state.roles.map((candidate) => ({
      ...candidate,
      permissions: [...candidate.permissions, ...PLATFORM_TENANT_CODES],
    })),
  };
}

/** Layer 10 seed IDs (lane rules §5). Assignments use …0002nn, role assignments …0003nn, audit
 * events …0004nn. */
export const USER_SCENARIO_IDS = {
  victor: '10000000-0000-4000-8000-000000000001',
  victorMembership: '10000000-0000-4000-8000-000000000002',
  amina: '10000000-0000-4000-8000-000000000003',
  aminaMembership: '10000000-0000-4000-8000-000000000004',
  brian: '10000000-0000-4000-8000-000000000005',
  brianMembership: '10000000-0000-4000-8000-000000000006',
  carol: '10000000-0000-4000-8000-000000000007',
  carolMembership: '10000000-0000-4000-8000-000000000008',
  daniel: '10000000-0000-4000-8000-000000000009',
  danielMembership: '10000000-0000-4000-8000-00000000000a',
  esther: '10000000-0000-4000-8000-00000000000b',
  estherMembership: '10000000-0000-4000-8000-00000000000c',
  felix: '10000000-0000-4000-8000-00000000000d',
  felixMembership: '10000000-0000-4000-8000-00000000000e',
  gladys: '10000000-0000-4000-8000-00000000000f',
  gladysMembership: '10000000-0000-4000-8000-000000000010',
  hassan: '10000000-0000-4000-8000-000000000011',
  hassanMembership: '10000000-0000-4000-8000-000000000012',
  wanjiru: '10000000-0000-4000-8000-000000000013',
  wanjiruMembership: '10000000-0000-4000-8000-000000000014',
  ann: '10000000-0000-4000-8000-000000000015',
  annMembership: '10000000-0000-4000-8000-000000000016',
  joann: '10000000-0000-4000-8000-000000000017',
  joannMembership: '10000000-0000-4000-8000-000000000018',
  teller: '10000000-0000-4000-8000-000000000019',
  supervisor: '10000000-0000-4000-8000-00000000001a',
  loansOfficer: '10000000-0000-4000-8000-00000000001b',
  aminaTeller: '10000000-0000-4000-8000-000000000301',
  felixBranchTeller: '10000000-0000-4000-8000-000000000307',
} as const;

/** bg-adopt 16 seed IDs (lane rules §5): `users-many-assignments`' outposts end …01–…11, Felix's
 * assignments there …51–…61. */
const MANY_ASSIGNMENTS_ID_PREFIX = 'a1600000-0000-4000-8000-0000000000';

/** Real TENANT_ADMIN codes (contract §J), granted only in `users`, so `default` stays the read-only
 * gating scenario for the users record. */
const USER_ADMIN_CODES = [
  'user.approve',
  'membership.suspend',
  'membership.reactivate',
  'membership.revoke',
  'user.assign_role',
  'user.revoke_role',
  'user.assign_branch',
  'user.revoke_branch',
  // V32 (platform #161): the seeded TENANT_ADMIN edits a membership's type and primary branch.
  'membership.update',
];

/** 100 characters: the backend's display-name maximum (contract §D). */
const LONG_USER_NAME =
  'Wanjiru Njeri Kamau-Otieno Achieng Muthoni Wambui Chebet Jepkoech Nyambura Akinyi Atieno Wairimu Ayo';

function userAuditEvent(
  id: string,
  entityType: string,
  entityId: string,
  action: string,
  actorUserId: string,
  occurredAt: string,
  subjectUserId?: string,
): FakeAuditEvent {
  return {
    id,
    organisationId: IDS.greenfield,
    occurredAt,
    actorUserId,
    // A USER or USER_ACCOUNT row is about its own entity; a MEMBERSHIP row names its person.
    subjectUserId: subjectUserId ?? (entityType === 'MEMBERSHIP' ? null : entityId),
    actorType: 'USER',
    branchId: null,
    entityType,
    entityId,
    action,
    outcome: 'SUCCESS',
    severity: 'INFO',
    reason: null,
    beforeJson: null,
    afterJson: null,
    metadataJson: '{}',
  };
}

/**
 * Layer 10: a copy of `default` plus twelve people, one per onboarding state. Victor is the other
 * administrator and the inviter of Amina, Brian, Daniel and Felix; Jane invited Carol, so Jane's
 * approval of her is a 403 (maker-checker, BG-08). Amina, Carol and Daniel have no identity link,
 * so an approval queues identity provisioning (a 202) unless it is refused first: Daniel's already
 * ran and failed three times, so approving him again, or Retry, requeues it (BG-07, BG-11). Brian
 * has one (a 200). Esther is invited and awaits her first sign-in, so her invitation can be resent.
 * Ann's email sits inside Joann's, and Wanjiru's name is the 100-character maximum. The fake lists
 * newest first, so the directory reads Joann … Victor, then Jane.
 */
function usersScenario(): RunState {
  const state = greenfieldTenant();
  const ids = USER_SCENARIO_IDS;
  const person = (
    id: string,
    username: string,
    displayName: string,
    status: string,
    overrides: Partial<FakeUser> = {},
  ): FakeUser => ({
    id,
    username,
    email: `${username}@greenfield.example`,
    displayName,
    status,
    keycloakSubject: `e2e-${username}`,
    ...overrides,
  });
  const member = (
    id: string,
    userId: string,
    type: string,
    status: string,
    overrides: Partial<FakeMembership> = {},
  ): FakeMembership => ({
    ...membership(id, IDS.greenfield, userId),
    type,
    status,
    ...overrides,
  });
  const homeAt = (
    n: number,
    userId: string,
    branchId: string,
    status = 'ACTIVE',
  ): FakeBranchAssignment => ({
    ...assignment(
      `10000000-0000-4000-8000-${String(200 + n).padStart(12, '0')}`,
      IDS.greenfield,
      userId,
      branchId,
      'HOME',
    ),
    status,
  });
  const grant = (
    n: number,
    userId: string,
    roleId: string,
    overrides: Partial<FakeRoleAssignment> = {},
  ): FakeRoleAssignment => ({
    ...tenantRoleAssignment(
      `10000000-0000-4000-8000-${String(300 + n).padStart(12, '0')}`,
      IDS.greenfield,
      userId,
      roleId,
    ),
    ...overrides,
  });
  const custom = (
    id: string,
    code: string,
    name: string,
    permissions: string[],
    createdAt: string,
    overrides: Partial<FakeRole> = {},
  ): FakeRole => ({
    ...role(id, IDS.greenfield, code, name, permissions),
    systemRole: false,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  });
  const event = (
    n: number,
    entityType: string,
    entityId: string,
    action: string,
    actorUserId: string,
    occurredAt: string,
    subjectUserId?: string,
  ) =>
    userAuditEvent(
      `10000000-0000-4000-8000-${String(400 + n).padStart(12, '0')}`,
      entityType,
      entityId,
      action,
      actorUserId,
      occurredAt,
      subjectUserId,
    );
  return {
    ...state,
    users: [
      ...state.users,
      person(ids.victor, 'victor.otieno', 'Victor Otieno', 'ACTIVE'),
      person(ids.amina, 'amina.odhiambo', 'Amina Odhiambo', 'DRAFT', { identityLinked: false }),
      person(ids.brian, 'brian.kiprono', 'Brian Kiprono', 'ACTIVE'),
      person(ids.carol, 'carol.wambui', 'Carol Wambui', 'DRAFT', { identityLinked: false }),
      person(ids.daniel, 'daniel.mutua', 'Daniel Mutua', 'PROVISIONING_IDP', {
        identityLinked: false,
      }),
      person(ids.esther, 'esther.njoki', 'Esther Njoki', 'INVITED'),
      person(ids.felix, 'felix.omondi', 'Felix Omondi', 'ACTIVE'),
      person(ids.gladys, 'gladys.chebet', 'Gladys Chebet', 'ACTIVE'),
      person(ids.hassan, 'hassan.ali', 'Hassan Ali', 'ACTIVE'),
      // A long name and a long, nested email for the 375 px a11y cases (index item 4).
      person(ids.wanjiru, 'wanjiru.long', LONG_USER_NAME, 'ACTIVE', {
        email:
          'wanjiru.njeri.kamau-otieno.achieng.muthoni@greenfield-teachers-and-public-service-sacco.example',
      }),
      // `ann.mwangi@…` is a substring of `joann.mwangi@…` (Review Focus 1).
      person(ids.ann, 'ann.mwangi', 'Ann Mwangi', 'ACTIVE'),
      person(ids.joann, 'joann.mwangi', 'Joann Mwangi', 'ACTIVE'),
    ],
    memberships: [
      ...state.memberships,
      member(ids.victorMembership, ids.victor, 'ADMIN', 'ACTIVE', {
        primaryBranchId: IDS.headOffice,
      }),
      member(ids.aminaMembership, ids.amina, 'STAFF', 'PENDING_APPROVAL', {
        invitedBy: ids.victor,
        primaryBranchId: IDS.westlands,
      }),
      member(ids.brianMembership, ids.brian, 'STAFF', 'PENDING_APPROVAL', {
        invitedBy: ids.victor,
      }),
      member(ids.carolMembership, ids.carol, 'STAFF', 'PENDING_APPROVAL', {
        invitedBy: IDS.jane,
      }),
      // BG-11: Victor's approval queued Daniel's identity, and all three attempts failed.
      member(ids.danielMembership, ids.daniel, 'STAFF', 'PENDING_APPROVAL', {
        invitedBy: ids.victor,
        dispatch: {
          status: 'FAILED',
          attempts: 3,
          lastError: 'IDENTITY_PROVIDER_FAILED:IdentityProvisioningException',
          updatedAt: '2026-11-24T06:14:00Z',
        },
      }),
      // Esther's identity was provisioned long ago, so her invitation can be resent (BG-11).
      member(ids.estherMembership, ids.esther, 'STAFF', 'ACTIVE', {
        primaryBranchId: IDS.headOffice,
        dispatch: {
          status: 'SUCCEEDED',
          attempts: 1,
          lastError: null,
          updatedAt: '2026-08-02T09:00:00Z',
        },
      }),
      member(ids.felixMembership, ids.felix, 'STAFF', 'ACTIVE', {
        primaryBranchId: IDS.westlands,
      }),
      member(ids.gladysMembership, ids.gladys, 'STAFF', 'SUSPENDED'),
      // Hassan was rejected and revoked here before his approval: never active in Greenfield, so
      // no staff number (V35 numbers only a membership that was), and no identity dispatch of
      // its own, since his account was already ACTIVE through another institution. His HOME
      // assignment and Teller grant were revoked with the membership. A re-invite keeps the null.
      member(ids.hassanMembership, ids.hassan, 'STAFF', 'REVOKED'),
      member(ids.wanjiruMembership, ids.wanjiru, 'AUDITOR', 'ACTIVE'),
      member(ids.annMembership, ids.ann, 'ADMIN', 'ACTIVE'),
      member(ids.joannMembership, ids.joann, 'STAFF', 'ACTIVE'),
    ],
    branchAssignments: [
      ...state.branchAssignments,
      homeAt(1, ids.victor, IDS.headOffice),
      homeAt(2, ids.amina, IDS.westlands),
      homeAt(3, ids.brian, IDS.headOffice),
      homeAt(4, ids.carol, IDS.westlands),
      homeAt(5, ids.daniel, IDS.westlands),
      homeAt(6, ids.esther, IDS.headOffice),
      // Felix's only assignment: revoking it is the last-assignment 409.
      homeAt(7, ids.felix, IDS.westlands),
      homeAt(8, ids.gladys, IDS.headOffice),
      homeAt(9, ids.hassan, IDS.headOffice, 'REVOKED'),
      homeAt(10, ids.joann, IDS.headOffice),
    ],
    roles: [
      ...state.roles.map((candidate) => ({
        ...candidate,
        permissions: [...candidate.permissions, ...USER_ADMIN_CODES],
      })),
      custom(
        ids.teller,
        'TELLER',
        'Teller',
        ['business_date.view', 'branch.view'],
        '2026-08-01T08:00:00Z',
      ),
      custom(
        ids.supervisor,
        'SUPERVISOR',
        'Branch supervisor',
        ['business_date.view'],
        '2026-08-05T08:00:00Z',
      ),
      custom(
        ids.loansOfficer,
        'LOANS_OFFICER',
        'Loans officer',
        ['user.view'],
        '2026-07-20T08:00:00Z',
        { status: 'DISABLED' },
      ),
    ],
    roleAssignments: [
      ...state.roleAssignments,
      grant(1, ids.amina, ids.teller),
      grant(2, ids.brian, ids.teller),
      grant(3, ids.carol, ids.teller),
      grant(4, ids.daniel, ids.teller),
      grant(5, ids.esther, ids.teller),
      grant(6, ids.felix, ids.teller),
      grant(7, ids.felix, ids.teller, { scopeType: 'BRANCH', branchId: IDS.westlands }),
      grant(8, ids.felix, ids.loansOfficer),
      grant(9, ids.gladys, ids.teller),
      grant(10, ids.hassan, ids.teller, { status: 'REVOKED' }),
    ],
    auditEvents: [
      ...state.auditEvents,
      event(1, 'USER', ids.amina, 'user.invite', ids.victor, '2026-09-20T08:00:00Z'),
      event(2, 'USER', ids.brian, 'user.invite', ids.victor, '2026-09-21T08:00:00Z'),
      event(3, 'USER', ids.carol, 'user.invite', IDS.jane, '2026-09-22T08:00:00Z'),
      event(4, 'USER', ids.daniel, 'user.invite', ids.victor, '2026-09-23T08:00:00Z'),
      // Felix's history: three events about him (USER, MEMBERSHIP, USER_ACCOUNT), one by him.
      event(5, 'USER', ids.felix, 'user.invite', ids.victor, '2026-08-01T08:00:00Z'),
      event(
        6,
        'MEMBERSHIP',
        ids.felixMembership,
        'membership.activate',
        IDS.jane,
        '2026-08-02T08:00:00Z',
        ids.felix,
      ),
      event(
        7,
        'USER_ACCOUNT',
        ids.felix,
        'user.first_login_activation',
        ids.felix,
        '2026-08-03T08:00:00Z',
      ),
    ],
  };
}

/** Layer 17 seed IDs (lane rules §5): users …a*, branches …b*, memberships …c*, roles …d*. */
export const RECORD_SCENARIO_IDS = {
  peter: '17000000-0000-4000-8000-0000000000a1',
  sara: '17000000-0000-4000-8000-0000000000a2',
  achieng: '17000000-0000-4000-8000-0000000000a3',
  baraka: '17000000-0000-4000-8000-0000000000a4',
  chebet: '17000000-0000-4000-8000-0000000000a5',
  daudi: '17000000-0000-4000-8000-0000000000a6',
  esi: '17000000-0000-4000-8000-0000000000a7',
  faraji: '17000000-0000-4000-8000-0000000000a8',
  nyokabi: '17000000-0000-4000-8000-0000000000a9',
  acmeHeadOffice: '17000000-0000-4000-8000-0000000000b1',
  acmeMombasaRoad: '17000000-0000-4000-8000-0000000000b2',
  acmeNakuru: '17000000-0000-4000-8000-0000000000b3',
  acmeKisumu: '17000000-0000-4000-8000-0000000000b4',
  acmeLikoni: '17000000-0000-4000-8000-0000000000b5',
  pwaniHeadOffice: '17000000-0000-4000-8000-0000000000b6',
  acmeAdminRole: '17000000-0000-4000-8000-0000000000d1',
  janeAcmeRoleAssignment: '17000000-0000-4000-8000-0000000000d2',
  achiengTenantRoleAssignment: '17000000-0000-4000-8000-0000000000d3',
  achiengBranchRoleAssignment: '17000000-0000-4000-8000-0000000000d4',
  achiengRevokedRoleAssignment: '17000000-0000-4000-8000-0000000000d5',
  esiTenantRoleAssignment: '17000000-0000-4000-8000-0000000000d6',
} as const;

/**
 * Regulatory bindings (#513) on the platform's institution records. Pwani Fishermen (ACTIVE) is bound
 * to a Kenyan pack in force, so a change to it needs a start date. Kilimo Bora (SUSPENDED) has an
 * initial pack request another platform person made, which a checker approves or rejects. Umoja
 * (DRAFT) and Harambee (PENDING_APPROVAL) each await their own approval, so their pending pack is
 * decided by that approval and not here. Every institution's business date is fixed, so no test
 * depends on the wall clock.
 */
const REGULATORY_BINDING_IDS = {
  pwaniActive: '1d000000-0000-4000-8000-000000000001',
  kilimoPending: '1d000000-0000-4000-8000-000000000002',
  umojaDraftPending: '1d000000-0000-4000-8000-000000000003',
  harambeePendingApproval: '1d000000-0000-4000-8000-000000000004',
} as const;

function regulatoryBindingsScenario(): RunState {
  const state = platformTenantsScenario();
  const ids = TENANT_SCENARIO_IDS;
  return {
    ...state,
    // The other platform person has an account, so the history can name them.
    users: [
      ...state.users,
      {
        id: ids.otherOperator,
        username: 'otieno.wafula',
        email: 'otieno.wafula@platform.example',
        displayName: 'Otieno Wafula',
        status: 'ACTIVE',
        keycloakSubject: 'otieno-wafula',
      },
    ],
    organisations: state.organisations.map((tenant) =>
      tenant.id === ids.pwani ? { ...tenant, regulatoryPackCode: 'KE-SASRA-NWDT' } : tenant,
    ),
    businessDates: [
      ...state.businessDates.filter(
        (row) => row.organisationId !== ids.pwani && row.organisationId !== ids.kilimo,
      ),
      { organisationId: ids.pwani, date: '01-12-2026', status: 'OPEN' },
      { organisationId: ids.kilimo, date: '01-12-2026', status: 'OPEN' },
    ],
    regulatoryBindings: [
      {
        id: REGULATORY_BINDING_IDS.pwaniActive,
        organisationId: ids.pwani,
        packCode: 'KE-SASRA-NWDT',
        status: 'ACTIVE',
        effectiveFrom: '2026-01-01',
        effectiveTo: null,
        requestedBy: ids.otherOperator,
        requestedAt: '2026-01-01T09:00:00.000+03:00',
        decidedBy: ids.otherOperator,
        decidedAt: '2026-01-01T09:00:00.000+03:00',
        decisionReason: null,
      },
      {
        id: REGULATORY_BINDING_IDS.kilimoPending,
        organisationId: ids.kilimo,
        packCode: 'KE-SASRA-DT',
        status: 'PENDING_APPROVAL',
        effectiveFrom: null,
        effectiveTo: null,
        requestedBy: ids.otherOperator,
        requestedAt: '2026-12-20T09:00:00.000+03:00',
        decidedBy: null,
        decidedAt: null,
        decisionReason: null,
      },
      {
        id: REGULATORY_BINDING_IDS.umojaDraftPending,
        organisationId: ids.umoja,
        packCode: 'KE-SASRA-NWDT',
        status: 'PENDING_APPROVAL',
        effectiveFrom: null,
        effectiveTo: null,
        requestedBy: ids.otherOperator,
        requestedAt: '2026-09-05T09:00:00.000+03:00',
        decidedBy: null,
        decidedAt: null,
        decisionReason: null,
      },
      {
        id: REGULATORY_BINDING_IDS.harambeePendingApproval,
        organisationId: ids.harambee,
        packCode: 'TZ-TCDC-TIER3A',
        status: 'PENDING_APPROVAL',
        effectiveFrom: null,
        effectiveTo: null,
        requestedBy: ids.otherOperator,
        requestedAt: '2026-09-04T09:00:00.000+03:00',
        decidedBy: null,
        decidedAt: null,
        decisionReason: null,
      },
    ],
  };
}

/** Real platform codes (PLATFORM_SUPER_ADMIN holds all 80, contract §J), granted only in
 * `platform-records`, so that `platform-operator` and `platform-tenants` don't change. */
const PLATFORM_RECORD_CODES = [
  'branch.create',
  'user.suspend',
  'user.activate',
  'user.deactivate',
  'user.update',
];

/** 100 characters: the backend's display-name and branch-name maxima (contract §D). */
const LONG_ACCOUNT_NAME =
  'Nyokabi Wairimu Kamau-Achieng Muthoni Njeri Chebet Jepkoech Nyambura Akinyi Atieno Wanjiku Mwangi Ay';
const LONG_BRANCH_NAME =
  'Likoni Ferry Crossing and Mombasa Old Town Customer Service Centre for the Teachers and Allied Staff';

/**
 * Layer 17: a copy of `platform-tenants` (an institution in every lifecycle state, and
 * `tenant.approve`) plus Acme's branches and users, Pwani's head office, two more platform
 * members, and Jane as an active ADMIN of Acme only, with `branch.create` there: a platform branch
 * draft succeeds at Acme and is refused at Pwani (BG-18). Esi belongs to Acme and Pwani, so an
 * account change shows in both.
 */
function platformRecordsScenario(): RunState {
  const state = platformTenantsScenario();
  const ids = RECORD_SCENARIO_IDS;
  const person = (
    id: string,
    username: string,
    displayName: string,
    status: string,
    domain: string,
    overrides: Partial<FakeUser> = {},
  ): FakeUser => ({
    id,
    username,
    email: `${username}@${domain}`,
    displayName,
    status,
    keycloakSubject: `e2e-${username}`,
    ...overrides,
  });
  const member = (
    n: number,
    organisationId: string,
    userId: string,
    type: string,
    status = 'ACTIVE',
  ): FakeMembership => ({
    ...membership(`17000000-0000-4000-8000-0000000000c${n.toString(16)}`, organisationId, userId),
    type,
    status,
  });
  const at = (date: string, overrides: Partial<FakeBranch> = {}) => ({
    createdAt: date,
    updatedAt: date,
    ...overrides,
  });
  return {
    ...state,
    users: [
      ...state.users,
      person(ids.peter, 'peter.kamau', 'Peter Kamau', 'ACTIVE', 'finaxis.example', {
        lastLoginAt: '2026-11-20T07:45:00Z',
      }),
      person(ids.sara, 'sara.wanjiku', 'Sara Wanjiku', 'SUSPENDED', 'finaxis.example'),
      person(ids.achieng, 'achieng.odera', 'Achieng Odera', 'ACTIVE', 'acme.example'),
      person(ids.baraka, 'baraka.mwita', 'Baraka Mwita', 'SUSPENDED', 'acme.example'),
      person(ids.chebet, 'chebet.kiprop', 'Chebet Kiprop', 'INVITED', 'acme.example'),
      person(ids.daudi, 'daudi.hamisi', 'Daudi Hamisi', 'DRAFT', 'acme.example'),
      // BG-10, BG-17: the account's phone and last sign-in; the others have neither ("—", "Never").
      person(ids.esi, 'esi.mensah', 'Esi Mensah', 'ACTIVE', 'acme.example', {
        phoneE164: '+254712000140',
        lastLoginAt: '2026-11-25T09:30:00Z',
      }),
      person(ids.faraji, 'faraji.juma', 'Faraji Juma', 'DEACTIVATED', 'acme.example'),
      person(ids.nyokabi, 'nyokabi.wairimu', LONG_ACCOUNT_NAME, 'ACTIVE', 'acme.example', {
        email: 'nyokabi.wairimu.kamau.achieng.muthoni.njeri.chebet@acmeteacherssavings.example',
      }),
    ],
    // Newest first is reverse seed order: Acme lists Nyokabi … Achieng, then Jane; the platform
    // lists Sara, Peter, then Jane.
    memberships: [
      ...state.memberships,
      member(1, IDS.platformOrganisation, ids.peter, 'ADMIN'),
      member(2, IDS.platformOrganisation, ids.sara, 'ADMIN'),
      member(3, IDS.acme, IDS.jane, 'ADMIN'),
      member(4, IDS.acme, ids.achieng, 'STAFF'),
      member(5, IDS.acme, ids.baraka, 'STAFF'),
      member(6, IDS.acme, ids.chebet, 'STAFF'),
      member(7, IDS.acme, ids.daudi, 'STAFF', 'PENDING_APPROVAL'),
      member(8, IDS.acme, ids.esi, 'STAFF'),
      member(9, TENANT_SCENARIO_IDS.pwani, ids.esi, 'STAFF'),
      member(10, IDS.acme, ids.faraji, 'STAFF'),
      member(11, IDS.acme, ids.nyokabi, 'STAFF'),
      // A revoked membership at the institution with a 100-character name (no active count moves):
      // the account record's Institutions table is held to 375 px with it (index item 4).
      member(12, TENANT_SCENARIO_IDS.nairobiMetro, ids.nyokabi, 'STAFF', 'REVOKED'),
    ],
    branches: [
      ...state.branches,
      { ...branch(ids.acmeHeadOffice, IDS.acme, 'HEAD_OFFICE', 'Head Office', 'HEAD_OFFICE') },
      {
        ...branch(ids.acmeMombasaRoad, IDS.acme, 'MOMBASA_RD', 'Mombasa Road Branch', 'OPERATIONS'),
        ...at('2026-07-10T08:00:00Z', { parentBranchId: ids.acmeHeadOffice }),
      },
      {
        ...branch(ids.acmeNakuru, IDS.acme, 'NAKURU', 'Nakuru Branch', 'OPERATIONS'),
        createdAt: '2026-07-20T08:00:00Z',
        updatedAt: '2026-08-01T09:30:00Z',
        status: 'SUSPENDED',
        statusReason: 'Premises under renovation',
      },
      {
        ...branch(ids.acmeKisumu, IDS.acme, 'KISUMU', 'Kisumu Branch', 'OPERATIONS'),
        ...at('2026-08-15T08:00:00Z', { status: 'DRAFT' }),
      },
      {
        ...branch(ids.acmeLikoni, IDS.acme, 'LIKONI', LONG_BRANCH_NAME, 'OPERATIONS'),
        ...at('2026-08-20T08:00:00Z', { parentBranchId: ids.acmeMombasaRoad }),
      },
      {
        ...branch(
          ids.pwaniHeadOffice,
          TENANT_SCENARIO_IDS.pwani,
          'HEAD_OFFICE',
          'Head Office',
          'HEAD_OFFICE',
        ),
        ...at('2026-08-20T08:00:00Z'),
      },
    ],
    roles: [
      ...state.roles.map((candidate) =>
        candidate.id === IDS.platformAdminRole
          ? { ...candidate, permissions: [...candidate.permissions, ...PLATFORM_RECORD_CODES] }
          : candidate,
      ),
      // `audit.view` and `role_assignment.view` let Jane, as an Acme member, read what a platform
      // action wrote in Acme's records (BG-06) with the same bearer.
      role(ids.acmeAdminRole, IDS.acme, 'TENANT_ADMIN', 'Tenant admin', [
        'auth.select_organisation',
        'branch.view',
        'branch.create',
        'audit.view',
        'role_assignment.view',
      ]),
    ],
    roleAssignments: [
      ...state.roleAssignments,
      tenantRoleAssignment(ids.janeAcmeRoleAssignment, IDS.acme, IDS.jane, ids.acmeAdminRole),
      // Achieng holds two ACTIVE assignments (tenant and branch scope) and one already REVOKED, and
      // Esi one ACTIVE: deactivating Achieng revokes exactly her two (contract §G).
      tenantRoleAssignment(
        ids.achiengTenantRoleAssignment,
        IDS.acme,
        ids.achieng,
        ids.acmeAdminRole,
      ),
      {
        ...tenantRoleAssignment(
          ids.achiengBranchRoleAssignment,
          IDS.acme,
          ids.achieng,
          ids.acmeAdminRole,
        ),
        scopeType: 'BRANCH',
        branchId: ids.acmeMombasaRoad,
      },
      {
        ...tenantRoleAssignment(
          ids.achiengRevokedRoleAssignment,
          IDS.acme,
          ids.achieng,
          ids.acmeAdminRole,
        ),
        status: 'REVOKED',
      },
      tenantRoleAssignment(ids.esiTenantRoleAssignment, IDS.acme, ids.esi, ids.acmeAdminRole),
    ],
    // BG-06: Acme's own log (written by platform actions on it) and the PLATFORM organisation's.
    auditEvents: [
      ...state.auditEvents,
      ...(
        [
          ['01', '07', 'branch.update', 'BRANCH', ids.acmeMombasaRoad, 'SUCCESS', 'INFO'],
          ['02', '08', 'settings.update', 'ORGANISATION_SETTING', null, 'SUCCESS', 'HIGH'],
          ['03', '09', 'api.access_denied', 'API_ROUTE', null, 'DENIED', 'HIGH'],
        ] as const
      ).map(([n, minute, action, entityType, entityId, outcome, severity]): FakeAuditEvent => ({
        id: `a6000000-0000-4000-8000-0000000000${n}`,
        organisationId: IDS.acme,
        occurredAt: `2026-11-10T08:${minute}:00Z`,
        actorUserId: IDS.jane,
        actorType: 'USER',
        branchId: entityType === 'BRANCH' ? ids.acmeMombasaRoad : null,
        entityType,
        entityId,
        action,
        outcome,
        severity,
        reason: action === 'settings.update' ? 'Raised retention' : null,
        beforeJson: null,
        afterJson: null,
        metadataJson: '{}',
      })),
      ...(
        [
          ['11', '10', 'user.update', 'USER', 'SUCCESS', 'INFO', 'Edited profile'],
          ['12', '20', 'user_account.suspend', 'USER_ACCOUNT', 'SUCCESS', 'HIGH', 'Left the SACCO'],
        ] as const
      ).map(([n, minute, action, entityType, outcome, severity, reason]): FakeAuditEvent => ({
        id: `a6000000-0000-4000-8000-0000000000${n}`,
        organisationId: IDS.platformOrganisation,
        occurredAt: `2026-11-11T09:${minute}:00Z`,
        actorUserId: IDS.jane,
        subjectUserId: ids.peter,
        actorType: 'USER',
        branchId: null,
        entityType,
        entityId: ids.peter,
        action,
        outcome,
        severity,
        reason,
        beforeJson: null,
        afterJson: null,
        metadataJson: '{"changedFields":"display_name"}',
      })),
    ],
  };
}

/** bg-adopt 15 seed IDs (lane rules §5): institutions …0*, users …a*, memberships …b*, branches
 * …c*; roles …d* and assignments …e* are internal. */
export const CHECKER_SCENARIO_IDS = {
  bidii: '15000000-0000-4000-8000-0000000000f1',
  tumaini: '15000000-0000-4000-8000-0000000000f2',
  imara: '15000000-0000-4000-8000-0000000000f3',
  baraka: '15000000-0000-4000-8000-0000000000a7',
  amani: '15000000-0000-4000-8000-0000000000a8',
  barakaMembership: '15000000-0000-4000-8000-0000000000b7',
  amaniMembership: '15000000-0000-4000-8000-0000000000b9',
  wanjiru: '15000000-0000-4000-8000-0000000000a1',
  otieno: '15000000-0000-4000-8000-0000000000a2',
  halima: '15000000-0000-4000-8000-0000000000a3',
  mosi: '15000000-0000-4000-8000-0000000000a4',
  kariuki: '15000000-0000-4000-8000-0000000000a5',
  njoki: '15000000-0000-4000-8000-0000000000a6',
  otienoMembership: '15000000-0000-4000-8000-0000000000b2',
  halimaMembership: '15000000-0000-4000-8000-0000000000b3',
  bidiiHeadOffice: '15000000-0000-4000-8000-0000000000c1',
  bidiiKisumu: '15000000-0000-4000-8000-0000000000c2',
  bidiiNakuru: '15000000-0000-4000-8000-0000000000c3',
  bidiiEldoret: '15000000-0000-4000-8000-0000000000c4',
  tumainiHeadOffice: '15000000-0000-4000-8000-0000000000c5',
  tumainiThika: '15000000-0000-4000-8000-0000000000c6',
  tumainiMeru: '15000000-0000-4000-8000-0000000000c7',
  imaraHeadOffice: '15000000-0000-4000-8000-0000000000c8',
  imaraLamu: '15000000-0000-4000-8000-0000000000c9',
  imaraVoi: '15000000-0000-4000-8000-0000000000ca',
  imaraMalindi: '15000000-0000-4000-8000-0000000000cb',
  imaraLamuTown: '15000000-0000-4000-8000-0000000000cc',
} as const;

/** The platform checker's codes (ADR 0028), each with its view: granted only here. */
const PLATFORM_CHECKER_CODES = [
  'user.approve',
  'membership.view',
  'branch.create',
  'branch.approve',
];

/**
 * bg-adopt 15 (BG-02, BG-18): a copy of `platform-operator` plus two new institutions Jane isn't a
 * member of. Bidii has only its first administrator, Wanjiru (made by the system), active, and only
 * its head office (the system's) active, so both checker windows are open: Otieno waits for
 * approval with his role and branch (a 200), Halima waits invited by Jane (her Approve is disabled),
 * Amani waits with neither role nor branch (a 409 while the window is open),
 * Kisumu is Wanjiru's draft, Nakuru her pending branch, and Eldoret pending as Jane submitted it
 * (Activate disabled, Withdraw offered). Tumaini already has Mosi and Thika active, made by its first
 * administrator Kariuki, so both windows are closed, with Njoki and Meru still pending. Jane is
 * Imara's first administrator (made by the system, so its windows are open too), holding
 * `audit.view` there: the fake-API spec reads what the checker wrote in Imara's own log (BG-06).
 */
function platformCheckerScenario(): RunState {
  const state = platformOperator();
  const ids = CHECKER_SCENARIO_IDS;
  const seed = (tail: string) => `15000000-0000-4000-8000-0000000000${tail}`;
  const person = (id: string, username: string, displayName: string, status = 'ACTIVE') => ({
    id,
    username,
    email: `${username}@checker.example`,
    displayName,
    status,
    keycloakSubject: `e2e-${username}`,
  });
  const member = (
    id: string,
    organisationId: string,
    userId: string,
    overrides: Partial<FakeMembership> = {},
  ): FakeMembership => ({ ...membership(id, organisationId, userId), ...overrides });
  const office = (id: string, organisationId: string, code: string, name: string) =>
    branch(id, organisationId, code, name, code === 'HEAD_OFFICE' ? 'HEAD_OFFICE' : 'OPERATIONS');
  const by = (draftedBy: string, status: string, submittedBy?: string) => ({
    draftedBy,
    status,
    ...(submittedBy && { submittedBy }),
  });
  const pending = { status: 'PENDING_APPROVAL', type: 'STAFF' };
  return {
    ...state,
    organisations: [
      ...state.organisations,
      organisation(ids.bidii, 'bidii-traders', 'Bidii Traders SACCO'),
      organisation(ids.tumaini, 'tumaini-savings', 'Tumaini Savings SACCO'),
      organisation(ids.imara, 'imara-dairy', 'Imara Dairy SACCO'),
    ],
    users: [
      ...state.users,
      person(ids.wanjiru, 'wanjiru.njeri', 'Wanjiru Njeri'),
      person(ids.otieno, 'otieno.ouma', 'Otieno Ouma', 'INVITED'),
      person(ids.halima, 'halima.said', 'Halima Said', 'INVITED'),
      person(ids.kariuki, 'kariuki.mwangi', 'Kariuki Mwangi'),
      person(ids.mosi, 'mosi.kiprono', 'Mosi Kiprono'),
      person(ids.njoki, 'njoki.wambui', 'Njoki Wambui', 'INVITED'),
      person(ids.baraka, 'baraka.otieno', 'Baraka Otieno', 'INVITED'),
      person(ids.amani, 'amani.chege', 'Amani Chege', 'INVITED'),
    ],
    // Newest first is reverse seed order: Bidii lists Amani, Halima, Otieno, then Wanjiru.
    memberships: [
      ...state.memberships,
      member(seed('b1'), ids.bidii, ids.wanjiru),
      member(ids.otienoMembership, ids.bidii, ids.otieno, { ...pending, invitedBy: ids.wanjiru }),
      member(ids.halimaMembership, ids.bidii, ids.halima, { ...pending, invitedBy: IDS.jane }),
      member(seed('b4'), ids.tumaini, ids.kariuki),
      member(seed('b5'), ids.tumaini, ids.mosi, { type: 'STAFF', invitedBy: ids.kariuki }),
      member(seed('b6'), ids.tumaini, ids.njoki, { ...pending, invitedBy: ids.kariuki }),
      member(seed('b8'), ids.imara, IDS.jane),
      member(ids.barakaMembership, ids.imara, ids.baraka, { ...pending, invitedBy: ids.wanjiru }),
      member(ids.amaniMembership, ids.bidii, ids.amani, { ...pending, invitedBy: ids.wanjiru }),
    ],
    branches: [
      ...state.branches,
      office(ids.bidiiHeadOffice, ids.bidii, 'HEAD_OFFICE', 'Head Office'),
      {
        ...office(ids.bidiiKisumu, ids.bidii, 'KISUMU', 'Kisumu Branch'),
        ...by(ids.wanjiru, 'DRAFT'),
        createdAt: '2026-11-10T08:00:00Z',
      },
      {
        ...office(ids.bidiiNakuru, ids.bidii, 'NAKURU', 'Nakuru Branch'),
        ...by(ids.wanjiru, 'PENDING_APPROVAL', ids.wanjiru),
        createdAt: '2026-11-11T08:00:00Z',
      },
      {
        ...office(ids.bidiiEldoret, ids.bidii, 'ELDORET', 'Eldoret Branch'),
        ...by(ids.wanjiru, 'PENDING_APPROVAL', IDS.jane),
        createdAt: '2026-11-12T08:00:00Z',
      },
      office(ids.tumainiHeadOffice, ids.tumaini, 'HEAD_OFFICE', 'Head Office'),
      {
        ...office(ids.tumainiThika, ids.tumaini, 'THIKA', 'Thika Branch'),
        ...by(ids.kariuki, 'ACTIVE', ids.kariuki),
      },
      {
        ...office(ids.tumainiMeru, ids.tumaini, 'MERU', 'Meru Branch'),
        ...by(ids.kariuki, 'PENDING_APPROVAL', ids.kariuki),
      },
      office(ids.imaraHeadOffice, ids.imara, 'HEAD_OFFICE', 'Head Office'),
      {
        ...office(ids.imaraLamu, ids.imara, 'LAMU', 'Lamu Branch'),
        ...by(ids.wanjiru, 'PENDING_APPROVAL', ids.wanjiru),
      },
      { ...office(ids.imaraVoi, ids.imara, 'VOI', 'Voi Branch'), ...by(ids.wanjiru, 'DRAFT') },
      // A draft under Lamu's code, which `uq_branch_organisation_code` keeps a real tenant from
      // holding: seeded only so the fake-API spec pins submit's code recheck.
      {
        ...office(ids.imaraLamuTown, ids.imara, 'LAMU', 'Lamu Town Branch'),
        ...by(ids.wanjiru, 'DRAFT'),
      },
      {
        ...office(ids.imaraMalindi, ids.imara, 'MALINDI', 'Malindi Branch'),
        ...by(ids.wanjiru, 'PENDING_APPROVAL', ids.wanjiru),
      },
    ],
    // Otieno's approval needs an active role and an active branch (contract §F).
    branchAssignments: [
      ...state.branchAssignments,
      assignment(seed('e1'), ids.bidii, ids.wanjiru, ids.bidiiHeadOffice, 'HOME'),
      assignment(seed('e2'), ids.bidii, ids.otieno, ids.bidiiHeadOffice, 'HOME'),
      assignment(seed('e5'), ids.imara, ids.baraka, ids.imaraHeadOffice, 'HOME'),
    ],
    // The platform role only: no tenant role gains a code it doesn't hold in `platform-operator`.
    roles: [
      ...state.roles.map((candidate) =>
        candidate.id === IDS.platformAdminRole
          ? {
              ...candidate,
              permissions: [
                ...candidate.permissions,
                ...PLATFORM_CHECKER_CODES.filter((code) => !candidate.permissions.includes(code)),
              ],
            }
          : candidate,
      ),
      role(seed('d1'), ids.bidii, 'TENANT_ADMIN', 'Tenant admin', ['branch.view']),
      role(seed('d2'), ids.imara, 'TENANT_ADMIN', 'Tenant admin', [
        'auth.select_organisation',
        'audit.view',
      ]),
    ],
    roleAssignments: [
      ...state.roleAssignments,
      tenantRoleAssignment(seed('e3'), ids.bidii, ids.wanjiru, seed('d1')),
      tenantRoleAssignment(seed('e4'), ids.bidii, ids.otieno, seed('d1')),
      tenantRoleAssignment(seed('e6'), ids.imara, IDS.jane, seed('d2')),
      tenantRoleAssignment(seed('e7'), ids.imara, ids.baraka, seed('d2')),
    ],
  };
}

/** bg-adopt 18 seed IDs (lane rules §5): Kamau …01, his membership …02, his assignments …03–…04. */
export const REINVITED_SCENARIO_IDS = {
  kamau: 'a1800000-0000-4000-8000-000000000001',
  kamauMembership: 'a1800000-0000-4000-8000-000000000002',
} as const;

/**
 * BG-28: `users` plus Kamau Njoroge, a re-invited member whose account was never provisioned. His
 * first membership was revoked while his identity was still being set up, so his account stayed
 * PROVISIONING_IDP with no identity link; Victor invited him again, so the same membership awaits
 * approval with fresh access and no dispatch of this life (his invitation reads AWAITING_APPROVAL).
 * In a list he looks like Daniel, whose approval ran: only his membership's invitation tells them
 * apart.
 */
function usersReinvitedScenario(): RunState {
  const state = usersScenario();
  const ids = REINVITED_SCENARIO_IDS;
  return {
    ...state,
    users: [
      ...state.users,
      {
        id: ids.kamau,
        username: 'kamau.njoroge',
        email: 'kamau.njoroge@greenfield.example',
        displayName: 'Kamau Njoroge',
        status: 'PROVISIONING_IDP',
        keycloakSubject: 'e2e-kamau.njoroge',
        identityLinked: false,
      },
    ],
    memberships: [
      ...state.memberships,
      {
        ...membership(ids.kamauMembership, IDS.greenfield, ids.kamau),
        type: 'STAFF',
        status: 'PENDING_APPROVAL',
        primaryBranchId: IDS.westlands,
        invitedBy: USER_SCENARIO_IDS.victor,
      },
    ],
    branchAssignments: [
      ...state.branchAssignments,
      assignment(
        'a1800000-0000-4000-8000-000000000003',
        IDS.greenfield,
        ids.kamau,
        IDS.westlands,
        'HOME',
      ),
    ],
    roleAssignments: [
      ...state.roleAssignments,
      tenantRoleAssignment(
        'a1800000-0000-4000-8000-000000000004',
        IDS.greenfield,
        ids.kamau,
        USER_SCENARIO_IDS.teller,
      ),
    ],
  };
}

/** Layer 12 seed IDs (lane rules §5): users …a*, memberships …b*, branches …c*; role assignments
 * …d*, branch assignments …e* and audit events …f* are internal. Every tail holds a letter, so an
 * upper-cased id differs from the seed. */
export const APPROVAL_SCENARIO_IDS = {
  rose: '12000000-0000-4000-8000-0000000000a1',
  samuel: '12000000-0000-4000-8000-0000000000a2',
  tabitha: '12000000-0000-4000-8000-0000000000a3',
  zawadi: '12000000-0000-4000-8000-0000000000a4',
  usha: '12000000-0000-4000-8000-0000000000a5',
  roseMembership: '12000000-0000-4000-8000-0000000000b1',
  samuelMembership: '12000000-0000-4000-8000-0000000000b2',
  tabithaMembership: '12000000-0000-4000-8000-0000000000b3',
  zawadiMembership: '12000000-0000-4000-8000-0000000000b4',
  ushaMembership: '12000000-0000-4000-8000-0000000000b5',
  kericho: '12000000-0000-4000-8000-0000000000c1',
  naivasha: '12000000-0000-4000-8000-0000000000c2',
  lamu: '12000000-0000-4000-8000-0000000000c3',
  voi: '12000000-0000-4000-8000-0000000000c4',
} as const;

/** The overflow seeds (rule 13): 100 characters each (contract §D maxima), and one email that is a
 * single unbreakable 79-character token. */
export const APPROVAL_SCENARIO_TEXT = {
  longName:
    'Zawadi Wanjiru Kamau-Achieng Muthoni Njeri Chebet Jepkoech Nyambura Akinyi Atieno Wairimu Mwangi Ayo',
  longEmail: 'zawadi.wanjiru.kamau.achieng.muthoni.njeri.chebet@greenfieldteachersacc.example',
  longBranch:
    'Lamu Old Town Waterfront and Shela Village Customer Service Centres for the Fishers and Allied Staff',
} as const;

/**
 * Layer 12: a copy of `users` (Amina's approval is a 202, Brian's a 200, Jane invited Carol, and
 * Daniel's identity is still provisioning) plus five more pending members, all invited by Victor:
 * Rose holds no role and Samuel no branch (each approval is a 409, BG-07), Tabitha is an auditor
 * (branch-exempt, a 200), Zawadi carries the 100-character name and the unbreakable email (a 202),
 * and Usha's account is suspended (her approval is a 409). Three branches wait for activation
 * (Victor drafted Kericho and Lamu, Jane drafted Naivasha) and Voi is still a draft. Jane gains
 * `branch.approve`.
 */
function approvalsScenario(): RunState {
  const state = usersScenario();
  const ids = APPROVAL_SCENARIO_IDS;
  const victor = USER_SCENARIO_IDS.victor;
  const teller = USER_SCENARIO_IDS.teller;
  const seed = (tail: string) => `12000000-0000-4000-8000-0000000000${tail}`;
  const person = (
    id: string,
    username: string,
    displayName: string,
    status: string,
    overrides: Partial<FakeUser> = {},
  ): FakeUser => ({
    id,
    username,
    email: `${username}@greenfield.example`,
    displayName,
    status,
    keycloakSubject: `e2e-${username}`,
    ...overrides,
  });
  const pending = (
    id: string,
    userId: string,
    type: string,
    primaryBranchId: string | null = null,
  ): FakeMembership => ({
    ...membership(id, IDS.greenfield, userId),
    type,
    status: 'PENDING_APPROVAL',
    primaryBranchId,
    invitedBy: victor,
  });
  const submitted = (
    id: string,
    code: string,
    name: string,
    draftedBy: string,
    createdAt: string,
    status = 'PENDING_APPROVAL',
  ): FakeBranch => ({
    ...branch(id, IDS.greenfield, code, name, 'OPERATIONS'),
    status,
    draftedBy,
    // A submitted branch names its submitter, as on the platform: here, its drafter.
    submittedBy: draftedBy,
    parentBranchId: IDS.headOffice,
    createdAt,
    updatedAt: createdAt,
  });
  const invite = (tail: string, userId: string, occurredAt: string) =>
    userAuditEvent(seed(tail), 'USER', userId, 'user.invite', victor, occurredAt);
  return {
    ...state,
    users: [
      ...state.users,
      person(ids.rose, 'rose.atieno', 'Rose Atieno', 'DRAFT', { identityLinked: false }),
      person(ids.samuel, 'samuel.kiptoo', 'Samuel Kiptoo', 'ACTIVE'),
      person(ids.tabitha, 'tabitha.wekesa', 'Tabitha Wekesa', 'ACTIVE'),
      person(ids.zawadi, 'zawadi.long', APPROVAL_SCENARIO_TEXT.longName, 'DRAFT', {
        identityLinked: false,
        email: APPROVAL_SCENARIO_TEXT.longEmail,
      }),
      person(ids.usha, 'usha.patel', 'Usha Patel', 'SUSPENDED'),
    ],
    // Newest first is reverse seed order: the queue reads Usha, Zawadi, Tabitha, Samuel, Rose, then
    // 10's Daniel, Carol, Brian and Amina.
    memberships: [
      ...state.memberships,
      pending(ids.roseMembership, ids.rose, 'STAFF', IDS.westlands),
      pending(ids.samuelMembership, ids.samuel, 'STAFF'),
      pending(ids.tabithaMembership, ids.tabitha, 'AUDITOR'),
      pending(ids.zawadiMembership, ids.zawadi, 'STAFF', IDS.westlands),
      pending(ids.ushaMembership, ids.usha, 'STAFF', IDS.headOffice),
    ],
    branches: [
      ...state.branches,
      submitted(ids.kericho, 'KERICHO', 'Kericho Branch', victor, '2026-09-10T08:00:00Z'),
      submitted(ids.naivasha, 'NAIVASHA', 'Naivasha Branch', IDS.jane, '2026-09-11T08:00:00Z'),
      submitted(
        ids.lamu,
        'LAMU',
        APPROVAL_SCENARIO_TEXT.longBranch,
        victor,
        '2026-09-12T08:00:00Z',
      ),
      submitted(ids.voi, 'VOI', 'Voi Branch', victor, '2026-09-13T08:00:00Z', 'DRAFT'),
    ],
    branchAssignments: [
      ...state.branchAssignments,
      assignment(seed('e1'), IDS.greenfield, ids.rose, IDS.westlands, 'HOME'),
      assignment(seed('e2'), IDS.greenfield, ids.zawadi, IDS.westlands, 'HOME'),
      assignment(seed('e3'), IDS.greenfield, ids.usha, IDS.headOffice, 'HOME'),
    ],
    roles: state.roles.map((candidate) =>
      candidate.id === IDS.tenantAdminRole
        ? {
            ...candidate,
            // `branch.update` too: the approval page then says an amender can't approve.
            permissions: [...candidate.permissions, 'branch.approve', 'branch.update'],
          }
        : candidate,
    ),
    roleAssignments: [
      ...state.roleAssignments,
      tenantRoleAssignment(seed('d1'), IDS.greenfield, ids.samuel, teller),
      tenantRoleAssignment(seed('d2'), IDS.greenfield, ids.tabitha, teller),
      tenantRoleAssignment(seed('d3'), IDS.greenfield, ids.zawadi, teller),
      tenantRoleAssignment(seed('d4'), IDS.greenfield, ids.usha, teller),
    ],
    auditEvents: [
      ...state.auditEvents,
      invite('f1', ids.rose, '2026-09-24T08:00:00Z'),
      invite('f2', ids.samuel, '2026-09-25T08:00:00Z'),
      invite('f3', ids.tabitha, '2026-09-26T08:00:00Z'),
      invite('f4', ids.zawadi, '2026-09-27T08:00:00Z'),
      invite('f5', ids.usha, '2026-09-28T08:00:00Z'),
      branchDraftEvent(seed('f6'), ids.kericho, victor, '2026-09-10T08:00:00Z'),
      branchDraftEvent(seed('f7'), ids.naivasha, IDS.jane, '2026-09-11T08:00:00Z'),
      branchDraftEvent(seed('f8'), ids.lamu, victor, '2026-09-12T08:00:00Z'),
      branchDraftEvent(seed('f9'), ids.voi, victor, '2026-09-13T08:00:00Z'),
    ],
  };
}

/** Layer 11 seed IDs (lane rules §5): users …a*, branches …b*, organisations …c*, memberships …d*. */
export const INVITE_SCENARIO_IDS = {
  rehema: '11000000-0000-4000-8000-0000000000a1',
  otieno: '11000000-0000-4000-8000-0000000000a2',
  kisumu: '11000000-0000-4000-8000-0000000000b1',
  pwaniTraders: '11000000-0000-4000-8000-0000000000c1',
  rehemaMembership: '11000000-0000-4000-8000-0000000000d1',
  otienoMembership: '11000000-0000-4000-8000-0000000000d2',
} as const;

/** bg-adopt 17 seed IDs (BG-11): `users-invite-dispatch-edges`' two members, …01–…04. */
export const DISPATCH_EDGE_IDS = {
  grace: 'a1700000-0000-4000-8000-000000000001',
  graceMembership: 'a1700000-0000-4000-8000-000000000002',
  kevin: 'a1700000-0000-4000-8000-000000000003',
  kevinMembership: 'a1700000-0000-4000-8000-000000000004',
} as const;

/** The seeds' words the invite e2e types and asserts. */
export const INVITE_SCENARIO_TEXT = {
  rehemaEmail: 'rehema.mwangi@pwani-traders.example',
  rehemaName: 'Rehema Mwangi',
  takenUsername: 'otieno.k',
} as const;

/**
 * Layer 11: a copy of `users` (a member in every onboarding state; ACTIVE roles and the DISABLED
 * Loans officer) plus `user.invite` on Jane's role, a PENDING_APPROVAL branch the wizard must not
 * offer, and two accounts in another institution: Rehema, whose email an invite reuses (her own
 * name stays), and Otieno, whose username is taken for any other email (a 409 the wizard can't
 * check, BG-07).
 */
function usersInviteScenario(): RunState {
  const state = usersScenario();
  const ids = INVITE_SCENARIO_IDS;
  const outsider = (id: string, username: string, displayName: string): FakeUser => ({
    id,
    username,
    email: `${username}@pwani-traders.example`,
    displayName,
    status: 'ACTIVE',
    keycloakSubject: `e2e-${username}`,
  });
  const staffAt = (id: string, userId: string): FakeMembership => ({
    ...membership(id, ids.pwaniTraders, userId),
    type: 'STAFF',
  });
  return {
    ...state,
    organisations: [
      ...state.organisations,
      organisation(ids.pwaniTraders, 'pwani-traders', 'Pwani Traders SACCO'),
    ],
    users: [
      ...state.users,
      outsider(ids.rehema, 'rehema.mwangi', INVITE_SCENARIO_TEXT.rehemaName),
      outsider(ids.otieno, INVITE_SCENARIO_TEXT.takenUsername, 'Otieno Kamau'),
    ],
    memberships: [
      ...state.memberships,
      staffAt(ids.rehemaMembership, ids.rehema),
      staffAt(ids.otienoMembership, ids.otieno),
    ],
    branches: [
      ...state.branches,
      {
        ...branch(ids.kisumu, IDS.greenfield, 'KISUMU', 'Kisumu Branch', 'OPERATIONS'),
        status: 'PENDING_APPROVAL',
      },
    ],
    roles: state.roles.map((candidate) =>
      candidate.id === IDS.tenantAdminRole
        ? { ...candidate, permissions: [...candidate.permissions, 'user.invite'] }
        : candidate,
    ),
  };
}

/** Layer 14 seed IDs (lane rules §5): users …a*, memberships …b*, branches …c*, the branch
 * reviewer role …d1 and its grant …e1, the audit event …f1. Every tail holds a letter, so an
 * upper-cased id differs from the seed. */
export const OVERVIEW_SCENARIO_IDS = {
  halima: '14000000-0000-4000-8000-0000000000a1',
  nyokabi: '14000000-0000-4000-8000-0000000000a2',
  baraka: '14000000-0000-4000-8000-0000000000a3',
  wanjiku: '14000000-0000-4000-8000-0000000000a4',
  peter: '14000000-0000-4000-8000-0000000000a5',
  halimaMembership: '14000000-0000-4000-8000-0000000000b1',
  nyokabiMembership: '14000000-0000-4000-8000-0000000000b2',
  barakaMembership: '14000000-0000-4000-8000-0000000000b3',
  wanjikuMembership: '14000000-0000-4000-8000-0000000000b4',
  peterMembership: '14000000-0000-4000-8000-0000000000b5',
  kakamega: '14000000-0000-4000-8000-0000000000c1',
  nyeri: '14000000-0000-4000-8000-0000000000c2',
  malindi: '14000000-0000-4000-8000-0000000000c3',
  branchReviewerRole: '14000000-0000-4000-8000-0000000000d1',
  branchReviewerGrant: '14000000-0000-4000-8000-0000000000e1',
  welcomeEvent: '14000000-0000-4000-8000-0000000000f1',
} as const;

/** The overflow seeds: a 100-character name (contract §D maximum), an unbreakable 78-character
 * email, and a 100-character branch name. */
export const OVERVIEW_SCENARIO_TEXT = {
  longName:
    'Nyokabi Wairimu Kamau-Achieng Muthoni Njeri Cheru Jepkoech Nyambura Akinyi Atieno Wanjiru Mwangi Ayo',
  longEmail: 'nyokabi.wairimu.kamau.achieng.muthoni.njeri.chebet@greenfieldsaccotell.example',
  longBranch:
    'Malindi, Watamu and Kilifi Creek Coastal Customer Service Centres for the Fishers and Allied Workers',
} as const;

/** `default` with both decision codes on Jane's role, and a system event newer than every seed, so
 * the activity card's first row reads "System". */
function overviewBase(): RunState {
  const state = greenfieldTenant();
  return {
    ...state,
    roles: state.roles.map((candidate) =>
      candidate.id === IDS.tenantAdminRole
        ? {
            ...candidate,
            permissions: [...candidate.permissions, 'user.approve', 'branch.approve'],
          }
        : candidate,
    ),
    auditEvents: [
      ...state.auditEvents,
      {
        id: OVERVIEW_SCENARIO_IDS.welcomeEvent,
        organisationId: IDS.greenfield,
        occurredAt: '2026-09-08T06:00:00Z',
        actorUserId: null,
        actorType: 'SYSTEM',
        branchId: null,
        entityType: 'USER',
        entityId: IDS.jane,
        action: 'user.welcome_email',
        outcome: 'SUCCESS',
        severity: 'INFO',
        reason: null,
        beforeJson: null,
        afterJson: null,
        metadataJson: '{}',
      },
    ],
  };
}

/** Layer 14, `overview-ready`: Peter is the second active member, so every readiness item is met
 * (two active branches and none pending, the date open) and nothing waits. */
function overviewReadyScenario(): RunState {
  const state = overviewBase();
  const ids = OVERVIEW_SCENARIO_IDS;
  return {
    ...state,
    users: [
      ...state.users,
      {
        id: ids.peter,
        username: 'peter.mwangi',
        email: 'peter.mwangi@greenfield.example',
        displayName: 'Peter Mwangi',
        status: 'ACTIVE',
        keycloakSubject: 'e2e-peter.mwangi',
      },
    ],
    memberships: [
      ...state.memberships,
      { ...membership(ids.peterMembership, IDS.greenfield, ids.peter), type: 'STAFF' },
    ],
  };
}

/**
 * Layer 14, `overview-attention`: every readiness item but the institution's needs attention. Four
 * memberships wait (newest first: Wanjiku, Baraka, whose identity is provisioning, Nyokabi, with the
 * long name and email, then Halima), three branches wait for activation (newest first: Malindi,
 * with the long name, Nyeri, then Kakamega past the five-row preview), Jane is the only active
 * member, and the business date is closed.
 */
function overviewAttentionScenario(): RunState {
  const state = overviewBase();
  const ids = OVERVIEW_SCENARIO_IDS;
  const person = (
    id: string,
    username: string,
    displayName: string,
    status: string,
    email = `${username}@greenfield.example`,
  ): FakeUser => ({ id, username, email, displayName, status, keycloakSubject: `e2e-${username}` });
  const pending = (id: string, userId: string): FakeMembership => ({
    ...membership(id, IDS.greenfield, userId),
    type: 'STAFF',
    status: 'PENDING_APPROVAL',
  });
  const submitted = (id: string, code: string, name: string, createdAt: string): FakeBranch => ({
    ...branch(id, IDS.greenfield, code, name, 'OPERATIONS'),
    status: 'PENDING_APPROVAL',
    parentBranchId: IDS.headOffice,
    createdAt,
    updatedAt: createdAt,
  });
  return {
    ...state,
    // The fake lists users newest first as reverse seed order.
    users: [
      ...state.users,
      person(ids.halima, 'halima.odhiambo', 'Halima Odhiambo', 'DRAFT'),
      person(
        ids.nyokabi,
        'nyokabi.long',
        OVERVIEW_SCENARIO_TEXT.longName,
        'DRAFT',
        OVERVIEW_SCENARIO_TEXT.longEmail,
      ),
      person(ids.baraka, 'baraka.otieno', 'Baraka Otieno', 'PROVISIONING_IDP'),
      person(ids.wanjiku, 'wanjiku.kariuki', 'Wanjiku Kariuki', 'DRAFT'),
    ],
    memberships: [
      ...state.memberships,
      pending(ids.halimaMembership, ids.halima),
      pending(ids.nyokabiMembership, ids.nyokabi),
      // Approval ran: his identity is being provisioned (BG-11).
      {
        ...pending(ids.barakaMembership, ids.baraka),
        dispatch: {
          status: 'PENDING',
          attempts: 0,
          lastError: null,
          updatedAt: '2026-09-15T08:00:00Z',
        },
      },
      pending(ids.wanjikuMembership, ids.wanjiku),
    ],
    branches: [
      ...state.branches,
      submitted(ids.kakamega, 'KAKAMEGA', 'Kakamega Branch', '2026-09-14T08:00:00Z'),
      submitted(ids.nyeri, 'NYERI', 'Nyeri Branch', '2026-09-15T08:00:00Z'),
      submitted(ids.malindi, 'MALINDI', OVERVIEW_SCENARIO_TEXT.longBranch, '2026-09-16T08:00:00Z'),
    ],
    businessDates: state.businessDates.map((row) => ({ ...row, status: 'CLOSED' as const })),
  };
}

/**
 * Layer 14, `overview-branch-scoped` (BG-33): the attention data, with Jane's branch codes on a
 * BRANCH grant at Head Office instead of her tenant role. With Head Office selected, `/auth/me`
 * lists `branch.view` and `branch.approve`. The branch list is target-aware (BG-03) and would answer
 * Head Office alone, so the Branches item reads nothing rather than pass that off as the
 * institution's count. A branch-scoped `branch.approve` activates no pending branch (#242), so the
 * approvals card and the bell read no branch requests.
 */
function overviewBranchScopedScenario(): RunState {
  const state = withoutPermission(overviewAttentionScenario(), 'branch.view', 'branch.approve');
  const ids = OVERVIEW_SCENARIO_IDS;
  return {
    ...state,
    roles: [
      ...state.roles,
      {
        ...role(ids.branchReviewerRole, IDS.greenfield, 'BRANCH_REVIEWER', 'Branch reviewer', [
          'branch.view',
          'branch.approve',
        ]),
        systemRole: false,
      },
    ],
    roleAssignments: [
      ...state.roleAssignments,
      {
        ...tenantRoleAssignment(
          ids.branchReviewerGrant,
          IDS.greenfield,
          IDS.jane,
          ids.branchReviewerRole,
        ),
        scopeType: 'BRANCH',
        branchId: IDS.headOffice,
      },
    ],
  };
}

// Accounting slice 1. The fake's own IDs, outside every seed's range. Each set is what one
// accounting role grants; each code's view pair (`auth/permission-views.ts`) is in the same set.
// Every member also holds ACCOUNTING_BASELINE: `/auth/me` needs `iam.profile.read` and selecting
// the organisation needs `auth.select_organisation`.
export const ACCOUNTING_SETS = {
  accountant: [
    'gl_account.view',
    'gl_account.create',
    'gl_account.update',
    'gl_account.submit',
    'journal.view',
    'journal.create_manual',
    'journal.submit',
  ],
  approver: [
    'gl_account.view',
    'gl_account.approve',
    'gl_account.deactivate',
    'accounting_draft.cancel',
    'journal.view',
    'journal.approve',
    'journal.reverse',
    'fiscal_period.view',
  ],
  controller: [
    'fiscal_period.view',
    'fiscal_period.open',
    'fiscal_period.close',
    'fiscal_period.reopen',
    'fiscal_period.lock',
    'accounting_report.view',
  ],
} as const;

export const ACCOUNTING_BASELINE: readonly string[] = [
  'iam.profile.read',
  'auth.select_organisation',
];

type AccountingRoleKey = keyof typeof ACCOUNTING_SETS;

/** The members the `accounting` scenario adds to Greenfield. `allRoles` holds all three role
 * grants; `noAccounting` holds the baseline alone. */
const ACCOUNTING_MEMBER_SPECS = [
  { key: 'accountant', displayName: 'Ama Accountant', roles: ['accountant'] },
  { key: 'approver', displayName: 'Ola Approver', roles: ['approver'] },
  { key: 'controller', displayName: 'Cora Controller', roles: ['controller'] },
  {
    key: 'allRoles',
    displayName: 'Alex All Roles',
    roles: ['accountant', 'approver', 'controller'],
  },
  { key: 'noAccounting', displayName: 'Nia No Accounting', roles: [] },
] as const satisfies readonly {
  key: string;
  displayName: string;
  roles: readonly AccountingRoleKey[];
}[];

type AccountingMemberKey = (typeof ACCOUNTING_MEMBER_SPECS)[number]['key'];

const accountingUuid = (prefix: string, n: number): string =>
  `${prefix}-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const ACCOUNTING_SCENARIO_IDS = {
  baselineRole: accountingUuid('d3000000', 1),
  roles: {
    accountant: accountingUuid('d3000000', 2),
    approver: accountingUuid('d3000000', 3),
    controller: accountingUuid('d3000000', 4),
  } satisfies Record<AccountingRoleKey, string>,
  members: Object.fromEntries(
    ACCOUNTING_MEMBER_SPECS.map((spec, index) => [
      spec.key,
      {
        user: accountingUuid('d1000000', index + 1),
        membership: accountingUuid('d2000000', index + 1),
      },
    ]),
  ) as Record<AccountingMemberKey, { user: string; membership: string }>,
};

function accountingTenant(): RunState {
  const state = greenfieldTenant();
  const baseline: FakeRole = {
    ...role(
      ACCOUNTING_SCENARIO_IDS.baselineRole,
      IDS.greenfield,
      'ACCOUNTING_BASELINE',
      'Accounting baseline',
      [...ACCOUNTING_BASELINE],
    ),
    systemRole: false,
  };
  const roleNames: Record<AccountingRoleKey, string> = {
    accountant: 'Accountant',
    approver: 'Approver',
    controller: 'Financial controller',
  };
  state.roles.push(
    baseline,
    ...(Object.keys(ACCOUNTING_SETS) as AccountingRoleKey[]).map((key) => ({
      ...role(
        ACCOUNTING_SCENARIO_IDS.roles[key],
        IDS.greenfield,
        key.toUpperCase(),
        roleNames[key],
        [...ACCOUNTING_SETS[key]],
      ),
      systemRole: false,
    })),
  );

  let grants = 0;
  const grant = (userId: string, roleId: string): FakeRoleAssignment =>
    tenantRoleAssignment(accountingUuid('d4000000', ++grants), IDS.greenfield, userId, roleId);

  for (const spec of ACCOUNTING_MEMBER_SPECS) {
    const ids = ACCOUNTING_SCENARIO_IDS.members[spec.key];
    const username = `${spec.key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}.e2e`;
    state.users.push({
      id: ids.user,
      username,
      email: `${username}@greenfield.example`,
      displayName: spec.displayName,
      status: 'ACTIVE',
      keycloakSubject: `e2e-${username}`,
    });
    state.memberships.push({
      ...membership(ids.membership, IDS.greenfield, ids.user),
      type: 'STAFF',
    });
    state.roleAssignments.push(grant(ids.user, ACCOUNTING_SCENARIO_IDS.baselineRole));
    for (const roleKey of spec.roles) {
      state.roleAssignments.push(grant(ids.user, ACCOUNTING_SCENARIO_IDS.roles[roleKey]));
    }
  }
  return state;
}

/** The same tenant, acting as one of its members: `/auth/me` and the context are the actor's. */
function accountingActingAs(member: AccountingMemberKey): () => RunState {
  return () => ({
    ...accountingTenant(),
    actorUserId: ACCOUNTING_SCENARIO_IDS.members[member].user,
  });
}

/**
 * Slice 3: the same tenant as `accountingActingAs`, with the maker-checker switch for period close
 * stored as `"true"` and `settings.view` on the baseline role, so `/auth/me` and the switch read
 * both see it. The switch is on only for these two scenarios.
 */
function closeApprovalActingAs(member: AccountingMemberKey): () => RunState {
  return () => {
    const state = accountingActingAs(member)();
    state.tenantSettings = [
      ...state.tenantSettings.filter((row) => row.key !== 'require_maker_checker_for_period_close'),
      {
        organisationId: IDS.greenfield,
        key: 'require_maker_checker_for_period_close',
        value: 'true',
        valueType: 'BOOLEAN',
        sensitive: false,
      },
    ];
    state.roles = state.roles.map((candidate) =>
      candidate.id === ACCOUNTING_SCENARIO_IDS.baselineRole
        ? { ...candidate, permissions: [...candidate.permissions, 'settings.view'] }
        : candidate,
    );
    return state;
  };
}

/** The accounting tenant on 05-01-2027, with only December left to close in FY2026 (year-end close). */
function yearEndActingAs(member: AccountingMemberKey): () => RunState {
  return () => {
    const state = accountingActingAs(member)();
    return {
      ...state,
      atYearEnd: true,
      businessDates: state.businessDates.map((row) => ({ ...row, date: '05-01-2027' })),
    };
  };
}

/**
 * Slice 4: the accounting baseline also holds `auth.select_branch`, so a member can select a branch
 * (`/auth/select-branch` needs it tenant-wide). Only the branch scenarios below add it.
 */
function withBranchSelection(state: RunState): RunState {
  state.roles = state.roles.map((candidate) =>
    candidate.id === ACCOUNTING_SCENARIO_IDS.baselineRole
      ? { ...candidate, permissions: [...candidate.permissions, 'auth.select_branch'] }
      : candidate,
  );
  return state;
}

/**
 * Slice 4: the same tenant as `accountingActingAs`, and an ACTIVE Head Office assignment for the
 * member, so `/select-context` offers Head Office (the branch-scoped approval and create cases).
 */
function accountingAtHeadOffice(member: AccountingMemberKey): () => RunState {
  return () => {
    const state = accountingActingAs(member)();
    const index = ACCOUNTING_MEMBER_SPECS.findIndex((spec) => spec.key === member);
    state.branchAssignments.push(
      assignment(
        accountingUuid('d5000000', index + 1),
        IDS.greenfield,
        ACCOUNTING_SCENARIO_IDS.members[member].user,
        IDS.headOffice,
        'HOME',
      ),
    );
    return withBranchSelection(state);
  };
}

/**
 * Slice 4: the approver with the two reads a journal's approve sentence names: `branch.view` (the
 * branch names in "Select Head Office to approve it.") and `business_date.view` (the prior-period
 * and future-date pre-check, R15). The plain approver holds neither, so its sentence falls back to
 * the short branch id and its Approve is not pre-checked. Only the journal names and dates use it.
 */
function accountingApproverWithReads(): RunState {
  const state = accountingActingAs('approver')();
  state.roles = state.roles.map((candidate) =>
    candidate.id === ACCOUNTING_SCENARIO_IDS.baselineRole
      ? {
          ...candidate,
          permissions: [...candidate.permissions, 'branch.view', 'business_date.view'],
        }
      : candidate,
  );
  return state;
}

/**
 * Slice 5 (R18): the approver with the reads above and `journal.post_prior_period` on the baseline
 * role, so a reversal may be dated before today (the break-glass the platform checks tenant-wide).
 */
function accountingApproverWithPriorPeriod(): RunState {
  const state = accountingApproverWithReads();
  state.roles = state.roles.map((candidate) =>
    candidate.id === ACCOUNTING_SCENARIO_IDS.baselineRole
      ? { ...candidate, permissions: [...candidate.permissions, 'journal.post_prior_period'] }
      : candidate,
  );
  return state;
}

/**
 * Slice 4 (R1), and slice 6 (the report viewer): the no-accounting member, with a Head Office assignment
 * and a Head Office BRANCH grant of a role that holds `code` alone. The manual-journal routes refuse this
 * member; the journal search reads with `journal.view`, the reports with `accounting_report.view`.
 */
function branchScopedViewer(
  code: string,
  roleKey: string,
  roleNumber: number,
  grantNumber: number,
  name: string,
): () => RunState {
  return () => {
    const state = accountingActingAs('noAccounting')();
    const index = ACCOUNTING_MEMBER_SPECS.findIndex((spec) => spec.key === 'noAccounting');
    const userId = ACCOUNTING_SCENARIO_IDS.members.noAccounting.user;
    const roleId = accountingUuid('d3000000', roleNumber);
    state.roles.push({
      ...role(roleId, IDS.greenfield, roleKey, name, [code]),
      systemRole: false,
    });
    state.branchAssignments.push(
      assignment(
        accountingUuid('d5000000', index + 1),
        IDS.greenfield,
        userId,
        IDS.headOffice,
        'HOME',
      ),
    );
    state.roleAssignments.push({
      ...tenantRoleAssignment(
        accountingUuid('d4000000', grantNumber),
        IDS.greenfield,
        userId,
        roleId,
      ),
      scopeType: 'BRANCH',
      branchId: IDS.headOffice,
    });
    return withBranchSelection(state);
  };
}

const branchJournalViewer = branchScopedViewer(
  'journal.view',
  'BRANCH_JOURNAL_VIEWER',
  5,
  100,
  'Branch journal viewer',
);

/** Slice 6: the same shape, holding `accounting_report.view` alone at Head Office. */
const branchReportViewer = branchScopedViewer(
  'accounting_report.view',
  'BRANCH_REPORT_VIEWER',
  6,
  101,
  'Branch report viewer',
);

/** Slice 6: the baseline role gains each of `codes` (the reads a chart record or a report names). */
function withBaselineGrants(state: RunState, codes: readonly string[]): RunState {
  state.roles = state.roles.map((candidate) =>
    candidate.id === ACCOUNTING_SCENARIO_IDS.baselineRole
      ? { ...candidate, permissions: [...candidate.permissions, ...codes] }
      : candidate,
  );
  return state;
}

/** Slice 6: the controller with the reads the chart record and the reports name (`branch.view`,
 * `business_date.view`, `settings.view`). */
function accountingControllerWithReads(): RunState {
  return withBaselineGrants(accountingActingAs('controller')(), [
    'branch.view',
    'business_date.view',
    'settings.view',
  ]);
}

/** Slice 6: all three roles, with the prior-period break-glass for a backdated reversal (stale cursor). */
function accountingAllRolesWithPriorPeriod(): RunState {
  return withBaselineGrants(accountingActingAs('allRoles')(), ['journal.post_prior_period']);
}

/** The run's open batch (`openingBatchSeedId(1)`, which this file can't import). */
const OPENING_SHARES_BATCH = 'ed000000-0000-4000-8000-000000000001';
const OPENING_READS = ['opening_balance.view', 'branch.view', 'business_date.view', 'user.view'];

/**
 * Completion slice 3: a member of a tenant that hasn't traded yet (an empty ledger), with the
 * opening-balance batches `seed` names. The codes go on the baseline role; only the actor acts.
 */
function openingActingAs(
  member: AccountingMemberKey,
  seed: NonNullable<RunState['openingSeed']>,
  codes: readonly string[],
): () => RunState {
  return () => ({
    ...withBaselineGrants(accountingActingAs(member)(), [...OPENING_READS, ...codes]),
    openingSeed: seed,
    journalEntries: [],
    manualJournals: [],
    manualJournalRevisions: [],
  });
}

/**
 * An opening batch with share capital at two branches. The Head Office members are 5,000.00 short of
 * their line while it is a draft (`shares`); once it is submitted (`sharesPending`) all agree.
 */
function openingSharesActingAs(
  member: AccountingMemberKey,
  seed: 'shares' | 'sharesPending',
  codes: readonly string[],
): () => RunState {
  return () => {
    const { shareProducts, shareProductVersions } = sharesScenario();
    const members = membersSeed();
    const line = (
      memberId: string,
      branchId: string,
      amount: string,
      firstPaidOn: string | null,
    ) => ({
      batchId: OPENING_SHARES_BATCH,
      accountId: `5b${memberId.slice(2)}`,
      accountNumber: `${members.find(({ id }) => id === memberId)?.memberNumber ?? ''}-ORDINARY`,
      memberId,
      productId: SHARE_IDS.ordinary,
      branchId,
      amount: `${amount}.000000`,
      firstPaidOn,
    });
    return {
      ...openingActingAs(member, seed, codes)(),
      members,
      shareProducts,
      shareProductVersions,
      sharePack: { max_share_ownership_percent: 30 },
      shareOpeningLines: [
        line(MEMBER_IDS.recorded, IDS.headOffice, '20000', '2019-02-14'),
        line(MEMBER_IDS.daudi, IDS.headOffice, seed === 'shares' ? '5000' : '10000', null),
        line(MEMBER_IDS.westlands, IDS.westlands, '15000', '2020-06-01'),
      ],
    };
  };
}

/**
 * An opening batch with members' deposits and savings at two branches. The Head Office members'
 * deposits are 12,000.00 short of their line; the savings, and the interest owed on them, agree.
 */
function openingDepositsActingAs(codes: readonly string[]): () => RunState {
  return () => {
    const { depositProducts, depositProductVersions, depositPack } = depositsScenario();
    const line = (
      memberId: string,
      productId: string,
      branchId: string,
      amount: string,
      more: Partial<FakeDepositOpeningLine> = {},
    ): FakeDepositOpeningLine => ({
      batchId: OPENING_SHARES_BATCH,
      memberId,
      productId,
      branchId,
      amount: `${amount}.000000`,
      monthlyAmount: null,
      oldAccountNumber: null,
      lastActivityOn: null,
      accruedInterest: null,
      term: null,
      ...more,
    });
    const { deposits, ordinary, fixed } = DEPOSIT_IDS;
    return {
      ...openingActingAs('accountant', 'deposits', ['opening_balance.prepare', ...codes])(),
      members: membersSeed(),
      depositProducts,
      depositProductVersions,
      depositPack,
      depositOpeningLines: [
        line(MEMBER_IDS.recorded, deposits, IDS.headOffice, '40000', {
          monthlyAmount: '2000.000000',
        }),
        line(MEMBER_IDS.westlands, deposits, IDS.westlands, '25000'),
        line(MEMBER_IDS.recorded, ordinary, IDS.headOffice, '12500', {
          oldAccountNumber: 'SAV/0042',
          lastActivityOn: '2026-08-14',
          accruedInterest: '250.000000',
        }),
        line(MEMBER_IDS.daudi, fixed, IDS.headOffice, '100000', {
          oldAccountNumber: 'FD 7',
          accruedInterest: '1000.000000',
          term: {
            ratePercent: '10.5',
            placedOn: '2026-03-01',
            maturesOn: '2027-03-01',
            instruction: 'ROLL_PRINCIPAL',
          },
        }),
        line(MEMBER_IDS.westlands, ordinary, IDS.westlands, '3000', {
          oldAccountNumber: 'SAV/0100',
        }),
      ],
    };
  };
}

/**
 * An opening batch with loans at two branches. The Head Office loans are 25,000.00 short of their
 * line; the interest owed on them agrees.
 */
function openingLoansActingAs(codes: readonly string[]): () => RunState {
  return () => {
    const { loanProducts, loanProductVersions, loanPolicies, mappingSets } = loansScenario();
    const line = (
      memberId: string,
      productId: string,
      branchId: string,
      oldLoanNumber: string,
      more: Partial<FakeLoanOpeningLine>,
    ): FakeLoanOpeningLine => ({
      batchId: OPENING_SHARES_BATCH,
      memberId,
      productId,
      branchId,
      oldLoanNumber,
      paidOutOn: '2026-02-05',
      originalPrincipal: '120000.000000',
      principal: '80000.000000',
      accruedInterest: '0.000000',
      fees: '0.000000',
      penalties: '0.000000',
      principalOverdue: '0.000000',
      interestOverdue: '0.000000',
      overdueSince: null,
      annualRate: '12',
      instalmentsLeft: 8,
      nextDueOn: '2026-09-05',
      timesRestructured: 0,
      pledgedAmount: '0.000000',
      ...more,
    });
    return {
      ...openingActingAs('accountant', 'loans', ['opening_balance.prepare', ...codes])(),
      members: membersSeed(),
      loanProducts,
      loanProductVersions,
      loanPolicies,
      mappingSets,
      loanOpeningLines: [
        line(MEMBER_IDS.recorded, LOAN_IDS.normal, IDS.headOffice, 'LN/0042', {
          accruedInterest: '800.000000',
          pledgedAmount: '20000.000000',
        }),
        line(MEMBER_IDS.daudi, LOAN_IDS.normal, IDS.headOffice, 'LN/0051', {
          originalPrincipal: '100000.000000',
          principal: '75000.000000',
          accruedInterest: '2800.000000',
          fees: '300.000000',
          penalties: '200.000000',
          principalOverdue: '10000.000000',
          interestOverdue: '1800.000000',
          overdueSince: '2026-07-05',
          timesRestructured: 1,
        }),
        line(MEMBER_IDS.westlands, LOAN_IDS.emergency, IDS.westlands, 'EM 7', {
          originalPrincipal: '60000.000000',
          principal: '40000.000000',
          annualRate: '10.5',
        }),
      ],
    };
  };
}

/** A member of the tenant with one surplus appropriation, its journals left as they are. */
function appropriationActingAs(
  member: AccountingMemberKey,
  seed: NonNullable<RunState['appropriationSeed']>,
  codes: readonly string[],
  more: Partial<RunState> = {},
): () => RunState {
  return () => ({
    ...withBaselineGrants(accountingActingAs(member)(), [
      'appropriation.view',
      'business_date.view',
      'user.view',
      ...codes,
    ]),
    appropriationSeed: seed,
    ...more,
  });
}

/** Slice 3: the preparer of a tenant that has traded, so it can no longer open its books. */
function openingAfterTrading(): RunState {
  return withBaselineGrants(accountingActingAs('accountant')(), [
    ...OPENING_READS,
    'opening_balance.prepare',
  ]);
}

type RateSeed = Pick<FakeExchangeRate, 'currencyCode' | 'rateDate' | 'rate' | 'status'> &
  Partial<Pick<FakeExchangeRate, 'rateType' | 'proposedBy' | 'decidedBy' | 'decisionReason'>>;

const RATE_MEMBERS = ACCOUNTING_SCENARIO_IDS.members;

/** The rates scenarios' seeds, oldest proposal first. Index + 1 numbers each id; the names are the
 * ones a spec opens. */
export const EXCHANGE_RATE_IDS = {
  usdSuperseded: accountingUuid('ea000000', 1),
  usdClosing: accountingUuid('ea000000', 2),
  usdApproved: accountingUuid('ea000000', 3),
  gbpRejected: accountingUuid('ea000000', 5),
  usdPending: accountingUuid('ea000000', 7),
  usdCorrection: accountingUuid('ea000000', 8),
  eurPending: accountingUuid('ea000000', 9),
};

function exchangeRateSeeds(): FakeExchangeRate[] {
  const accountant = RATE_MEMBERS.accountant.user;
  const approver = RATE_MEMBERS.approver.user;
  const allRoles = RATE_MEMBERS.allRoles.user;
  const seeds: RateSeed[] = [
    { currencyCode: 'USD', rateDate: '2026-09-03', rate: '128', status: 'SUPERSEDED' },
    {
      currencyCode: 'USD',
      rateType: 'CLOSING',
      rateDate: '2026-08-31',
      rate: '129.1',
      status: 'APPROVED',
    },
    { currencyCode: 'USD', rateDate: '2026-09-04', rate: '129.5', status: 'APPROVED' },
    { currencyCode: 'UGX', rateDate: '2026-09-04', rate: '0.0352', status: 'APPROVED' },
    {
      currencyCode: 'GBP',
      rateDate: '2026-09-03',
      rate: '17.4',
      status: 'REJECTED',
      decisionReason: 'The decimal point is in the wrong place.',
    },
    {
      currencyCode: 'TZS',
      rateDate: '2026-09-04',
      rate: '0.0515',
      status: 'WITHDRAWN',
      decidedBy: accountant,
    },
    { currencyCode: 'USD', rateDate: '2026-09-07', rate: '129.75', status: 'PENDING' },
    // A correction of the approved 4 September rate.
    { currencyCode: 'USD', rateDate: '2026-09-04', rate: '129.65', status: 'PENDING' },
    {
      currencyCode: 'EUR',
      rateDate: '2026-09-07',
      rate: '151.2',
      status: 'PENDING',
      proposedBy: allRoles,
    },
  ];
  // Sixteen older daily rates, so the list has a third page of ten.
  const older = Array.from({ length: 16 }, (_, index): RateSeed => ({
    currencyCode: 'EUR',
    rateDate: `2026-08-${String(index + 3).padStart(2, '0')}`,
    rate: `150.${String(index + 10)}`,
    status: 'APPROVED',
  }));
  const rowOf = (seed: RateSeed, id: string, proposedAt: string): FakeExchangeRate => {
    const [whole = '0', fraction = ''] = seed.rate.split('.');
    const decided = seed.status !== 'PENDING';
    return {
      rateType: 'DAILY',
      proposedBy: accountant,
      decisionReason: null,
      ...seed,
      rate: `${whole}.${fraction.padEnd(10, '0')}`,
      id,
      proposedAt,
      decidedBy: decided ? (seed.decidedBy ?? approver) : null,
      decidedAt: decided ? proposedAt.replace('T06', 'T07') : null,
      rowVersion: decided ? 1 : 0,
    };
  };
  return [
    ...older.map((seed, index) =>
      rowOf(seed, accountingUuid('ea000000', 100 + index), `${seed.rateDate}T06:00:00Z`),
    ),
    ...seeds.map((seed, index) =>
      rowOf(
        seed,
        accountingUuid('ea000000', index + 1),
        `2026-09-07T06:${String(index).padStart(2, '0')}:00Z`,
      ),
    ),
  ];
}

/** Completion slice 4: a member with the exchange-rate codes named, and the reads that name people
 * and the business date. The rates are seeded unless `empty`. */
function exchangeRatesActingAs(
  member: AccountingMemberKey,
  codes: readonly string[],
  options: { empty?: boolean; reads?: boolean } = {},
): () => RunState {
  return () => {
    const state = withBaselineGrants(accountingActingAs(member)(), [
      ...codes,
      ...(options.reads === false ? [] : ['user.view', 'business_date.view']),
    ]);
    state.exchangeRates = options.empty ? [] : exchangeRateSeeds();
    return state;
  };
}

/** The tolerance scenarios' seeds, oldest proposal first; index + 1 numbers each id. */
export const RATE_TOLERANCE_IDS = {
  defaultRetired: accountingUuid('eb000000', 1),
  defaultApproved: accountingUuid('eb000000', 2),
  gbpRejected: accountingUuid('eb000000', 3),
  eurApproved: accountingUuid('eb000000', 4),
  defaultPending: accountingUuid('eb000000', 5),
  usdPending: accountingUuid('eb000000', 6),
};

type ToleranceSeed = Pick<
  FakeExchangeRateTolerance,
  'currencyCode' | 'bandBps' | 'maxRateAgeDays' | 'status'
> &
  Partial<FakeExchangeRateTolerance>;

/** The default in force was approved by the approver, the EUR one by the all-roles member. */
function toleranceSeeds(): FakeExchangeRateTolerance[] {
  const accountant = RATE_MEMBERS.accountant.user;
  const approver = RATE_MEMBERS.approver.user;
  const allRoles = RATE_MEMBERS.allRoles.user;
  const seeds: ToleranceSeed[] = [
    {
      currencyCode: null,
      bandBps: 100,
      maxRateAgeDays: 0,
      status: 'RETIRED',
      decidedBy: allRoles,
      retiredBy: approver,
      retiredAt: '2026-09-07T05:01:30Z',
    },
    { currencyCode: null, bandBps: 50, maxRateAgeDays: 3, status: 'APPROVED' },
    {
      currencyCode: 'GBP',
      bandBps: 1000,
      maxRateAgeDays: 7,
      status: 'REJECTED',
      decisionReason: 'Ten per cent is too wide.',
    },
    {
      currencyCode: 'EUR',
      bandBps: 75,
      maxRateAgeDays: 1,
      status: 'APPROVED',
      decidedBy: allRoles,
    },
    { currencyCode: null, bandBps: 25, maxRateAgeDays: 3, status: 'PENDING' },
    {
      currencyCode: 'USD',
      bandBps: 100,
      maxRateAgeDays: 1,
      status: 'PENDING',
      proposedBy: allRoles,
    },
  ];
  return seeds.map((seed, index) => {
    const decided = seed.status !== 'PENDING';
    return {
      proposedBy: accountant,
      decisionReason: null,
      retiredBy: null,
      retiredAt: null,
      ...seed,
      id: accountingUuid('eb000000', index + 1),
      proposedAt: `2026-09-07T05:0${index}:00Z`,
      decidedBy: decided ? (seed.decidedBy ?? approver) : null,
      decidedAt: decided ? `2026-09-07T05:0${index}:30Z` : null,
      rowVersion: seed.status === 'RETIRED' ? 2 : decided ? 1 : 0,
    };
  });
}

/** A member with the tolerance codes named, over the rates scenarios' reads and rates. */
function tolerancesActingAs(
  member: AccountingMemberKey,
  codes: readonly string[],
  options: { empty?: boolean } = {},
): () => RunState {
  return () => {
    const state = exchangeRatesActingAs(member, ['exchange_rate.view', ...codes])();
    state.exchangeRateTolerances = options.empty ? [] : toleranceSeeds();
    return state;
  };
}

/** The accountant with the rate check on (0.5%, three days) and one approved USD rate, or none. */
function rateCheckedAccountant(usdRate: string | null, codes: readonly string[]): () => RunState {
  return () => {
    const state = withBaselineGrants(accountingActingAs('accountant')(), codes);
    state.exchangeRateTolerances = toleranceSeeds().filter((row) => row.status === 'APPROVED');
    state.exchangeRates = exchangeRateSeeds().flatMap((rate) =>
      usdRate !== null && rate.id === EXCHANGE_RATE_IDS.usdApproved
        ? [{ ...rate, rate: usdRate }]
        : [],
    );
    return state;
  };
}

/** Completion slice 5: August 2026 is open and ended, and holds a USD balance that the seeded closing
 * rate moves. `rates: false` leaves the closing rate out; `account: false` the gain or loss account. */
function fxRevaluationActingAs(
  codes: readonly string[],
  options: { rates?: boolean; account?: boolean } = {},
): () => RunState {
  return () => {
    const state = withBaselineGrants(accountingActingAs('allRoles')(), [
      ...codes,
      'exchange_rate.view',
      'exchange_rate.propose',
      'user.view',
      'branch.view',
      'business_date.view',
    ]);
    state.exchangeRates = exchangeRateSeeds().filter(
      (rate) => options.rates !== false || rate.rateType !== 'CLOSING',
    );
    state.revaluesFx = options.account !== false;
    return state;
  };
}

/** Completion slice 6: account `1000-1.2` is watched for suspense, with one threshold of each
 * decided kind and a clearing one the approver proposed that waits for approval. */
function balanceWatchActingAs(codes: readonly string[]): () => RunState {
  return () => {
    const state = withBaselineGrants(accountingActingAs('allRoles')(), [
      ...codes,
      'settings.view',
      'user.view',
      'branch.view',
      'business_date.view',
    ]);
    state.watchedAccountCode = '1000-1.2';
    const accountant = RATE_MEMBERS.accountant.user;
    const approver = RATE_MEMBERS.approver.user;
    const caller = RATE_MEMBERS.allRoles.user;
    const seeds: Partial<FakeBalanceWatchThreshold>[] = [
      { amount: '2500.000000', status: 'SUPERSEDED', decidedBy: approver },
      { amount: '5000.000000', status: 'APPROVED', decidedBy: approver },
      {
        amount: '1.000000',
        status: 'REJECTED',
        decidedBy: approver,
        decisionReason: 'Too low to be useful.',
      },
      { watchKind: 'CLEARING', amount: '10000.000000', proposedBy: approver },
      { amount: '7500.500000', proposedBy: caller },
    ];
    state.balanceWatchThresholds = seeds.map((seed, index) => ({
      id: balanceWatchThresholdSeedId(index + 1),
      watchKind: 'SUSPENSE',
      amount: '0.000000',
      status: 'PENDING',
      proposedBy: accountant,
      proposedAt: `2026-09-0${index + 1}T07:00:00Z`,
      decidedBy: null,
      decidedAt: seed.decidedBy ? `2026-09-0${index + 1}T09:30:00Z` : null,
      decisionReason: null,
      rowVersion: seed.decidedBy ? 1 : 0,
      ...seed,
    }));
    return state;
  };
}

/** The balance-watch scenarios' thresholds, oldest first, from 1. */
export const balanceWatchThresholdSeedId = (position: number) =>
  `0b5e0000-0000-4000-8000-${String(position).padStart(12, '0')}`;

/**
 * Completion slice 7: a member who also reads and prepares, or approves, account mapping sets. The
 * codes sit on the baseline role, so the pinned `ACCOUNTING_SETS` stay as they are; `gl_account.view`
 * is already in the accountant's and the approver's own sets.
 */
function mappingActingAs(member: AccountingMemberKey, codes: readonly string[]): () => RunState {
  return () => withBaselineGrants(accountingActingAs(member)(), ['account_mapping.view', ...codes]);
}

export const chartAdoptionSeedId = (position: number) =>
  `c7100000-0000-4000-8000-${String(position).padStart(12, '0')}`;

/** Platform drift slice 2a: an institution with an empty chart whose pack offers a template in
 * English and Swahili. A request was rejected; `pending` adds one by the accountant. */
function chartTemplateActingAs(
  member: AccountingMemberKey,
  codes: readonly string[],
  { pending = false, started = false }: { pending?: boolean; started?: boolean } = {},
): () => RunState {
  return () => {
    const seed = (position: number, status: string, day: string): FakeAdoption => ({
      id: chartAdoptionSeedId(position),
      templateId: 'c7000000-0000-4000-8000-000000000001',
      languageCode: position === 1 ? 'sw' : 'en',
      status,
      accountCount: null,
      statusReason: status === 'REJECTED' ? 'Use the English names' : null,
      createdBy: ACCOUNTING_SCENARIO_IDS.members.accountant.user,
      createdAt: `${day}T08:00:00Z`,
      decidedBy: status === 'REJECTED' ? ACCOUNTING_SCENARIO_IDS.members.approver.user : null,
      decidedAt: status === 'REJECTED' ? `${day}T11:30:00Z` : null,
    });
    return {
      ...withBaselineGrants(accountingActingAs(member)(), [
        'gl_account.view',
        'user.view',
        'regulatory_policy.view',
        ...codes,
      ]),
      ...(started ? {} : { glAccounts: [] }),
      chartTemplates: {
        languages: ['en', 'sw'],
        adoptions: [
          seed(1, 'REJECTED', '2026-12-01'),
          ...(pending ? [seed(2, 'PENDING_APPROVAL', '2026-12-02')] : []),
        ],
      },
    };
  };
}

/** The holder of a till whose role is for Head Office alone, so it counts only while that branch is
 * selected. */
function tellerOfHeadOffice(): RunState {
  const state = withBranchSelection(withoutPermission(myTillScenario(), ...MY_TILL_CODES));
  const roleId = '0c1b0000-0000-4000-8000-000000000011';
  const codes = ['till.view', 'till_session.operate', 'cash_transfer.request'];
  state.roles.push({
    ...role(roleId, IDS.greenfield, 'HQ_TELLER', 'Head Office teller', codes),
    systemRole: false,
  });
  state.roleAssignments.push({
    ...tenantRoleAssignment(
      '0c1b0000-0000-4000-8000-000000000012',
      IDS.greenfield,
      state.actorUserId,
      roleId,
    ),
    scopeType: 'BRANCH',
    branchId: IDS.headOffice,
  });
  return state;
}

/** A member who holds `code` at Westlands alone: the platform refuses a read it checks tenant-wide,
 * whichever branch is selected. */
function branchReaderOf(code: string): () => RunState {
  return () => {
    const state = withBaselineGrants(accountingActingAs('noAccounting')(), ['auth.select_branch']);
    const roleId = '0c1b0000-0000-4000-8000-000000000001';
    return {
      ...state,
      branchAssignments: [
        ...state.branchAssignments,
        assignment(
          '0c1b0000-0000-4000-8000-000000000003',
          IDS.greenfield,
          state.actorUserId,
          IDS.westlands,
          'HOME',
        ),
      ],
      roles: [
        ...state.roles,
        {
          ...role(roleId, IDS.greenfield, 'WESTLANDS_READER', 'Westlands reader', [code]),
          systemRole: false,
        },
      ],
      roleAssignments: [
        ...state.roleAssignments,
        {
          ...tenantRoleAssignment(
            '0c1b0000-0000-4000-8000-000000000002',
            IDS.greenfield,
            state.actorUserId,
            roleId,
          ),
          scopeType: 'BRANCH',
          branchId: IDS.westlands,
        },
      ],
    };
  };
}

/** Completion slice 7: a member who also reads, prepares or approves posting rules, with the reads
 * their pages use for the business date, the organisation's currency and the mapping sets. */
function ruleActingAs(member: AccountingMemberKey, codes: readonly string[]): () => RunState {
  return () =>
    withBaselineGrants(accountingActingAs(member)(), [
      'posting_rule.view',
      'account_mapping.view',
      'business_date.view',
      'settings.view',
      ...codes,
    ]);
}
const RULE_MAKER_CODES = ['posting_rule.create', 'posting_rule.update', 'posting_rule.submit'];

export const reportingLineSeedId = (position: number) =>
  `0c1a0000-0000-4000-8000-${String(position).padStart(12, '0')}`;

/** Completion slice 8: a pack that requires a cash flow line and has a return form as well. Account
 * `1000-1.2` (position 4) holds a cash flow line and a return line that is no longer in force. */
function classificationActingAs(
  member: AccountingMemberKey,
  requiredSchemes = ['CASH_FLOW'],
): () => RunState {
  return () => {
    const line = (
      position: number,
      scheme: string,
      lineCode: string,
      label: string,
      more: Partial<FakeReportingLine> = {},
    ): FakeReportingLine => ({
      id: reportingLineSeedId(position),
      scheme,
      statementCode: scheme,
      section: null,
      lineCode,
      label,
      inForce: true,
      ...more,
    });
    const form = { statementCode: 'MSP2_05' };
    return {
      ...accountingActingAs(member)(),
      classification: {
        requiredSchemes,
        lines: [
          line(1, 'CASH_FLOW', 'CF_CASH', 'Cash and bank balances', { section: 'CASH' }),
          line(2, 'CASH_FLOW', 'CF_LOANS', 'Change in member loans', { section: 'OPERATING' }),
          line(3, 'CASH_FLOW', 'CF_ASSETS', 'Purchase of equipment', { section: 'INVESTING' }),
          line(4, 'EQUITY_COMPONENT', 'EQ_SHARES', 'Member share capital'),
          line(5, 'RETURN_LINE', 'A_10', 'Cash in hand', form),
          line(6, 'RETURN_LINE', 'A_20', 'Balances with banks', form),
          line(7, 'RETURN_LINE', 'A_05', 'Cash (old form)', { ...form, inForce: false }),
        ],
        held: {
          'e4000000-0000-4000-8000-000000000004': [reportingLineSeedId(1), reportingLineSeedId(7)],
        },
      },
    };
  };
}

/** Drift slice 3b: every balance sheet account has a line, the pack has two languages and the books
 * opened the day before 2026, so both classified statements can be read. */
function classifiedStatements({ classified }: { classified: boolean }): RunState {
  const line = (
    position: number,
    lineCode: string,
    label: string,
    section: string | null,
  ): FakeReportingLine => {
    const scheme = section === null ? 'EQUITY_COMPONENT' : 'CASH_FLOW';
    return {
      id: reportingLineSeedId(position),
      scheme,
      statementCode: scheme,
      section,
      lineCode,
      label,
      inForce: true,
    };
  };
  const held: Record<string, string[]> = {};
  // The seeded chart in code order: ten accounts a root (assets, liabilities, equity, income,
  // expenses, other assets). Account 4 is `1000-1.2`, the cash account.
  const classify = (first: number, last: number, ...lines: number[]) => {
    for (let position = first; position <= last; position += 1) {
      held[`e4000000-0000-4000-8000-${String(position).padStart(12, '0')}`] =
        lines.map(reportingLineSeedId);
    }
  };
  classify(1, 10, 2);
  classify(4, 4, 1);
  classify(11, 20, 3);
  classify(21, 25, 5, 6);
  classify(26, 30, 5, 7);
  classify(51, 60, 4);
  return {
    ...withBaselineGrants(accountingControllerWithReads(), [
      'gl_account.view',
      'regulatory_policy.view',
    ]),
    chartTemplates: { languages: ['en', 'sw'], adoptions: [] },
    classification: {
      requiredSchemes: ['CASH_FLOW', 'EQUITY_COMPONENT'],
      lines: [
        line(1, 'CF_CASH', 'Cash and bank balances', 'CASH'),
        line(2, 'CF_LOANS', 'Change in member loans', 'OPERATING'),
        line(3, 'CF_SAVINGS', 'Change in member savings', 'OPERATING'),
        line(4, 'CF_ASSETS', 'Purchase of equipment', 'INVESTING'),
        line(5, 'CF_SHARES', 'Member shares issued', 'FINANCING'),
        line(6, 'EQ_SHARES', 'Member share capital', null),
        line(7, 'EQ_RESERVES', 'Reserves', null),
      ],
      held: classified ? held : {},
    },
    openingBatches: [
      {
        id: accountingUuid('0c1d0000', 1),
        openingDate: '2025-12-31',
        description: 'Balances from the old system',
        status: 'POSTED',
        statusReason: null,
        createdBy: ACCOUNTING_SCENARIO_IDS.members.accountant.user,
        submittedBy: ACCOUNTING_SCENARIO_IDS.members.accountant.user,
        submittedAt: '2026-01-01T07:00:00Z',
        decidedBy: ACCOUNTING_SCENARIO_IDS.members.approver.user,
        decidedAt: '2026-01-01T08:00:00Z',
        postingRequestId: accountingUuid('0c1d0000', 2),
        reversedBy: null,
        reversedAt: null,
        reversalPostingRequestId: null,
        rowVersion: 2,
        lines: [],
      },
    ],
  };
}

// `satisfies` (not a `: Record<...>` annotation) keeps the literal key set so `ScenarioName` below
// is the real union, not `string` — the annotation would still check each builder the same way.
/**
 * Someone with every module, and the platform as well: the tenant administrator of `members`, who
 * also approves accounting and belongs to the platform organisation.
 */
function homeScenario(): RunState {
  const tenant = membersScenario();
  const platform = platformOperator();
  const approver = accountingUuid('d9500000', 1);
  return {
    ...tenant,
    organisations: [...tenant.organisations, ...platform.organisations],
    memberships: [...tenant.memberships, ...platform.memberships],
    branches: [...tenant.branches, ...platform.branches],
    branchAssignments: [...tenant.branchAssignments, ...platform.branchAssignments],
    roles: [
      ...tenant.roles,
      role(approver, IDS.greenfield, 'ACCOUNTING_APPROVER', 'Accounting approver', [
        ...ACCOUNTING_SETS.approver,
        ...ACCOUNTING_SETS.controller,
      ]),
      ...platform.roles,
    ],
    roleAssignments: [
      ...tenant.roleAssignments,
      tenantRoleAssignment(accountingUuid('d9500000', 2), IDS.greenfield, IDS.jane, approver),
      ...platform.roleAssignments,
    ],
  };
}

/** A day that a till, two journals and the next period hold open. */
function notReadyScenario(): RunState {
  const state = withAdminPermission(greenfieldTenant(), 'business_date.override', 'till.view');
  return {
    ...state,
    businessDates: state.businessDates.map((row) => ({
      ...row,
      readiness: {
        pendingJournals: 2,
        draftJournals: 1,
        reconciliationBreaks: 0,
        toleranceMatches: 0,
        nextPeriodBlocked: true,
        payments: { tills_closed: 1, receipts_cleared: 1, floats_within_limits: 1 },
      },
    })),
  };
}

// #582: the requests to end a day anyway and the reasons given (V124), in the 60 block.
export const DAY_END_IDS = {
  today: '60000000-0000-4000-8000-000000000001',
  rejected: '60000000-0000-4000-8000-000000000002',
  used: '60000000-0000-4000-8000-000000000003',
  carried: '60000000-0000-4000-8000-000000000011',
} as const;

function endOfDayScenario(over: Partial<FakeDayOverride> = {}): RunState {
  const request: FakeDayOverride = {
    ...{ id: DAY_END_IDS.today, organisationId: IDS.greenfield, date: '07-09-2026' },
    failedChecks: [
      ...['manual_journals_pending_approval', 'next_business_date_period_open'],
      ...['tills_closed', 'receipts_cleared'],
    ],
    ...{ status: 'PENDING', reason: 'The teller at Kisumu went home ill with the keys.' },
    ...{ proposedBy: IDS.checker, proposedAt: '2026-09-07T15:40:00Z' },
    ...{ decidedBy: null, decisionReason: null, usedAt: null },
    ...over,
    decidedAt: over.decidedBy === undefined ? null : '2026-09-07T15:55:00Z',
  };
  return {
    ...notReadyScenario(),
    dayOverrides: [
      request,
      {
        ...request,
        ...{ id: DAY_END_IDS.rejected, date: '03-09-2026', status: 'REJECTED' },
        ...{ failedChecks: ['payout_batches_decided'], reason: 'The file can wait.' },
        ...{ proposedBy: IDS.jane, proposedAt: '2026-09-03T15:10:00Z' },
        ...{ decidedBy: IDS.checker, decidedAt: '2026-09-03T15:30:00Z' },
        decisionReason: 'Decide the file first. It takes a minute.',
      },
      {
        ...request,
        ...{ id: DAY_END_IDS.used, date: '02-09-2026', status: 'USED' },
        ...{ failedChecks: ['tills_closed'], reason: 'No power at the branch.' },
        ...{ proposedBy: IDS.jane, proposedAt: '2026-09-02T15:10:00Z' },
        ...{ decidedBy: IDS.checker, decidedAt: '2026-09-02T15:30:00Z' },
        usedAt: '2026-09-02T15:45:00Z',
      },
    ],
  };
}

/** A day held open by a statement that is missing, a difference and unidentified money. */
function heldByPaymentsScenario(): RunState {
  const { suspenseItems, receipts } = unidentifiedScenario();
  const state = withAdminPermission(
    differencesScenario(),
    ...['day_end.carry_forward', 'receipt.view', 'suspense.resolve'],
  );
  return {
    ...state,
    suspenseItems,
    receipts,
    carried: [
      {
        ...{ id: DAY_END_IDS.carried, organisationId: IDS.greenfield, date: '04-09-2026' },
        ...{ subject: 'settlement_account_id', subjectId: SETTLEMENT_IDS.bank },
        ...{ reason: 'The bank sends it on Monday.', createdBy: IDS.checker },
        createdAt: '2026-09-04T15:20:00Z',
      },
    ],
  };
}

/** One of each kind that waits in payments, taken from the scenarios of their own pages. */
function paymentApprovalsScenario(): RunState {
  const state = withAdminPermission(
    paymentFilesScenario(),
    ...['teller_transaction.approve', 'till_session.supervise', 'cash_transfer.approve'],
    ...['receipt.approve_reversal', 'suspense.approve', 'checkoff.view', 'checkoff.approve'],
    ...['settlement_account.approve', 'employer.view'],
  );
  const others = [
    ...[tellerLimitScenario(), undoScenario(), unidentifiedScenario(), movementsScenario()],
    ...[employerFilesScenario(IDS.checker), tillsScenario()],
  ];
  /** The rows of every scenario, the first with an id standing. */
  const all = <T extends { id: string }>(rows: (state: RunState) => readonly T[] | undefined) => [
    ...new Map(
      [state, ...others]
        .flatMap((each) => rows(each) ?? [])
        .reverse()
        .map((row) => [row.id, row]),
    ).values(),
  ];
  // Recent, so that the list says how long each has waited in minutes and hours.
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const asked = <T extends { status: string }>(rows: readonly T[], minutes: number) =>
    rows.map((row) => (row.status === 'PENDING' ? { ...row, requestedAt: ago(minutes) } : row));
  const difference = tillsScenario().tillSessions?.find(
    ({ varianceStatus }) => varianceStatus === 'PENDING',
  );
  if (!difference) throw new Error('A till was counted short or over.');
  return {
    ...state,
    receipts: all((each) => each.receipts),
    tillSessions: all((each) => each.tillSessions).map((session) =>
      session.id === difference.id ? { ...difference, closedAt: ago(20) } : session,
    ),
    tellerApprovals: asked(
      all((each) => each.tellerApprovals),
      4,
    ),
    cashTransfers: asked(
      all((each) => each.cashTransfers),
      25,
    ),
    treasuryTransfers: asked(
      all((each) => each.treasuryTransfers),
      40,
    ),
    undoRequests: asked(
      all((each) => each.undoRequests),
      60,
    ),
    suspenseItems: all((each) => each.suspenseItems).map((item) => ({
      ...item,
      claims: asked(item.claims, 125),
    })),
    payouts: asked(state.payouts ?? [], 150),
    paymentFiles: state.paymentFiles?.map((file) =>
      file.status === 'PENDING' ? { ...file, proposedAt: ago(190) } : file,
    ),
    checkoffCycles: all((each) => each.checkoffCycles),
    checkoffLines: others.flatMap((each) => each.checkoffLines ?? []),
    remittances: all((each) => each.remittances).map((row) =>
      row.status === 'PENDING' ? { ...row, submittedAt: ago(200) } : row,
    ),
    remittanceLines: all((each) => each.remittanceLines),
    payoutAccounts: state.payoutAccounts?.map((row) =>
      row.status === 'PENDING' ? { ...row, proposedAt: ago(25 * 60) } : row,
    ),
    settlementAccounts: state.settlementAccounts?.map((row) =>
      row.status === 'PENDING' ? { ...row, proposedAt: ago(49 * 60) } : row,
    ),
  };
}

const storedSetting = (key: string, value: string) => ({
  ...{ organisationId: IDS.greenfield, key, value },
  ...{ valueType: value === 'true' ? 'BOOLEAN' : 'STRING', sensitive: false },
});

/** Every payment comes through a receipt: a teller's till, the applicants and the share accounts. */
function receiptsOnlyScenario(): RunState {
  const [money, queue, shares, settings] = [
    moneyInScenario(),
    membersQueueScenario(),
    sharePaymentsScenario(),
    mappingSettingsScenario('PAYMENTS', 'Tills and receipts'),
  ];
  const codes = [money, queue, shares, settings].flatMap(
    ({ roles }) => roles.find(({ id }) => id === IDS.tenantAdminRole)?.permissions ?? [],
  );
  return {
    ...money,
    roles: money.roles.map((role) =>
      role.id === IDS.tenantAdminRole ? { ...role, permissions: [...new Set(codes)] } : role,
    ),
    members: queue.members,
    bylaws: queue.bylaws,
    mappingSets: settings.mappingSets,
    memberKyc: queue.memberKyc,
    shareProducts: shares.shareProducts,
    shareProductVersions: shares.shareProductVersions,
    shareAccounts: shares.shareAccounts,
    shareMovements: shares.shareMovements,
    tenantSettings: [
      ...money.tenantSettings,
      storedSetting('payments_mapping_set_id', FEE_SET_ID),
      storedSetting('payments_through_receipts', 'true'),
    ],
  };
}

const FEE_SET_ID = '4b000000-0000-4000-8000-000000000001';
/** The Settings page of somebody who reads the mapping sets, one of which is approved. */
const mappingSettingsScenario = (code: string, name: string): RunState => ({
  ...withAdminPermission(membersScenario(), 'account_mapping.view'),
  mappingSets: [
    {
      ...{ id: FEE_SET_ID, code, name, description: null },
      ...{ status: 'APPROVED', statusReason: null },
      createdBy: IDS.checker,
      submittedBy: IDS.checker,
      submittedAt: '2026-07-01T08:00:00Z',
      decidedBy: IDS.jane,
      decidedAt: '2026-07-01T09:00:00Z',
      ...{ retiredBy: null, retiredAt: null, rowVersion: 2, mappings: {} },
    },
  ],
});

const BUILDERS = {
  default: greenfieldTenant,
  'empty-organisations': () => ({ ...greenfieldTenant(), memberships: [] }),
  'selection-forbidden': () => ({ ...greenfieldTenant(), forbidOrganisationSelection: true }),
  // The actor's roles lack auth.select_organisation: discovery hides the organisation (after
  // paging) and selecting it is forbidden (contract §E.1).
  'selection-unpermitted': () => {
    const state = greenfieldTenant();
    return {
      ...state,
      roles: state.roles.map((role) => ({
        ...role,
        permissions: role.permissions.filter((code) => code !== 'auth.select_organisation'),
      })),
    };
  },
  'platform-operator': platformOperator,
  'long-names': longNames,
  'multi-org': multiOrg,
  'duplicate-assignments': duplicateAssignments,
  'no-branches': noBranches,
  // Keeps westlands' branch assignment ACTIVE while the branch itself is SUSPENDED, so a route
  // can prove it excludes a SUSPENDED branch without a branch-lifecycle route to reach that state
  // at runtime.
  'suspended-branch': () => {
    const state = greenfieldTenant();
    return {
      ...state,
      branches: state.branches.map((candidate) =>
        candidate.id === IDS.westlands ? { ...candidate, status: 'SUSPENDED' } : candidate,
      ),
    };
  },
  // BG-16: refusals, a HIGH verb on a named branch, and a row about a person (subject_user_id).
  'audit-filters': () => {
    const state = greenfieldTenant();
    const row = (
      suffix: string,
      minute: string,
      fields: Partial<FakeAuditEvent> & Pick<FakeAuditEvent, 'action' | 'entityType'>,
    ): FakeAuditEvent => ({
      id: `e1600000-0000-4000-8000-0000000000${suffix}`,
      organisationId: IDS.greenfield,
      occurredAt: `2026-09-08T09:${minute}:00Z`,
      actorUserId: IDS.jane,
      actorType: 'USER',
      branchId: null,
      entityId: null,
      outcome: 'SUCCESS',
      severity: 'INFO',
      reason: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: '{}',
      ...fields,
    });
    return {
      ...state,
      auditEvents: [
        ...state.auditEvents,
        row('01', '10', {
          action: 'api.access_denied',
          entityType: 'API_ROUTE',
          outcome: 'DENIED',
          severity: 'HIGH',
          reason: 'Missing permission',
        }),
        row('02', '20', {
          action: 'branch.suspend',
          entityType: 'BRANCH',
          entityId: IDS.westlands,
          branchId: IDS.westlands,
          severity: 'HIGH',
          reason: 'Audit finding',
        }),
        row('03', '30', {
          action: 'membership.suspend',
          entityType: 'MEMBERSHIP',
          entityId: IDS.greenfieldMembership,
          subjectUserId: IDS.jane,
          severity: 'HIGH',
          reason: 'Cash shortage',
        }),
      ],
    };
  },
  'audit-no-export': () => withoutPermission(greenfieldTenant(), 'audit.export'),
  // The platform's 10,000-row cap, lowered so a seeded log can pass it.
  'audit-export-small-cap': () => ({ ...greenfieldTenant(), auditExportCap: 3 }),
  'no-audit-permission': () => withoutPermission(greenfieldTenant(), 'audit.view'),
  // BG-03: `branch.view` held nowhere, so the target-aware branch list answers 403.
  'no-branch-view': () => withoutPermission(greenfieldTenant(), 'branch.view'),
  'business-date-read-only': () =>
    withoutPermission(
      greenfieldTenant(),
      'business_date.advance',
      'business_date.reopen',
      'cob.start',
      'cob.complete',
    ),
  // Two journals awaiting approval and one draft: close of business is allowed but not ready.
  'business-date-not-ready': () => notReadyScenario(),
  'end-of-day-asked': () => endOfDayScenario(),
  'end-of-day-own': () => endOfDayScenario({ proposedBy: IDS.jane }),
  'end-of-day-self-approval': () => {
    const state = endOfDayScenario({ proposedBy: IDS.jane });
    const key = 'require_maker_checker_for_end_of_day_overrides';
    const off = {
      ...{ organisationId: IDS.greenfield, key, value: 'false' },
      ...{ valueType: 'BOOLEAN', sensitive: false },
    };
    return { ...state, tenantSettings: [...state.tenantSettings, off] };
  },
  'end-of-day-agreed': () =>
    endOfDayScenario({ status: 'APPROVED', proposedBy: IDS.jane, decidedBy: IDS.checker }),
  'end-of-day-agreed-by-me': () => endOfDayScenario({ status: 'APPROVED', decidedBy: IDS.jane }),
  'end-of-day-payments': () => heldByPaymentsScenario(),
  'end-of-day-payments-view-only': () =>
    withoutPermission(heldByPaymentsScenario(), 'day_end.carry_forward'),
  'business-date-busy': () => ({ ...greenfieldTenant(), lockTimeoutsRemaining: 1 }),
  'business-date-no-history': () => ({ ...greenfieldTenant(), businessDateHistory: [] }),
  // Layer 15 (profile).
  'profile-roles': profileRoles,
  // The real PLATFORM_SUPER_ADMIN holds audit.view (contract §J), yet the tenant audit API rejects
  // the platform context — proves Activity is gated on the workspace, not only the permission.
  'platform-audit-viewer': () => {
    const state = platformOperator();
    return {
      ...state,
      roles: state.roles.map((candidate) => ({
        ...candidate,
        permissions: [...candidate.permissions, 'audit.view'],
      })),
    };
  },
  branches: branchesScenario,
  // The branch check off (ADR 0032), so who drafted or edited a branch may activate it.
  'branches-self-approval': () => {
    const state = branchesScenario();
    return {
      ...state,
      tenantSettings: [
        ...state.tenantSettings,
        {
          organisationId: IDS.greenfield,
          key: 'require_maker_checker_for_branch_creation',
          value: 'false',
          valueType: 'BOOLEAN',
          sensitive: false,
        },
      ],
    };
  },
  'switch-requests': switchRequestsScenario,
  'switch-requests-reader': () =>
    withoutPermission(switchRequestsScenario(), 'maker_checker_switch.disable'),
  'settings-read-only': () =>
    withoutPermission(greenfieldTenant(), 'settings.update', 'maker_checker_switch.disable'),
  'no-settings-permission': () =>
    withoutPermission(greenfieldTenant(), 'settings.view', 'settings.update'),
  // Layer 09 (roles). `roles-limited` is the same data without the update, activate,
  // assignment-view and audit permissions, for the gated-control cases.
  roles: rolesScenario,
  'roles-limited': () =>
    withoutPermission(
      rolesScenario(),
      'role.update',
      'role.activate',
      'role_assignment.view',
      'audit.view',
    ),
  // BG-03: `roles`, with Jane's role_assignment.view only at Westlands: the assignment search lists
  // Westlands' BRANCH-scope rows alone, whichever branch is selected.
  'roles-branch-scoped-view': () => {
    const state = withoutPermission(rolesScenario(), 'role_assignment.view');
    state.roles.push({
      ...role(
        BRANCH_SCOPED_IDS.viewerRole,
        IDS.greenfield,
        'WESTLANDS_VIEWER',
        'Westlands viewer',
        ['role_assignment.view'],
      ),
      systemRole: false,
    });
    state.roleAssignments.push({
      ...tenantRoleAssignment(
        BRANCH_SCOPED_IDS.viewerGrant,
        IDS.greenfield,
        IDS.jane,
        BRANCH_SCOPED_IDS.viewerRole,
      ),
      scopeType: 'BRANCH',
      branchId: IDS.westlands,
    });
    return state;
  },
  // #342: Jane as an IAM_ADMIN-shaped member, the role codes without user.assign_self, who also
  // holds the DISABLED Loans officer: she can't add to her own access.
  'roles-self': () => {
    const state = withoutPermission(rolesScenario(), 'user.assign_self');
    state.roleAssignments.push(
      tenantRoleAssignment(
        ROLE_SCENARIO_IDS.janeLoansOfficer,
        IDS.greenfield,
        IDS.jane,
        ROLE_SCENARIO_IDS.loansOfficer,
      ),
    );
    return state;
  },
  // Layer 16 (platform tenants). `platform-tenants-no-amend` lacks tenant.update_draft, so the
  // detail withholds a draft's first administrator (BG-14).
  'platform-tenants': platformTenantsScenario,
  'regulatory-bindings': regulatoryBindingsScenario,
  'platform-tenants-no-amend': () =>
    withoutPermission(platformTenantsScenario(), 'tenant.update_draft'),
  // bg-adopt 22: no `tenant_setting.manage_platform`, so the institution record has no Settings tab.
  'platform-tenants-no-settings': () =>
    withoutPermission(platformTenantsScenario(), 'tenant_setting.manage_platform'),
  // Umoja as a draft with no bootstrap record (a SQL-seeded tenant): the platform keeps no first
  // administrator for it, and its amend discards one (BG-14).
  'platform-tenants-no-administrator': () => {
    const state = platformTenantsScenario();
    const umoja = state.organisations.find((tenant) => tenant.id === TENANT_SCENARIO_IDS.umoja);
    if (umoja) delete umoja.admin;
    // A draft from before the pack rule: no pack, so Submit is disabled until one is chosen.
    if (umoja) {
      umoja.regulatoryPackCode = null;
      delete umoja.packRequestedBy;
    }
    return state;
  },
  // Layer 10 (users). `users-limited` lacks the membership read and audit; `users-read-only` lacks
  // every lifecycle and assignment code, for the gated-control cases.
  users: usersScenario,
  'users-limited': () => withoutPermission(usersScenario(), 'membership.view', 'audit.view'),
  'users-read-only': () => withoutPermission(usersScenario(), ...USER_ADMIN_CODES),
  // #342: the same, with Jane IAM_ADMIN-shaped (no user.assign_self) on her own record.
  'users-self': () => withoutPermission(usersScenario(), 'user.assign_self'),
  // BG-28: with Kamau, re-invited after a revoke while his account was still provisioning.
  'users-reinvited': usersReinvitedScenario,
  // A pagination fixture (BG-09): Felix also works at eleven outposts, each assignment newer than
  // his Westlands Home, so his twelve fill a page of 10 and spill onto a second, newest first.
  'users-many-assignments': () => {
    const state = usersScenario();
    const outposts = Array.from({ length: 11 }, (_, n) => {
      const number = String(n + 1).padStart(2, '0');
      return branch(
        `${MANY_ASSIGNMENTS_ID_PREFIX}${number}`,
        IDS.greenfield,
        `OUTPOST_${number}`,
        `Outpost ${number}`,
        'OPERATIONS',
      );
    });
    state.branches.push(...outposts);
    state.branchAssignments.push(
      ...outposts.map((outpost, n) =>
        assignment(
          `${MANY_ASSIGNMENTS_ID_PREFIX}${String(n + 51)}`,
          IDS.greenfield,
          USER_SCENARIO_IDS.felix,
          outpost.id,
          'OPERATE',
          `2026-10-${String(n + 1).padStart(2, '0')}T08:00:00Z`,
        ),
      ),
    );
    return state;
  },
  // Layer 17 (platform records). `platform-records-read-only` has the same data without the five
  // mutation codes and without tenant.approve (no badge) on the platform role, for the gated-control
  // cases. Only the platform role loses them: Jane keeps branch.create at Acme, so a refused
  // platform branch draft there proves the platform gate, not BG-18.
  'platform-records': platformRecordsScenario,
  'platform-records-no-audit': () => withoutPermission(platformRecordsScenario(), 'audit.view'),
  // bg-adopt 20: no `user.view` in the platform organisation, so the institution list's Active
  // members count is withheld (null) while Active branches still shows.
  'platform-records-no-user-view': () => withoutPermission(platformRecordsScenario(), 'user.view'),
  // bg-adopt 15 (platform checker). `platform-checker-read-only` holds the platform's read codes
  // only, so neither tab offers a checker action or a window note.
  'platform-checker': platformCheckerScenario,
  'platform-checker-read-only': () => {
    const state = platformCheckerScenario();
    return {
      ...state,
      roles: state.roles.map((candidate) =>
        candidate.id === IDS.platformAdminRole
          ? {
              ...candidate,
              permissions: candidate.permissions.filter(
                (code) => !PLATFORM_CHECKER_CODES.includes(code),
              ),
            }
          : candidate,
      ),
    };
  },
  'platform-records-read-only': () => {
    const state = platformRecordsScenario();
    const stripped: readonly string[] = [...PLATFORM_RECORD_CODES, 'tenant.approve'];
    return {
      ...state,
      roles: state.roles.map((candidate) =>
        candidate.id === IDS.platformAdminRole
          ? {
              ...candidate,
              permissions: candidate.permissions.filter((code) => !stripped.includes(code)),
            }
          : candidate,
      ),
    };
  },
  // Layer 12 (approvals). `approvals-limited` has the same data without the audit read, the two
  // assignment reads and membership.revoke: the maker check is the platform's, requested access
  // can't be read, and Reject & revoke isn't offered.
  approvals: approvalsScenario,
  'approvals-limited': () =>
    withoutPermission(
      approvalsScenario(),
      'audit.view',
      'role_assignment.view',
      'branch_assignment.view',
      'membership.revoke',
    ),
  // The layer gate's visual pass: the same data under the long-names scenario's organisation name
  // (the header at its crowded widths, with the bell), and with nothing pending (both empty tabs).
  'approvals-long-org': () => {
    const state = approvalsScenario();
    return {
      ...state,
      organisations: state.organisations.map((candidate) => ({
        ...candidate,
        displayName:
          'Greenfield Teachers and Public Service Employees Savings and Credit Co-operative Society',
      })),
    };
  },
  // Entry 08 (BG-08, ADR 0032). `approvals-self-approval` stores both maker-checker switches as
  // `false`, so Jane may approve Carol, whom she invited, and activate Naivasha, which she drafted
  // (each audited HIGH). `approvals-no-settings` can't read a switch (decision Q4): Approve stays on
  // offer, and the platform refuses her by name.
  'approvals-self-approval': () => {
    const state = approvalsScenario();
    const off = (key: string): FakeTenantSetting => ({
      organisationId: IDS.greenfield,
      key,
      value: 'false',
      valueType: 'BOOLEAN',
      sensitive: false,
    });
    return {
      ...state,
      tenantSettings: [
        ...state.tenantSettings,
        off('require_maker_checker_for_user_invites'),
        off('require_maker_checker_for_branch_creation'),
      ],
    };
  },
  'approvals-no-settings': () => withoutPermission(approvalsScenario(), 'settings.view'),
  'approvals-empty': () => {
    const state = approvalsScenario();
    return {
      ...state,
      memberships: state.memberships.filter((row) => row.status !== 'PENDING_APPROVAL'),
      branches: state.branches.filter((row) => row.status !== 'PENDING_APPROVAL'),
    };
  },
  // Layer 11 (invite wizard). `users` plus user.invite, a pending branch and two accounts in
  // another institution; `users-invite-limited` is the same without user.assign_branch (an invite
  // with a branch is refused, and the wizard isn't offered). `users` itself has no user.invite.
  'users-invite': usersInviteScenario,
  'users-invite-limited': () => withoutPermission(usersInviteScenario(), 'user.assign_branch'),
  // BG-11's two dispatch edges, for the fake API's own spec. Grace is invited, with an ACTIVE
  // membership, but no provisioning dispatch was ever recorded for her (an identity linked before
  // the dispatch log, say), so a resend is not applicable. Kevin's dispatch has just SUCCEEDED
  // while his account and membership still wait on it, so a retry is a 409: nothing failed.
  'users-invite-dispatch-edges': () => {
    const state = usersInviteScenario();
    const ids = DISPATCH_EDGE_IDS;
    const person = (id: string, username: string, displayName: string, status: string) => ({
      id,
      username,
      email: `${username}@greenfield.example`,
      displayName,
      status,
      keycloakSubject: `e2e-${username}`,
    });
    state.users.push(person(ids.grace, 'grace.wairimu', 'Grace Wairimu', 'INVITED'), {
      ...person(ids.kevin, 'kevin.mwangi', 'Kevin Mwangi', 'PROVISIONING_IDP'),
      identityLinked: false,
    });
    state.memberships.push(
      { ...membership(ids.graceMembership, IDS.greenfield, ids.grace), type: 'STAFF' },
      {
        ...membership(ids.kevinMembership, IDS.greenfield, ids.kevin),
        type: 'STAFF',
        status: 'PENDING_APPROVAL',
        dispatch: {
          status: 'SUCCEEDED',
          attempts: 1,
          lastError: null,
          updatedAt: '2026-11-24T06:14:00Z',
        },
      },
    );
    return state;
  },
  // BG-22: the same with the invites' maker-checker switch off, so the platform's count includes
  // the invitations Jane sends herself and the bell reads one more after hers.
  'users-invite-self-approval': () => {
    const state = usersInviteScenario();
    const off: FakeTenantSetting = {
      organisationId: IDS.greenfield,
      key: 'require_maker_checker_for_user_invites',
      value: 'false',
      valueType: 'BOOLEAN',
      sensitive: false,
    };
    return { ...state, tenantSettings: [...state.tenantSettings, off] };
  },
  // Layer 14 (overview). `overview-limited` is the attention data without the business date, audit,
  // membership and settings reads and without user.approve: two cards are omitted, the approvals card
  // lists branches only, and three readiness items can't be checked.
  'overview-ready': overviewReadyScenario,
  // The institution names no pack, so no binding is in force (ADR 0060 W3).
  // #508: the tenant's limits, seeded: an APPROVED role limit (A), a PENDING user limit (B) and a
  // REJECTED role limit (C), newest proposal first.
  'business-calendar': businessCalendarScenario,
  'business-calendar-empty': () => ({
    ...businessCalendarScenario(),
    businessCalendarClosures: [],
    marketHolidays: [],
  }),
  'business-calendar-branch-scoped': businessCalendarBranchScopedScenario,
  'business-calendar-actions': businessCalendarActionsScenario,
  // ADR 0063 decision 13: failed background jobs, with and without `background_job.rerun`.
  'failed-jobs': () => failedJobsScenario(['background_job.view', 'background_job.rerun']),
  'failed-jobs-read-only': () => failedJobsScenario(['background_job.view']),
  // #507, ADR 0060 Q7: the platform's holidays, with and without `market_holiday.manage`.
  'market-holidays': () =>
    marketHolidaysScenario(['business_calendar.view', 'market_holiday.manage']),
  'market-holidays-read-only': () => marketHolidaysScenario(['business_calendar.view']),
  // Platform #513, ADR 0060 W1, W2: the platform's packs and their versions. The read-only caller
  // holds the view; the other holds no pack code, so the gate refuses it.
  'regulatory-packs': () => regulatoryPacksScenario(['regulatory_pack.view']),
  'regulatory-packs-denied': () => regulatoryPacksScenario([]),
  // #505, ADR 0060 W6: an institution's data keys, with and without the rotate code, and without the view.
  'data-keys': () => dataKeysScenario(['tenant_data_key.view', 'tenant_data_key.rotate']),
  'data-keys-read-only': () => dataKeysScenario(['tenant_data_key.view']),
  'data-keys-denied': () => dataKeysScenario([]),
  // The rotate code without its view: the route's authority passes, then the view is named.
  'data-keys-rotate-only': () => dataKeysScenario(['tenant_data_key.rotate']),
  'data-keys-retired': retiredDataKeysScenario,
  // An eligible institution with no version at all: the empty copy, and no_active_key on rotate.
  'data-keys-no-active': () => ({
    ...dataKeysScenario(['tenant_data_key.view', 'tenant_data_key.rotate']),
    dataKeys: [],
  }),
  // The author's run: the operator proposes, amends, submits, withdraws and approves (not their own).
  'regulatory-pack-author': () =>
    regulatoryPacksScenario([
      'regulatory_pack.view',
      'regulatory_pack.propose',
      'regulatory_pack.approve',
    ]),
  'regulatory-pack-checker': () => regulatoryPackCheckerScenario(),
  // A tenant caller who holds the view: the platform's own context check is what refuses it.
  'regulatory-packs-tenant': () => {
    const state = greenfieldTenant();
    return {
      ...state,
      roles: state.roles.map((role) => ({
        ...role,
        permissions: [...role.permissions, 'regulatory_pack.view'],
      })),
    };
  },
  'business-calendar-branch-proposer': () =>
    businessCalendarBranchProposerScenario({ suspended: false, noBranchIndex: false }),
  'business-calendar-branch-suspended': () =>
    businessCalendarBranchProposerScenario({ suspended: true, noBranchIndex: false }),
  'business-calendar-branch-no-index': () =>
    businessCalendarBranchProposerScenario({ suspended: false, noBranchIndex: true }),
  'business-calendar-denied': () =>
    withoutPermission(businessCalendarScenario(), 'business_calendar.view'),
  'authority-limits': authorityLimitsScenario,
  'authority-limits-empty': () => ({ ...greenfieldTenant(), authorityLimits: [] }),
  // #508, task 2: the same limits plus a checker proposal to approve and one to reject, so Jane
  // decides them; her own proposal (the pending USER limit) is the one she may withdraw.
  'authority-limits-actions': authorityLimitsActionsScenario,
  // The caller's role may propose and decide limits but not assign access to itself (ADR 0044): the
  // self rule's refusal, before any lookup of the subject.
  'authority-limits-no-self': () =>
    withoutPermission(authorityLimitsActionsScenario(), 'user.assign_self'),
  // The caller's role lacks authority_limit.view: the list and the record refuse, with the named
  // detail, and no read is made.
  'authority-limits-denied': () =>
    withoutPermission(authorityLimitsScenario(), 'authority_limit.view'),
  // #534: the by-laws, without a pending version, then with the checker's (Jane decides it) and
  // with Jane's own (she may withdraw it and never decides it).
  payments: paymentsScenario,
  'payments-own-pending': () => paymentsScenario(IDS.jane),
  // The second person switched off: Jane may approve the account she proposed.
  'payments-self-approval': () => {
    const state = paymentsScenario(IDS.jane);
    return {
      ...state,
      tenantSettings: [
        ...state.tenantSettings,
        {
          organisationId: IDS.greenfield,
          key: 'require_maker_checker_for_settlement_accounts',
          value: 'false',
          valueType: 'BOOLEAN',
          sensitive: false,
        },
      ],
    };
  },
  'payments-reader': () =>
    withoutPermission(
      paymentsScenario(),
      ...['file_profile.manage', 'settlement_account.propose', 'settlement_account.approve'],
      ...['account_mapping.view', 'gl_account.view'],
    ),
  'check-off': () => checkOffScenario(),
  // #581: what employers say they deducted; the last word says who submitted it.
  'employer-files': () => employerFilesScenario(),
  'employer-files-asked': () => employerFilesScenario(IDS.checker),
  'employer-files-own': () => employerFilesScenario(IDS.jane),
  'employer-files-alone': () => employerFilesScenario(IDS.jane, false),
  'employer-files-view-only': () =>
    withoutPermission(employerFilesScenario(), 'checkoff.prepare', 'checkoff.approve'),
  'check-off-view-only': () => withoutPermission(checkOffScenario(), 'checkoff.prepare'),
  statements: () => statementsScenario(),
  'statements-view-only': () => withoutPermission(statementsScenario(), 'statement.import'),
  // The statements alone: no account has a name.
  'statements-without-accounts': () =>
    withoutPermission(
      statementsScenario(),
      ...['settlement_account.view', 'settlement_account.propose', 'settlement_account.approve'],
      'file_profile.manage',
    ),
  differences: () => differencesScenario(),
  // Jane imported the statements, so another person settles what they show.
  'differences-own-part': () => differencesScenario(IDS.jane),
  'differences-not-independent': () => differencesScenario(IDS.jane, false),
  'differences-view-only': () =>
    withoutPermission(differencesScenario(), 'reconciliation_exception.resolve'),
  'payments-empty': () => ({
    ...paymentsScenario(),
    fileProfiles: [],
    settlementAccounts: [],
    mappingSets: [],
  }),
  // #570 and #574: the tills, and for the person who holds the one that was counted short: with the
  // second person on, and off.
  tills: () => tillsScenario(),
  'tills-own-difference': () => tillsScenario(IDS.jane),
  'tills-self-approval': () => {
    const state = tillsScenario(IDS.jane);
    return {
      ...state,
      tenantSettings: [
        ...state.tenantSettings,
        {
          organisationId: IDS.greenfield,
          key: 'require_maker_checker_for_till_variances',
          value: 'false',
          valueType: 'BOOLEAN',
          sensitive: false,
        },
      ],
    };
  },
  // Every code of the tills at Head Office alone, and nothing else of Payments.
  'tills-branch-scoped': () => {
    const { roles, roleAssignments } = membersBranchScopedScenario(
      ...['till.view', 'till.manage', 'till_session.supervise'],
    );
    return { ...tillsScenario(), roles, roleAssignments };
  },
  'tills-reader': () => withoutPermission(tillsScenario(), 'till.manage', 'till_session.supervise'),
  // The person's own till (#570): none yet, open, counted level with its cash gone, over its limit,
  // where no notes are listed, for a teller alone, and with a transfer they asked for themselves.
  receipts: () => receiptsScenario(),
  cheques: chequesScenario,
  'cheques-no-accounts': moneyInScenario,
  'cheques-view-only': () =>
    withoutPermission(chequesScenario(), 'receipt.record', 'receipt.approve_reversal'),
  'money-in': moneyInScenario,
  'money-in-no-accounts': () => ({ ...moneyInScenario(), settlementAccounts: [] }),
  'receipts-empty': () => ({ ...receiptsScenario(), receipts: [] }),
  'receipts-view-only': () => withoutPermission(receiptsScenario(), 'receipt.record'),
  // Daudi has money held and nothing due; and nothing he could pay at all.
  'held-nothing-due': () => ({
    ...receiptsScenario(),
    obligations: obligationsSeed().map((one) => ({ ...one, due: '0', dueSince: null })),
  }),
  'held-nothing-to-pay': () => ({ ...receiptsScenario(), obligations: [] }),
  'receipts-over-limit': () => receiptsScenario({}, { cashLimit: '60000' }),
  'receipts-own-branch': () => withoutPermission(receiptsScenario(), 'journal.post_inter_branch'),
  'my-till-none': () => ({
    ...withAdminPermission(tillsScenario(), ...MY_TILL_CODES),
    cashTransfers: [],
  }),
  'bank-movements': () => movementsScenario(),
  'my-till': () => myTillScenario(),
  'my-till-emptied': () =>
    myTillScenario(
      { status: 'BALANCING', expected: '63250.5', counted: '63250.5', denominations: [] },
      { cashBalance: '0' },
    ),
  'my-till-over-limit': () => myTillScenario({}, { cashLimit: '60000' }),
  'my-till-no-notes': () => myTillScenario({}, {}, null),
  'my-till-teller': () =>
    withoutPermission(
      myTillScenario(),
      ...['till.manage', 'till_session.supervise', 'cash_transfer.approve'],
    ),
  'my-till-one-branch': () => tellerOfHeadOffice(),
  'my-till-asked': () => ownTransferScenario(true),
  'my-till-self-approval': () => ownTransferScenario(false),
  'teller-limits': () => tellerLimitScenario(),
  'teller-limits-asked': () => tellerLimitScenario('PENDING'),
  'teller-limits-self-approval': () => tellerLimitScenario('PENDING', false),
  'teller-limits-approved': () => tellerLimitScenario('APPROVED'),
  'teller-limits-view-only': () =>
    withoutPermission(tellerLimitScenario(), 'teller_transaction.approve'),
  'teller-limits-empty': () => receiptsScenario(),
  'payout-accounts': () => payoutAccountsScenario(),
  'payout-accounts-own': () => payoutAccountsScenario(IDS.jane),
  'payout-accounts-self-approval': () => payoutAccountsScenario(IDS.jane, false),
  'payout-accounts-view-only': () =>
    withoutPermission(
      withoutPermission(payoutAccountsScenario(), 'member_payout_account.approve'),
      'member_payout_account.propose',
    ),
  'cash-out': () => cashOutScenario(),
  'cash-out-above-limit': () => cashOutScenario('900000'),
  'cash-out-approved': () => cashOutScenario('900000', true),
  'cash-out-savings': () => savingsOutScenario(),
  'cash-out-one-branch': () => withoutPermission(cashOutScenario(), 'journal.post_inter_branch'),
  'written-cheques': () => writtenChequesScenario(),
  'written-cheques-view-only': () =>
    withoutPermission(
      withoutPermission(writtenChequesScenario(), 'payout.approve'),
      'payout.prepare',
    ),
  payouts: () => payoutsScenario(),
  'payouts-own': () => payoutsScenario(IDS.jane),
  'payouts-self-approval': () => payoutsScenario(IDS.jane, false),
  'payouts-view-only': () =>
    withoutPermission(withoutPermission(payoutsScenario(), 'payout.approve'), 'payout.prepare'),
  'payment-files': () => paymentFilesScenario(),
  'payment-files-own': () => paymentFilesScenario(IDS.jane),
  'payment-files-self-approval': () => paymentFilesScenario(IDS.jane, false),
  'payment-files-view-only': () =>
    withoutPermission(
      withoutPermission(paymentFilesScenario(), 'payout.approve'),
      'payout.prepare',
    ),
  unidentified: () => unidentifiedScenario(),
  'unidentified-self-approval': () => unidentifiedScenario(false),
  'unidentified-view-only': () =>
    withoutPermission(
      withoutPermission(unidentifiedScenario(), 'suspense.resolve'),
      'suspense.approve',
    ),
  'payment-approvals': () => paymentApprovalsScenario(),
  // Decides cash between tills and undoing at Head Office alone.
  'payment-approvals-one-branch': () => {
    const { roles, roleAssignments } = membersBranchScopedScenario(
      ...['till.view', 'cash_transfer.approve', 'receipt.view', 'receipt.approve_reversal'],
      ...['payout.view', 'member_payout_account.approve'],
    );
    return { ...paymentApprovalsScenario(), roles, roleAssignments };
  },
  'payment-approvals-none': () =>
    withoutPermission(tillsScenario(), 'till_session.supervise', 'settlement_account.approve'),
  'undo-requests': () => undoScenario(),
  'undo-requests-own': () => undoScenario(IDS.jane),
  'undo-requests-self-approval': () => undoScenario(IDS.jane, false),
  'undo-requests-view-only': () =>
    withoutPermission(
      withoutPermission(undoScenario(), 'receipt.approve_reversal'),
      'receipt.request_reversal',
    ),
  'tills-empty': () => ({ ...tillsScenario(), tills: [], tillSessions: [] }),
  shares: () => sharesScenario(),
  'shares-pending': () => sharesScenario(IDS.checker),
  'shares-own-pending': () => sharesScenario(IDS.jane),
  // The second person switched off: Jane may approve the terms she proposed.
  'shares-self-approval': () => {
    const state = sharesScenario(IDS.jane);
    return {
      ...state,
      tenantSettings: [
        ...state.tenantSettings,
        {
          organisationId: IDS.greenfield,
          key: 'require_maker_checker_for_share_products',
          value: 'false',
          valueType: 'BOOLEAN',
          sensitive: false,
        },
      ],
    };
  },
  // #554: the members' share accounts, read tenant-wide, at Head Office only, and with none yet.
  'share-accounts': () => shareAccountsScenario('share_account.view'),
  'share-accounts-branch-scoped': () => {
    const { roles, roleAssignments } = membersBranchScopedScenario('share_account.view');
    return { ...shareAccountsScenario(), roles, roleAssignments };
  },
  // #555 and #554's reversals: the same accounts, for someone who records payments, and reverses them
  // without a second person.
  'share-payments': () => decidesAlone(sharePaymentsScenario(), 'share_reversals'),
  // Records payments at Head Office alone. Daudi's account stayed at Westlands when he moved here.
  'share-payments-branch-scoped': () => {
    const { roles, roleAssignments } = withAdminPermission(
      membersBranchScopedScenario('share_account.view', 'share_movement.post'),
      'share_product.view',
    );
    const state = shareAccountsScenario();
    return {
      ...state,
      roles,
      roleAssignments,
      shareAccounts: state.shareAccounts?.map((account) =>
        account.id === SHARE_ACCOUNT_IDS.daudi ? { ...account, branchId: IDS.westlands } : account,
      ),
    };
  },
  'share-payments-second-person': () => sharePaymentsScenario(),
  // #556, #554 and #558: requests about shares, for someone who decides them, with the second person
  // for transfers switched off, and for a reader.
  'share-requests': () => decidesShareRequests(),
  // Decides transfers at Head Office alone. Daudi's account stayed at Westlands when he moved here.
  'share-requests-branch-scoped': () => {
    const { roles, roleAssignments } = membersBranchScopedScenario(
      'share_account.view',
      'share_transfer.approve',
    );
    const state = shareRequestsScenario();
    return {
      ...state,
      roles,
      roleAssignments,
      shareAccounts: state.shareAccounts?.map((account) =>
        account.id === SHARE_ACCOUNT_IDS.daudi ? { ...account, branchId: IDS.westlands } : account,
      ),
    };
  },
  'share-requests-self-approval': () => {
    const state = decidesShareRequests();
    return {
      ...state,
      tenantSettings: [
        ...state.tenantSettings,
        {
          organisationId: IDS.greenfield,
          key: 'require_maker_checker_for_share_transfers',
          value: 'false',
          valueType: 'BOOLEAN',
          sensitive: false,
        },
      ],
    };
  },
  'share-requests-reader': () => shareRequestsScenario(),
  'shares-behind': sharesBehindScenario,
  'share-nominees': shareNomineesScenario,
  /** The same account for a reader of shares alone, who can't tell that its member is leaving. */
  'share-nominees-without-members': () => withoutPermission(shareNomineesScenario(), 'member.view'),
  // #559, #562 and #564: dividends, for who prepares them (one to declare, a draft, their own waiting)
  // and for who decides them (waiting, without the tax in the pack, posted).
  'dividends-to-declare': () => dividendsScenario(null, ...PREPARES_DIVIDENDS),
  // More share products than one form holds: their rates are asked in steps.
  'dividends-many-products': () => {
    const state = dividendsScenario(null, ...PREPARES_DIVIDENDS);
    const savers = state.shareProducts?.find(({ id }) => id === SHARE_IDS.savers);
    const more = Array.from({ length: 9 }, (_, index) => ({
      id: `5a900000-0000-4000-8000-00000000000${String(index + 1)}`,
      code: `XTRA-${String(index + 1)}`,
      name: `Extra shares ${String(index + 1)}`,
    }));
    return {
      ...state,
      shareProducts: [
        ...(state.shareProducts ?? []),
        ...(savers ? more.map((each) => ({ ...savers, ...each })) : []),
      ],
    };
  },
  'dividends-draft': () => dividendsScenario({}, ...PREPARES_DIVIDENDS),
  'dividends-own': () =>
    dividendsScenario(
      { ...DIVIDEND_PENDING, createdBy: IDS.jane, submittedBy: IDS.jane },
      ...PREPARES_DIVIDENDS,
      ...DECIDES_DIVIDENDS,
    ),
  'dividends-own-approval': () =>
    withOwnDividendsApproved(
      dividendsScenario(
        { ...DIVIDEND_PENDING, createdBy: IDS.jane, submittedBy: IDS.jane },
        ...PREPARES_DIVIDENDS,
        ...DECIDES_DIVIDENDS,
      ),
    ),
  'dividends-pending': () => dividendsScenario(DIVIDEND_PENDING, ...DECIDES_DIVIDENDS),
  'dividends-no-tax': () => ({
    ...dividendsScenario(DIVIDEND_PENDING, ...DECIDES_DIVIDENDS),
    dividendPack: { taxPercent: null, regulatorRequired: true },
  }),
  'dividends-posted': () => ({
    ...dividendsScenario(
      {
        ...DIVIDEND_PENDING,
        status: 'POSTED',
        taxPercent: '5.0000',
        approvedBy: ACCOUNTING_SCENARIO_IDS.members.approver.user,
        approvedAt: '2026-09-07T10:00:00Z',
      },
      ...DECIDES_DIVIDENDS,
    ),
    dividendArrears: { [SHARE_ACCOUNT_IDS.westlands]: '500.00' },
  }),
  'dividends-reader': () => dividendsScenario(DIVIDEND_PENDING),
  'share-accounts-empty': () => ({
    ...shareAccountsScenario('share_account.view'),
    shareAccounts: [],
    shareMovements: [],
  }),
  'shares-reader': () =>
    withoutPermission(
      sharesScenario(IDS.checker),
      'share_product.propose',
      'share_product.approve',
    ),
  'shares-empty': () => ({ ...sharesScenario(), shareProducts: [], shareProductVersions: [] }),
  // No pack version states the share keys yet, as on the platform today.
  'shares-pack-unset': () => ({ ...sharesScenario(), sharePack: undefined }),
  'shares-no-mapping-sets': () => ({ ...sharesScenario(), mappingSets: [] }),
  // #587: the products of member deposits and savings. No pack version says yet which kinds of savings
  // the law allows, so `deposits-pack-unset` is the platform today.
  deposits: () => depositsScenario(),
  'deposits-pending': () => depositsScenario(IDS.checker),
  'deposits-own-pending': () => depositsScenario(IDS.jane),
  'deposits-self-approval': () => {
    const state = depositsScenario(IDS.jane);
    return {
      ...state,
      tenantSettings: [
        ...state.tenantSettings,
        storedSetting('require_maker_checker_for_deposit_products', 'false'),
      ],
    };
  },
  'deposits-reader': () =>
    withoutPermission(
      depositsScenario(IDS.checker),
      ...['bosa_product.propose', 'bosa_product.approve'],
      ...['savings_product.propose', 'savings_product.approve'],
    ),
  'deposits-bosa-reader': () =>
    withoutPermission(
      depositsScenario(IDS.checker),
      ...['bosa_product.propose', 'bosa_product.approve', 'savings_product.view'],
      ...['savings_product.propose', 'savings_product.approve'],
    ),
  'deposits-empty': () => ({
    ...depositsScenario(),
    depositProducts: [],
    depositProductVersions: [],
  }),
  'deposits-pack-unset': () => ({ ...depositsScenario(), depositPack: undefined }),
  'deposits-no-mapping-sets': () => ({ ...depositsScenario(), mappingSets: [] }),
  'deposits-no-receipts': () => ({
    ...depositsScenario(),
    tenantSettings: greenfieldTenant().tenantSettings,
  }),
  // #605 and #606: loan products, their rules, and the approval rules they name.
  loans: () => loansScenario(),
  'loans-pending': () => loansScenario(IDS.checker),
  'loans-own-pending': () => loansScenario(IDS.jane),
  'loans-self-approval': () => {
    const state = loansScenario(IDS.jane);
    return {
      ...state,
      tenantSettings: [
        ...state.tenantSettings,
        storedSetting('require_maker_checker_for_loan_products', 'false'),
        storedSetting('require_maker_checker_for_loan_policies', 'false'),
        storedSetting('require_maker_checker_for_loan_insiders', 'false'),
        storedSetting('require_maker_checker_for_core_capital', 'false'),
      ],
    };
  },
  'loans-reader': () =>
    withoutPermission(
      loansScenario(IDS.checker),
      ...['loan_product.propose', 'loan_product.approve'],
      ...['loan_policy.propose', 'loan_policy.approve'],
      ...['loan_insider.propose', 'loan_insider.approve'],
      ...['core_capital.propose', 'core_capital.approve'],
    ),
  'loans-empty': () => ({
    ...loansScenario(),
    loanProducts: [],
    loanProductVersions: [],
    loanInsiders: [],
    coreCapital: [],
  }),
  'loans-no-borrower-limits': () => ({ ...loansScenario(), borrowerLimits: undefined }),
  'loans-no-mapping-sets': () => ({ ...loansScenario(), mappingSets: [] }),
  'loans-no-policies': () => ({ ...loansScenario(), loanPolicies: [] }),
  'loans-committee-required': () => ({ ...loansScenario(), loanCommitteeRequired: true }),
  'loans-committee-unstated': () => ({ ...loansScenario(), loanCommitteeRequired: undefined }),
  'loans-no-receipts': () => ({
    ...loansScenario(),
    tenantSettings: greenfieldTenant().tenantSettings,
  }),
  // #609 to #616: the members' loans, read tenant-wide, without the products, at Head Office only,
  // and with none yet.
  'loan-accounts': () => loanAccountsScenario(),
  'loan-accounts-loans-only': () => withoutPermission(loanAccountsScenario(), 'loan_product.view'),
  'loan-accounts-branch-scoped': () => {
    const { roles, roleAssignments } = membersBranchScopedScenario('loan.view');
    return { ...loanAccountsScenario(), roles, roleAssignments };
  },
  // #608: applications, for somebody who writes them down, decides on them and sees what people earn;
  // for a reader alone; and for one who writes them down at Head Office only.
  'loan-applications': () =>
    loanApplicationsScenario('loan_application.capture', 'loan_finances.view', ...DECIDES_LOANS),
  'loan-applications-reader': () => loanApplicationsScenario(),
  'loan-applications-branch-scoped': () => {
    const { roles, roleAssignments } = membersBranchScopedScenario(
      ...['loan.view', 'loan_application.capture', 'loan_product.view'],
    );
    return { ...loanApplicationsScenario(), roles, roleAssignments };
  },
  'loan-applications-empty': () => ({
    ...loanApplicationsScenario('loan_application.capture'),
    loanApplications: [],
  }),
  // #608b: for somebody who decides on loans, up to KES 100,000 and with no limit at all.
  'loan-decisions': () =>
    loanDecisionsScenario('100000.00', 'loan_application.capture', 'loan_finances.view'),
  'loan-decisions-no-limit': () => loanDecisionsScenario(null, 'loan_finances.view'),
  // Who decides without seeing what people earn.
  'loan-decisions-blind': () => loanDecisionsScenario('100000.00'),
  // #610: for somebody who records the signing and pays loans out.
  'loan-payouts': () =>
    loanPayoutsScenario(
      ...['loan_application.capture', 'loan.disburse', 'payout.view', 'savings.view'],
    ),
  // #615: for somebody who writes down, decides on and starts changes to running loans.
  'loan-changes': () =>
    loanChangesScenario(
      ...['loan_application.capture', 'loan_finances.view', 'loan.disburse', 'loan.approve'],
      ...['payout.view', 'savings.view'],
    ),
  // #614: for somebody who asks for waivers, and decides on those and on the set-up of others.
  'loan-waivers': () => loanWaiversScenario('1000.00'),
  'loan-waivers-no-limit': () => loanWaiversScenario(null),
  'loan-waivers-low-limit': () => loanWaiversScenario('100.00'),
  'loan-waivers-self-approval': () => {
    const state = loanWaiversScenario('1000.00', 'settings.view');
    return {
      ...state,
      tenantSettings: [
        ...state.tenantSettings,
        storedSetting('require_maker_checker_for_loan_waivers', 'false'),
      ],
    };
  },
  'loan-offsets': () => loanOffsetsScenario(...OFFSETS_LOANS),
  'loan-offsets-self-approval': () => {
    const state = loanOffsetsScenario(...OFFSETS_LOANS, 'settings.view');
    return {
      ...state,
      tenantSettings: [
        ...state.tenantSettings,
        storedSetting('require_maker_checker_for_deposit_offsets', 'false'),
      ],
    };
  },
  // They see the loans and the requests, and may pay no loan this way.
  'loan-offsets-reader': () =>
    loanOffsetsScenario('bosa_deposit.view', 'bosa_deposit.offset', 'savings.view'),
  // A teller whose till is open takes the members' loans too; the second may not view them.
  'loan-till': () => loanTillScenario('loan.view'),
  'loan-till-blind': () => loanTillScenario(),
  'loan-accounts-empty': () => ({ ...loanAccountsScenario(), loans: [], loanMovements: [] }),
  // #588 and #594: the members' accounts, read tenant-wide, at Head Office only, savings alone, and
  // with none yet.
  'deposit-accounts': () => depositAccountsScenario(...VIEWS_DEPOSITS),
  'deposit-accounts-branch-scoped': () => {
    const { roles, roleAssignments } = membersBranchScopedScenario(...VIEWS_DEPOSITS);
    return { ...depositAccountsScenario(), roles, roleAssignments };
  },
  // Someone who opens and changes accounts, and the by-laws' least monthly amount.
  'deposit-accounts-keeper': () => ({
    ...depositAccountsScenario(...VIEWS_DEPOSITS, ...KEEPS_DEPOSITS),
    bylaws: bylawsScenario().bylaws,
  }),
  // #588 and #590: requests about accounts, what is held, and the approvals.
  'deposit-requests': depositRequestsScenario,
  'deposit-requests-self-approval': () => {
    const state = depositRequestsScenario();
    return {
      ...state,
      tenantSettings: [
        ...state.tenantSettings,
        storedSetting('require_maker_checker_for_deposit_accounts', 'false'),
      ],
    };
  },
  'deposit-accounts-savings-only': () => depositAccountsScenario('savings.view'),
  'deposit-accounts-bosa-only': () => depositAccountsScenario('bosa_deposit.view'),
  // #595: someone who takes savings out, and a reader of the same withdrawals.
  'deposit-withdrawals': () => depositWithdrawalsScenario(),
  /** Takes money out, and may not read the business date. */
  'deposit-withdrawals-dateless': () =>
    withoutPermission(depositWithdrawalsScenario(), 'business_date.view'),
  'deposit-withdrawals-reader': () => ({
    ...depositWithdrawalsScenario(),
    roles: depositAccountsScenario('savings.view').roles,
  }),
  'till-savings': () => tillSavingsScenario(),
  'till-savings-large': () => tillSavingsScenario(true),
  'deposit-terms': () => depositTermsScenario('15'),
  'deposit-terms-no-tax': () => depositTermsScenario(),
  'deposit-terms-ending': () => ({
    ...depositTermsScenario('15'),
    depositRequests: [
      {
        ...{ id: DEPOSIT_TERM_IDS.ending, accountId: DEPOSIT_ACCOUNT_IDS.fixed, kind: 'END_TERM' },
        ...{ status: 'PENDING', reason: 'The member needs the money for a hospital bill' },
        ...{ holdAmount: null, holdReference: null, holdId: null },
        ...{ requestedBy: IDS.checker, requestedAt: '2026-09-03T08:20:00Z' },
        ...{ decidedBy: null, decidedAt: null, decisionReason: null },
      },
    ],
  }),
  'deposit-instructions': depositInstructionsScenario,
  'deposits-behind': depositsBehindScenario,
  'deposit-unclaimed': () =>
    unclaimedScenario(
      { status: 'OPEN', memberToldOn: null, kinToldOn: null },
      ...[MANAGES_UNCLAIMED, 'savings.maintain'],
    ),
  'deposit-unclaimed-ready': () => unclaimedScenario({}, MANAGES_UNCLAIMED, 'savings.maintain'),
  'deposit-unclaimed-pending': () =>
    unclaimedScenario(unclaimedPending(IDS.checker), DECIDES_UNCLAIMED),
  'deposit-unclaimed-alone': () =>
    decidesAlone(
      unclaimedScenario(
        { ...unclaimedPending(IDS.jane), destination: 'AUTHORITY' },
        ...[MANAGES_UNCLAIMED, DECIDES_UNCLAIMED],
      ),
      'unclaimed_assets',
    ),
  'deposit-unclaimed-used': () => {
    const state = unclaimedScenario({}, MANAGES_UNCLAIMED, 'savings.maintain');
    return {
      ...state,
      depositAccounts: state.depositAccounts?.map((account) =>
        account.id === DEPOSIT_ACCOUNT_IDS.dormant
          ? { ...account, status: 'OPEN', lastMemberActivityOn: '2026-08-20', dormantSince: null }
          : account,
      ),
    };
  },
  'deposit-leaving': () =>
    depositLeavingScenario(
      ...['bosa_deposit.approve', 'savings.approve', 'bosa_deposit.offset', 'savings.offset'],
      ...['journal.post', 'journal.view', 'payout.view'],
    ),
  'deposit-leaving-reader': () => depositLeavingScenario(),
  'deposit-interest-to-declare': () => depositInterestScenario(null, PREPARES_INTEREST),
  'deposit-interest-surplus': depositInterestSurplusScenario,
  'deposit-interest-pending': () => depositInterestScenario({}, ...DECIDES_INTEREST),
  'deposit-interest-reader': () => depositInterestScenario({}),
  'deposit-interest-own': () =>
    depositInterestScenario({ declaredBy: IDS.jane }, PREPARES_INTEREST, ...DECIDES_INTEREST),
  'deposit-interest-alone': () =>
    decidesAlone(
      depositInterestScenario({ declaredBy: IDS.jane }, PREPARES_INTEREST, ...DECIDES_INTEREST),
      'deposit_interest',
    ),
  'deposit-interest-posted': () =>
    depositInterestScenario(INTEREST_POSTED, PREPARES_INTEREST, ...DECIDES_INTEREST),
  'deposit-interest-no-tax': () => {
    const state = depositInterestScenario(
      { ...INTEREST_POSTED, minute: DIVIDEND_EVIDENCE },
      ...DECIDES_INTEREST,
    );
    return {
      ...state,
      depositPack: { productTypesAllowed: state.depositPack?.productTypesAllowed ?? [] },
    };
  },
  'deposit-transfers': depositTransfersScenario,
  // The law says no, and nothing tells what the member owes.
  'deposit-transfers-limited': () => ({
    ...withoutPermission(depositTransfersScenario(), 'receipt.record'),
    memberTransfersAllowed: false,
  }),
  'deposit-accounts-empty': () => ({
    ...depositAccountsScenario(...VIEWS_DEPOSITS),
    depositAccounts: [],
    depositMovements: [],
  }),
  bylaws: () => bylawsScenario(),
  'bylaws-pending': () => bylawsScenario(IDS.checker),
  'bylaws-own-pending': () => bylawsScenario(IDS.jane),
  /** The law has since tightened: the approved version and the pending one both go beyond it. */
  'bylaws-beyond-law': () => ({
    ...bylawsScenario(IDS.checker),
    bylawLimits: { max_exit_notice_days: 45, min_dormancy_months: 18 },
  }),
  'bylaws-law': () => ({ ...bylawsScenario(), bylawLimits: { max_exit_notice_days: 45 } }),
  'bylaws-empty': greenfieldTenant,
  'bylaws-denied': () =>
    withoutPermission(bylawsScenario(), 'bylaw.view', 'bylaw.propose', 'bylaw.approve'),
  // #536: three messages reworded, one of them switched off; and nobody to read them.
  'message-templates': messageTemplatesScenario,
  'message-templates-denied': () =>
    withoutPermission(
      messageTemplatesScenario(),
      'notification_template.view',
      'notification_template.manage',
    ),
  'default-templates': () =>
    defaultTemplatesScenario([
      'notification_template.view',
      'notification_default_template.manage',
    ]),
  'default-templates-read-only': () => defaultTemplatesScenario(['notification_template.view']),
  // #532: the society's members, read tenant-wide, at one branch only, with none, and not at all.
  members: membersScenario,
  'members-branch-scoped': () => membersBranchScopedScenario(),
  'members-branch-capturer': () => membersBranchScopedScenario('member.capture'),
  'members-empty': greenfieldTenant,
  'members-expired': membersExpiredScenario,
  // A data protection officer who can't view the members the requests are about (MG-14).
  'members-data-officer': () =>
    withoutPermission(membersScenario(), 'member.view', 'employer.view'),
  // Jane's draft has a nominee recorded under 18 without a guardian, whom every later save meets.
  'members-minor-nominee': () => {
    const state = membersScenario();
    const draft = state.members?.find(({ id }) => id === MEMBER_IDS.draft);
    if (draft) {
      draft.relatedParties = [
        {
          id: '1e300000-0000-4000-8000-000000000009',
          kind: 'NOMINEE',
          fullName: 'Baraka Sample',
          relationship: 'Son',
          contact: '+254700000103',
          allocationPercent: '50.00',
          dateOfBirth: '09-09-2015',
        },
      ];
    }
    return state;
  },
  // Jane's draft, sent back once by the checker.
  'members-returned': () => {
    const state = membersScenario();
    const draft = state.members?.find(({ id }) => id === MEMBER_IDS.draft);
    if (draft) {
      const reason = 'The photo is too dark to see the applicant. Take another one.';
      draft.statusReason = reason;
      draft.transitions = [
        {
          id: '1e900000-0000-4000-8000-000000000001',
          transition: 'SUBMIT',
          from: 'DRAFT',
          to: 'SUBMITTED',
          occurredAt: '2026-09-02T08:15:00Z',
          actorId: IDS.jane,
          reason: null,
        },
        {
          id: '1e900000-0000-4000-8000-000000000002',
          transition: 'RETURN_UNVERIFIED',
          from: 'SUBMITTED',
          to: 'DRAFT',
          occurredAt: '2026-09-03T12:40:00Z',
          actorId: IDS.checker,
          reason,
        },
      ];
    }
    return state;
  },
  // Jane's draft with everything the platform asks for, and nothing more.
  'members-ready': membersReadyScenario,
  'members-queue': membersQueueScenario,
  'members-queue-journals': () => withAdminPermission(membersQueueScenario(), 'journal.view'),
  'members-changes': membersChangesScenario,
  // Without `user.view`, so a name comes from the record or not at all.
  'members-changes-names': () => withoutPermission(membersChangesScenario(), 'user.view'),
  'members-kyc': membersKycScenario,
  'members-imported': membersImportedScenario,
  'members-exits': membersExitsScenario,
  'members-imports': membersImportsScenario,
  'members-imports-open': membersImportsOpenScenario,
  'members-imports-checker': () => withoutPermission(membersImportsScenario(), 'member.import'),
  'members-exits-reader': () =>
    withoutPermission(
      membersExitsScenario(),
      'member_status.change',
      'member_exit.approve',
      'member_document.view',
    ),
  'members-status': membersStatusScenario,
  'members-status-reader': () =>
    withoutPermission(membersStatusScenario(), 'member_status.change', 'member_status.approve'),
  // Whoever asks may decide too.
  'members-status-alone': () => ({
    ...membersStatusScenario(),
    tenantSettings: [
      {
        organisationId: IDS.greenfield,
        key: 'require_maker_checker_for_member_status',
        value: 'false',
        valueType: 'BOOLEAN',
        sensitive: false,
      },
    ],
  }),
  // The same person handles both sides, as far as each check that is off allows.
  'members-queue-alone': () =>
    decidesAlone(membersQueueScenario(), 'identity_verification', 'member_applications'),
  'members-changes-alone': () => decidesAlone(membersChangesScenario(), 'member_changes'),
  'members-kyc-alone': () => decidesAlone(membersKycScenario(), 'kyc_reviews'),
  // Without `settings.view`: she learns it from the list every member may read.
  'employers-alone': () =>
    withoutPermission(decidesAlone(membersScenario(), 'employers'), 'settings.view'),
  'bylaws-alone': () => decidesAlone(bylawsScenario(IDS.jane), 'bylaws'),
  /** A pack that gives 30 days to answer a data request. */
  'members-requests-dated': () => ({ ...membersScenario(), dataRequestDays: 30 }),
  'members-imported-alone': () => ({
    ...membersImportedScenario(),
    tenantSettings: [
      {
        organisationId: IDS.greenfield,
        key: 'require_maker_checker_for_member_import_verification',
        value: 'false',
        valueType: 'BOOLEAN',
        sensitive: false,
      },
    ],
  }),
  'members-queue-no-fee-rule': () => ({
    ...membersQueueScenario(),
    entranceFeeRefusal: 'accounting.posting_rule_not_found',
  }),
  'members-queue-no-fee': () => {
    const state = membersQueueScenario();
    for (const { parameters } of state.bylaws ?? []) {
      parameters.entrance_fee = { ...parameters.entrance_fee, amount: '0' };
    }
    return state;
  },
  // The society raised its fee after these applications were submitted.
  'members-queue-fee-raised': () => {
    const state = membersQueueScenario();
    const [first] = state.bylaws ?? [];
    if (!first) return state;
    return {
      ...state,
      bylaws: [
        { ...first, status: 'SUPERSEDED', effectiveTo: '2026-09-04' },
        {
          ...first,
          id: BYLAW_IDS.pending,
          versionNumber: 2,
          effectiveFrom: '2026-09-05',
          parameters: { ...first.parameters, entrance_fee: { amount: '750', currency: 'KES' } },
        },
      ],
    };
  },
  'settings-fee-mapping': () => mappingSettingsScenario('MEMBER-FEES', 'Member fees'),
  'settings-payments': () => mappingSettingsScenario('PAYMENTS', 'Tills and receipts'),
  'settings-payments-not-ready': () => ({
    ...mappingSettingsScenario('PAYMENTS', 'Tills and receipts'),
    receiptsNotReady: true,
  }),
  'receipts-only': receiptsOnlyScenario,
  // The regulatory pack and the by-laws don't say what a member needs, as no seeded pack does yet.
  'members-kyc-unset': () => ({ ...membersScenario(), memberKyc: undefined, bylaws: [] }),
  'members-search-limited': () => ({ ...membersScenario(), memberSearchesPerMinute: 0 }),
  'members-keys-unavailable': () => ({ ...membersScenario(), memberKeysUnavailable: true }),
  'members-denied': () =>
    withoutPermission(
      membersScenario(),
      ...['member.view', 'member.capture', 'member.approve'],
      ...['employer.view', 'employer.manage', 'employer.approve'],
      ...['data_subject_request.view', 'data_subject_request.manage'],
      ...['data_subject_request.approve', 'member.import', 'member.import_approve'],
    ),
  // `members` without the employers: Jane still captures applications.
  'members-individuals-only': () => ({
    ...membersScenario(),
    bylaws: membersBylaws(['INDIVIDUAL']),
  }),
  'members-no-employers': () =>
    withoutPermission(membersScenario(), 'employer.view', 'employer.manage', 'employer.approve'),
  // The employers alone, to read: at every branch, and with the members at Head Office only.
  'employers-reader': () =>
    withoutPermission(
      membersScenario(),
      ...['member.view', 'member.capture', 'member.approve'],
      ...['employer.manage', 'employer.approve'],
    ),
  'employers-branch-reader': () =>
    membersBranchScopedScenario('employer.view', 'employer.manage', 'employer.approve'),
  // #504: the seeded log (a masked value, an ADD, a JSON null) for Jane, the tenant administrator.
  'configuration-changes': () => {
    const state = greenfieldTenant();
    // The second person who approved the masked setting is a member, so the log names her.
    return {
      ...state,
      users: [...state.users, { ...checker }],
      memberships: [
        ...state.memberships,
        membership(CHECKER_MEMBERSHIP, IDS.greenfield, IDS.checker),
      ],
    };
  },
  'configuration-changes-empty': () => ({ ...greenfieldTenant(), configurationChanges: [] }),
  // The caller's role lacks config_change.view: the route refuses with the named detail.
  'configuration-changes-denied': () => withoutPermission(greenfieldTenant(), 'config_change.view'),
  // The platform caller holds the view, so the tenant-context check is what refuses it.
  'authority-limits-platform': () => {
    const state = platformOperator();
    return {
      ...state,
      roles: state.roles.map((role) => ({
        ...role,
        permissions: [...role.permissions, 'authority_limit.view'],
      })),
    };
  },
  'regulatory-unbound': () => ({
    ...greenfieldTenant(),
    organisations: [organisation(IDS.greenfield, 'greenfield', 'Greenfield SACCO')],
  }),
  // The business date falls in the pack's version 2 (from 2027-01-01, V66's weekend days).
  'regulatory-2027': () => ({
    ...greenfieldTenant(),
    businessDates: [{ organisationId: IDS.greenfield, date: '15-03-2027', status: 'OPEN' }],
  }),
  // The caller's role lacks regulatory_policy.view: the route's own gate refuses before the tenant
  // context and the read, with the unnamed detail the platform's @PreAuthorize gives.
  'regulatory-denied': () => withoutPermission(greenfieldTenant(), 'regulatory_policy.view'),
  // The tenant has no business date: the profile is answered as unbound (409 binding_missing).
  'regulatory-no-business-date': () => ({ ...greenfieldTenant(), businessDates: [] }),
  // The platform caller holds the view, so the tenant-context check is what refuses it.
  'regulatory-platform': () => {
    const state = platformOperator();
    return {
      ...state,
      roles: state.roles.map((role) => ({
        ...role,
        permissions: [...role.permissions, 'regulatory_policy.view'],
      })),
    };
  },
  'overview-attention': overviewAttentionScenario,
  'overview-limited': () =>
    withoutPermission(
      overviewAttentionScenario(),
      'business_date.view',
      'audit.view',
      'membership.view',
      'settings.view',
      'user.approve',
    ),
  'overview-branch-scoped': overviewBranchScopedScenario,
  'branches-branch-scoped': branchesBranchScopedScenario,
  'branches-two-branch-scoped': branchesTwoBranchScopedScenario,
  // bg-adopt 20: `branch.view` tenant-wide, but `branch_assignment.view` only at Head Office, so
  // the branch list shows every branch and counts the users of Head Office alone.
  'branches-assignment-view-scoped': () => {
    const state = withoutPermission(branchesScenario(), 'branch_assignment.view');
    state.roles.push({
      ...role(
        BRANCH_SCOPED_IDS.viewerRole,
        IDS.greenfield,
        'HEAD_OFFICE_ASSIGNMENT_VIEWER',
        'Head office assignment viewer',
        ['branch_assignment.view'],
      ),
      systemRole: false,
    });
    state.roleAssignments.push({
      ...tenantRoleAssignment(
        BRANCH_SCOPED_IDS.viewerGrant,
        IDS.greenfield,
        IDS.jane,
        BRANCH_SCOPED_IDS.viewerRole,
      ),
      scopeType: 'BRANCH',
      branchId: IDS.headOffice,
    });
    return state;
  },
  // Accounting slice 1. The default actor (Jane) holds no accounting code; the `accounting-as-*`
  // scenarios act as each member, so their `/auth/me` shows that member's own set.
  accounting: accountingTenant,
  home: homeScenario,
  'accounting-as-accountant': accountingActingAs('accountant'),
  'accounting-as-approver': accountingActingAs('approver'),
  'accounting-as-controller': accountingActingAs('controller'),
  'accounting-as-all-roles': accountingActingAs('allRoles'),
  'accounting-as-no-accounting': accountingActingAs('noAccounting'),
  // Slice 3. The maker-checker switch for period close is on; the controller requested the August
  // close, so only the all-roles member can approve it.
  'accounting-close-approval-as-controller': closeApprovalActingAs('controller'),
  'accounting-close-approval-as-all-roles': closeApprovalActingAs('allRoles'),
  // Year-end close: December 2026 is the year's last open period.
  'accounting-year-end-as-all-roles': yearEndActingAs('allRoles'),
  'accounting-year-end-as-exporter': () =>
    withBaselineGrants(yearEndActingAs('allRoles')(), ['accounting_report.export']),
  // Slice 4. The approver and the all-roles member at Head Office (a Head Office journal posts
  // there), and the no-accounting member with only a Head Office branch-scoped journal.view grant.
  'accounting-at-head-office-as-approver': accountingAtHeadOffice('approver'),
  'accounting-at-head-office-as-all-roles': accountingAtHeadOffice('allRoles'),
  'accounting-branch-journal-viewer': branchJournalViewer,
  'accounting-as-approver-with-reads': accountingApproverWithReads,
  // Slice 5 (R18). The approver with the prior-period break-glass for a backdated reversal.
  'accounting-as-approver-with-prior-period': accountingApproverWithPriorPeriod,
  // #508, task 2: the approver's own approval and reversal limits, refusing the seeded journals.
  'accounting-as-approver-over-approval-limit': accountingApproverOverApprovalLimit,
  'accounting-as-approver-over-reversal-limit': accountingApproverOverReversalLimit,
  'accounting-as-approver-over-limit-next-day': accountingApproverOverLimitNextDay,
  // Slice 6 (contract F). The Head Office report viewer; the controller with the chart-record reads;
  // all three roles with the prior-period break-glass for the stale-cursor case.
  'accounting-branch-report-viewer': branchReportViewer,
  'accounting-as-controller-with-reads': accountingControllerWithReads,
  'accounting-classified-statements': () => classifiedStatements({ classified: true }),
  // The same reader before any account has a line: both statements are refused.
  'accounting-unclassified-statements': () => classifiedStatements({ classified: false }),
  'accounting-as-all-roles-with-prior-period': accountingAllRolesWithPriorPeriod,
  // Completion slice 3: opening balances, by who acts and what the tenant already has.
  'opening-empty-as-preparer': openingActingAs('accountant', 'empty', ['opening_balance.prepare']),
  'opening-draft-as-preparer': openingActingAs('accountant', 'draft', ['opening_balance.prepare']),
  'opening-moving-as-preparer': () => ({
    ...openingActingAs('accountant', 'draft', ['opening_balance.prepare'])(),
    openingMovesOnLinesRead: true,
  }),
  'opening-draft-as-administrator': openingActingAs('allRoles', 'draft', [
    'opening_balance.prepare',
    'opening_balance.approve',
    'opening_balance.reverse',
  ]),
  'opening-pending-as-preparer': openingActingAs('accountant', 'pending', [
    'opening_balance.prepare',
  ]),
  'opening-pending-as-approver': openingActingAs('approver', 'pending', [
    'opening_balance.approve',
  ]),
  'opening-posted-as-administrator': openingActingAs('allRoles', 'posted', [
    'opening_balance.prepare',
    'opening_balance.approve',
    'opening_balance.reverse',
  ]),
  'opening-after-trading-as-preparer': openingAfterTrading,
  // Members' opening shares (#557, #563): their preparer, one who reads neither members nor
  // products, and their approver.
  'opening-shares-as-preparer': openingSharesActingAs('accountant', 'shares', [
    'opening_balance.prepare',
    'member.view',
    'share_product.view',
  ]),
  'opening-shares-as-plain-preparer': openingSharesActingAs('accountant', 'shares', [
    'opening_balance.prepare',
  ]),
  'opening-shares-as-approver': openingSharesActingAs('approver', 'sharesPending', [
    'opening_balance.approve',
    'member.view',
  ]),
  // Members' opening deposits and savings (#591, #601): their preparer, and one who reads neither
  // members nor products.
  'opening-deposits-as-preparer': openingDepositsActingAs([
    'member.view',
    'bosa_product.view',
    'savings_product.view',
  ]),
  'opening-deposits-as-plain-preparer': openingDepositsActingAs([]),
  // The loans that ran before (#618): their preparer, and one who reads neither members nor products.
  'opening-loans-as-preparer': openingLoansActingAs(['member.view', 'loan_product.view']),
  'opening-loans-as-plain-preparer': openingLoansActingAs([]),
  // Surplus appropriation, by who acts and where the one appropriation stands.
  'appropriation-draft-as-preparer': appropriationActingAs('accountant', 'draft', [
    'appropriation.prepare',
  ]),
  'appropriation-rejected-as-preparer': appropriationActingAs('accountant', 'rejected', [
    'appropriation.prepare',
  ]),
  'appropriation-no-minimum-as-preparer': appropriationActingAs(
    'accountant',
    'draft',
    ['appropriation.prepare'],
    { noReserveMinimum: true },
  ),
  'appropriation-draft-as-administrator': appropriationActingAs('allRoles', 'draft', [
    'appropriation.prepare',
    'accounting_draft.cancel',
  ]),
  'appropriation-pending-as-preparer': appropriationActingAs('accountant', 'pending', [
    'appropriation.prepare',
  ]),
  'appropriation-pending-as-approver': appropriationActingAs('approver', 'pending', [
    'appropriation.approve',
  ]),
  'appropriation-posted-as-approver': appropriationActingAs('approver', 'posted', [
    'journal.reverse',
  ]),
  'appropriation-posted-as-reader': appropriationActingAs('noAccounting', 'posted', []),
  'appropriation-posted-as-administrator': appropriationActingAs('allRoles', 'posted', [
    'appropriation.prepare',
    'appropriation.approve',
  ]),
  // Completion slice 4: a rate proposer, a rate approver, one person with both, a reader with no
  // other read, and a proposer before the first rate.
  'exchange-rates-as-proposer': exchangeRatesActingAs('accountant', [
    'exchange_rate.view',
    'exchange_rate.propose',
  ]),
  'exchange-rates-as-approver': exchangeRatesActingAs('approver', [
    'exchange_rate.view',
    'exchange_rate.approve',
  ]),
  'exchange-rates-as-both': exchangeRatesActingAs('allRoles', [
    'exchange_rate.view',
    'exchange_rate.propose',
    'exchange_rate.approve',
  ]),
  'exchange-rates-as-reader': exchangeRatesActingAs('noAccounting', ['exchange_rate.view'], {
    reads: false,
  }),
  // Completion slice 5: someone who may run a revaluation, a reader, a missing closing rate, and no
  // account for the gain or loss.
  'fx-revaluation-as-runner': fxRevaluationActingAs(['fx_revaluation.view', 'fx_revaluation.run']),
  'fx-revaluation-as-reader': fxRevaluationActingAs(['fx_revaluation.view']),
  'fx-revaluation-missing-rate': fxRevaluationActingAs(
    ['fx_revaluation.view', 'fx_revaluation.run'],
    { rates: false },
  ),
  'fx-revaluation-no-account': fxRevaluationActingAs(
    ['fx_revaluation.view', 'fx_revaluation.run'],
    { account: false },
  ),
  'balance-watch-as-approver': balanceWatchActingAs([
    'balance_watch_threshold.propose',
    'balance_watch_threshold.approve',
  ]),
  'balance-watch-as-reader': balanceWatchActingAs([]),
  'classification-as-accountant': classificationActingAs('accountant'),
  'classification-as-approver': classificationActingAs('approver', ['CASH_FLOW', 'RETURN_LINE']),
  'accounting-as-report-exporter': () =>
    withBaselineGrants(accountingActingAs('controller')(), ['accounting_report.export']),
  'exchange-rates-empty': exchangeRatesActingAs(
    'accountant',
    ['exchange_rate.view', 'exchange_rate.propose'],
    { empty: true, reads: false },
  ),
  // Tolerances: the same people, and an accountant whose journals are checked against a rate that is
  // too far off, or against none.
  'rate-tolerances-as-proposer': tolerancesActingAs('accountant', [
    'exchange_rate_tolerance.propose',
  ]),
  'rate-tolerances-as-approver': tolerancesActingAs('approver', [
    'exchange_rate_tolerance.approve',
  ]),
  'rate-tolerances-as-both': tolerancesActingAs('allRoles', [
    'exchange_rate_tolerance.propose',
    'exchange_rate_tolerance.approve',
  ]),
  'rate-tolerances-empty': tolerancesActingAs(
    'allRoles',
    ['exchange_rate_tolerance.propose', 'exchange_rate_tolerance.approve'],
    { empty: true },
  ),
  'rate-check-outside': rateCheckedAccountant('135.0000000000', ['exchange_rate.view']),
  'rate-check-missing': rateCheckedAccountant(null, []),
  // Platform drift slice 2a: chart templates.
  'chart-template-as-accountant': chartTemplateActingAs('accountant', ['chart_template.adopt']),
  'chart-template-pending-as-accountant': chartTemplateActingAs(
    'accountant',
    ['chart_template.adopt'],
    { pending: true },
  ),
  'chart-template-as-approver': chartTemplateActingAs('approver', ['chart_template.approve'], {
    pending: true,
  }),
  'chart-template-started': chartTemplateActingAs('accountant', ['chart_template.adopt'], {
    started: true,
  }),
  // Completion slice 7: account mapping sets.
  'accounting-mapping-as-accountant': mappingActingAs('accountant', ['account_mapping.propose']),
  'accounting-mapping-as-approver': mappingActingAs('approver', ['account_mapping.approve']),
  'accounting-mapping-as-all-roles': mappingActingAs('allRoles', [
    'account_mapping.propose',
    'account_mapping.approve',
  ]),
  // Reads the sets and not the chart: the accounts show as short ids.
  'accounting-mapping-reader': mappingActingAs('noAccounting', []),
  'accounting-mapping-branch-reader': branchReaderOf('account_mapping.view'),
  // Completion slice 7: posting rules.
  'accounting-rules-as-accountant': ruleActingAs('accountant', RULE_MAKER_CODES),
  'accounting-rules-as-approver': ruleActingAs('approver', ['posting_rule.approve']),
  'accounting-rules-as-all-roles': ruleActingAs('allRoles', [
    ...RULE_MAKER_CODES,
    'posting_rule.approve',
  ]),
  'accounting-rules-reader': () =>
    withBaselineGrants(accountingActingAs('noAccounting')(), ['posting_rule.view']),
  'accounting-rules-branch-reader': branchReaderOf('posting_rule.view'),
} satisfies Record<string, () => RunState>;

/** Single source of truth for scenario names — `e2e/support/auth.ts` imports this as a type. */
export type ScenarioName = keyof typeof BUILDERS;

export const SCENARIOS: readonly string[] = Object.keys(BUILDERS);

export function seedScenario(name: string): RunState {
  // `BUILDERS` keeps its literal key type (via `satisfies` above) so `ScenarioName` is precise;
  // indexing it by an arbitrary runtime `string` needs the wider, explicitly-indexed view below
  // (`noUncheckedIndexedAccess` still leaves `build` as `(() => RunState) | undefined`).
  const byName: Readonly<Record<string, () => RunState>> = BUILDERS;
  const build = byName[name];
  if (!build) {
    throw new Error(`Unknown fake API scenario "${name}".`);
  }
  const state = build();
  numberSeededStaff(state.memberships);
  return state;
}
