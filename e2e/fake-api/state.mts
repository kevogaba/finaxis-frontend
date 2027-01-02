import { ProblemError } from './http.mts';
import type { FakeLoanTerms } from './loan-terms.mts';
import type { FakeRegulatoryBinding } from './routes/regulatory-bindings.mts';
import type { FakePackVersion } from './routes/regulatory-packs.mts';
import { seedScenario, SCENARIOS } from './scenarios.mts';

export interface FakeOrganisation {
  id: string;
  code: string;
  displayName: string;
  countryCode: string;
  baseCurrencyCode: string;
  timezone: string;
  status: string;
  bootstrapStatus: string | null;
  bootstrapFailureCode: string | null;
  createdAt: string;
  updatedAt: string;
  /** `requested_by` and `submitted_by` (BG-08); the maker-checker refuses both (contract §E.2). */
  createdBy?: string;
  submittedBy?: string;
  /** `legal_name`, `registration_number` and `status_reason` (BG-14, BG-01); absent = `null`. */
  legalName?: string | null;
  registrationNumber?: string | null;
  statusReason?: string | null;
  /** The first administrator as drafted (BG-14); absent = none (a SQL-seeded tenant). */
  admin?: FakeTenantAdmin;
  /** `regulatory_pack_code` (ADR 0060 Q5): the pack the institution names; absent = `null`. */
  regulatoryPackCode?: string | null;
  /** Who chose `regulatoryPackCode` (the pending binding's requester): the only person who may change
   * it once one is named (TenantDraftBindingService.proposeForDraft). Absent when no pack is named. */
  packRequestedBy?: string;
}

/** A tenant draft's first administrator, as `admin` on create and amend takes it. */
export interface FakeTenantAdmin {
  email: string;
  username: string;
  displayName: string;
  phoneE164: string | null;
  sendApplicationInvite: boolean;
}

export interface FakeUser {
  id: string;
  username: string;
  email: string;
  displayName: string;
  status: string;
  keycloakSubject: string;
  /** Layer 10: approval answers 200 when the user already has an identity link, else 202 and the
   * user becomes PROVISIONING_IDP (contract §E.3). Absent = linked: existing literals stay valid. */
  identityLinked?: boolean;
  /** BG-10: the account's creation time, as the platform's user directory reports it. Absent = its
   * earliest membership's (or a fixed date when it has none): the fake seeds no account times. */
  createdAt?: string;
  /** `phone_e164` (BG-17): absent = `null`, no phone recorded. Platform-only personal data. */
  phoneE164?: string | null;
  /** `last_login_at` (BG-10): absent = `null`, the account never signed in. Platform-only. */
  lastLoginAt?: string;
}

/** A membership's identity-provisioning dispatch (platform #274's `identity_dispatch_log` row for
 * its current life), from which its `invitation` is derived (BG-11). */
export interface FakeDispatch {
  /** PENDING (queued), RUNNING, FAILED or SUCCEEDED. */
  status: string;
  /** Provisioning attempts plus resends. */
  attempts: number;
  /** `<CODE>:<ExceptionClass>` once an attempt failed; kept when it is requeued. */
  lastError: string | null;
  updatedAt: string;
}

export interface FakeMembership {
  id: string;
  organisationId: string;
  userId: string;
  status: string;
  type: string;
  primaryBranchId: string | null;
  createdAt: string;
  updatedAt: string;
  /** The membership's `created_by`, its inviter (BG-08); absent = the system. */
  invitedBy?: string;
  /** Its identity-provisioning dispatch (BG-11); absent = none recorded. */
  dispatch?: FakeDispatch;
  /** `staff_number` (BG-17, ADR 0040): taken at the first activation and kept for life; absent =
   * `null`, never activated. */
  staffNumber?: number;
}

export interface FakeBranch {
  id: string;
  organisationId: string;
  code: string;
  name: string;
  type: string;
  status: string;
  timezone: string;
  parentBranchId: string | null;
  statusReason: string | null;
  createdAt: string;
  updatedAt: string;
  /** `created_by` and the latest submitter, `submitted_by` (BG-08); absent = the system. */
  draftedBy?: string;
  submittedBy?: string;
  /** The business dates of the first activation and of closure (BG-13); absent = `null`. */
  openedOn?: string;
  closedOn?: string;
  /** The stored address, a flat map of strings (BG-13); absent = `{}`. */
  address?: Record<string, string>;
}

export interface FakeBranchAssignment {
  id: string;
  organisationId: string;
  userId: string;
  branchId: string;
  type: string;
  status: string;
  /** `assigned_at` (BG-09), which the list sorts by, newest first. */
  assignedAt: string;
  /** Set by a revoke, whose answer is the detail shape (`BranchAssignmentDetailResponse`). */
  revokedAt?: string;
  revokedBy?: string;
}

export interface FakeRole {
  id: string;
  organisationId: string;
  code: string;
  name: string;
  description: string | null;
  systemRole: boolean;
  status: string;
  permissions: string[];
  createdAt: string;
  updatedAt: string;
  /** Layer 09: when each code was granted at runtime; a seeded code reads as granted at
   * `createdAt`. Optional, so existing `FakeRole` literals (07b's access spec) stay valid. */
  grantedAt?: Record<string, string>;
}

export interface FakeRoleAssignment {
  id: string;
  organisationId: string;
  userId: string;
  roleId: string;
  scopeType: 'TENANT' | 'BRANCH';
  branchId: string | null;
  status: string;
}

export interface FakeBusinessDate {
  organisationId: string;
  date: string;
  status: 'OPEN' | 'CLOSING' | 'CLOSED';
  /** Inputs of the readiness checks; absent means every check passes (platform `5f7daa3`). */
  readiness?: {
    pendingJournals: number;
    draftJournals: number;
    reconciliationBreaks: number;
    toleranceMatches: number;
    /** `null` passes; otherwise the next business date's period is not open. */
    nextPeriodBlocked: boolean;
    /** How many of what a payments check counts, by its code (platform #582). Missing statements and
     * what is past its last day are counted from the state instead. */
    payments?: Record<string, number>;
  };
}

/** A request to end a day although some checks fail (platform #582, V124). */
export interface FakeDayOverride {
  id: string;
  organisationId: string;
  /** dd-MM-yyyy, as the business date is kept. */
  date: string;
  failedChecks: string[];
  status: 'PENDING' | 'APPROVED' | 'USED' | 'REJECTED' | 'WITHDRAWN';
  reason: string;
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  usedAt: string | null;
}

/** Why something stayed open when a day ended (platform #582, V124). */
export interface FakeCarried {
  id: string;
  organisationId: string;
  /** dd-MM-yyyy. */
  date: string;
  subject: 'settlement_account_id' | 'suspense_item_id' | 'reconciliation_exception_id';
  subjectId: string;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface FakeBusinessDateEvent {
  organisationId: string;
  eventType: string;
  fromStatus: string | null;
  toStatus: string;
  fromDate: string | null;
  toDate: string;
  actorUserId: string | null;
  reason: string | null;
  occurredAt: string;
}

export interface FakeAuditEvent {
  id: string;
  organisationId: string;
  occurredAt: string;
  actorUserId: string | null;
  /** The user the event is about (`subject_user_id`); null for rows older than BG-16. */
  subjectUserId?: string | null;
  actorType: 'USER' | 'SYSTEM';
  branchId: string | null;
  entityType: string;
  entityId: string | null;
  action: string;
  outcome: string;
  severity: string;
  reason: string | null;
  beforeJson: string | null;
  afterJson: string | null;
  metadataJson: string;
}

/** One changed column of a configuration write (`configuration_change`, platform #504). */
export interface FakeConfigurationChange {
  id: string;
  organisationId: string;
  occurredAt: string;
  actorType: 'USER' | 'SYSTEM';
  actorUserId: string | null;
  approvedBy: string | null;
  branchId: string | null;
  module: string;
  entityType: string;
  entityId: string;
  tableAffected: string;
  columnAffected: string;
  changeKind: 'ADD' | 'MODIFY' | 'DELETE';
  /** JSON text; null where the change kind has no such side. */
  oldValueJson: string | null;
  newValueJson: string | null;
  valueMasked: boolean;
  requestId: string | null;
}

/** `gl_account_mapping_set` (V69) with its accounts by role. */
export interface FakeMappingSet {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: string;
  statusReason: string | null;
  createdBy: string;
  submittedBy: string | null;
  submittedAt: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  retiredBy: string | null;
  retiredAt: string | null;
  rowVersion: number;
  mappings: Record<string, string>;
}

/** `chart_template_adoption` (V73). */
export interface FakeAdoption {
  id: string;
  templateId: string;
  languageCode: string;
  status: string;
  accountCount: number | null;
  statusReason: string | null;
  createdBy: string;
  createdAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
}

/** `posting_rule` (V8). */
export interface FakePostingRule {
  id: string;
  code: string;
  name: string;
  description: string | null;
  eventCode: string;
  productClass: string | null;
  currencyCode: string | null;
}

/** `posting_rule_leg` (V8, V55, V57, V69). */
export interface FakeRuleLeg {
  side: 'DEBIT' | 'CREDIT' | null;
  accountId: string | null;
  accountRole: string | null;
  amountSource: string | null;
  percentage: string;
  isResidual: boolean;
  isRounding: boolean;
  settlesAtCarrying: boolean;
  narrative: string | null;
}

/** `posting_rule_version` (V8). Dates are ISO; the people never reach the wire. */
export interface FakeRuleVersion {
  id: string;
  ruleId: string;
  number: number;
  status: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  description: string | null;
  statusReason: string | null;
  rowVersion: number;
  createdBy: string;
  submittedBy: string | null;
  approvedBy: string | null;
  legs: FakeRuleLeg[];
}

/** A chart-of-accounts row (contract §B.3). Enum fields are the wire strings. */
export interface FakeGlAccount {
  id: string;
  code: string;
  name: string;
  accountClass: string;
  usage: string;
  status: string;
  parentAccountId: string | null;
  description: string | null;
  isContraAccount: boolean;
  manualPostingAllowed: boolean;
  isControlAccount: boolean;
  controlSubledgerKind: string | null;
  currencyCode: string;
  designation: string | null;
  balanceWatch: string | null;
  isMonetary: boolean;
  statusReason: string | null;
  rowVersion: number;
  /** The author (`created_by`), the latest submitter and the approver; absent = none recorded. */
  createdBy?: string;
  submittedBy?: string;
  approvedBy?: string;
  createdAt: string;
  updatedAt: string;
}

/** A manual journal's line (contract D.3, D.4). Amounts and rates are decimal strings as sent; a
 * functional-currency line carries rate `"1"` and its own amount. */
export interface FakeManualJournalLine {
  accountId: string;
  side: string;
  amount: string;
  currencyCode: string;
  narrative: string | null;
  functionalPerUnitRate: string | null;
  functionalAmount: string | null;
  /** Absent on a seeded line, which reads as `false`. */
  settlesAtCarrying?: boolean;
}

/** A manual journal (contract D.4). Dates are ISO here; the wire is `dd-MM-yyyy`. `createdBy` and
 * `submittedBy` are fake-only (the wire carries neither), the latter only once it was submitted. */
export interface FakeManualJournal {
  id: string;
  status: string;
  title: string;
  narrative: string;
  externalReference: string | null;
  branchId: string | null;
  transactionDate: string | null;
  valueDate: string | null;
  postingDate: string | null;
  statusReason: string | null;
  journalEntryId: string | null;
  /** The entry number a posting issued (decimal string); fake-only until the approval answers it. */
  entryNumber?: string;
  rowVersion: number;
  lines: FakeManualJournalLine[];
  createdBy: string;
  submittedBy?: string;
  createdAt: string;
  updatedAt: string;
}

/** A revision of a manual journal (contract D.4): the state a successful amend replaced. */
export interface FakeManualJournalRevision {
  journalId: string;
  revisionNumber: number;
  replacedRowVersion: number;
  title: string;
  narrative: string;
  externalReference: string | null;
  branchId: string | null;
  transactionDate: string | null;
  valueDate: string | null;
  postingDate: string | null;
  lines: FakeManualJournalLine[];
  amendedBy: string;
  amendedAt: string;
}

/** A posted journal's line (contract E.3). Amounts and rates are decimal strings at storage scale
 * (`NUMERIC(23,6)`, contract A.4); a functional-currency line carries rate `"1"`. */
export interface FakeJournalLine {
  accountId: string;
  side: string;
  amount: string;
  currencyCode: string;
  functionalAmount: string;
  functionalPerUnitRate: string;
  narrative: string | null;
  subledgerReference: string | null;
  sourceModule: string;
}

/** The posting request a journal was posted from (contract E.3, allow-listed). `requestedPostingDate`
 * is the ISO date a reversal's caller gave (null when absent); fake-only, never on the wire. */
export interface FakePostingRequest {
  id: string;
  sourceModule: string;
  sourceEntityType: string;
  sourceEntityId: string;
  sourceReference: string;
  eventCode: string;
  postingRuleVersionId: string | null;
  correctsPostingRequestId: string | null;
  requestedPostingDate: string | null;
}

/** A posted journal (contract E.3). Dates are ISO here; the wire is `dd-MM-yyyy`. */
export interface FakeJournalEntry {
  id: string;
  entryNumber: string;
  entryType: string;
  branchId: string | null;
  fiscalPeriodId: string;
  postingDate: string;
  businessDate: string;
  currencyCode: string;
  functionalCurrencyCode: string;
  narrative: string | null;
  reversesJournalEntryId: string | null;
  postedAt: string;
  postedBy: string;
  preparedBy: string | null;
  lines: FakeJournalLine[];
  request: FakePostingRequest;
}

/** One line of an opening batch. Amounts and rates are decimal strings at storage scale. */
export interface FakeOpeningLine {
  /** Null is the head office. */
  branchId: string | null;
  accountId: string;
  currency: string;
  side: string;
  amount: string;
  exchangeRate: string;
  functionalAmount: string;
  subledgerItemCount: number | null;
}

/** An opening-balance batch (completion contract, section 4). `openingDate` is ISO here. */
export interface FakeOpeningBatch {
  id: string;
  openingDate: string;
  description: string | null;
  status: string;
  statusReason: string | null;
  createdBy: string;
  submittedBy: string | null;
  submittedAt: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  postingRequestId: string | null;
  reversedBy: string | null;
  reversedAt: string | null;
  reversalPostingRequestId: string | null;
  rowVersion: number;
  lines: FakeOpeningLine[];
}

/** A surplus appropriation (`SurplusAppropriationController`). Dates are ISO here. */
export interface FakeAppropriation {
  id: string;
  yearEndDate: string;
  agmDate: string;
  postingDate: string;
  surplusSource: string;
  netSurplus: string;
  minimumPercent: string | null;
  narrative: string | null;
  status: string;
  statusReason: string | null;
  createdBy: string;
  submittedBy: string | null;
  submittedAt: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  postingRequestId: string | null;
  reversedBy: string | null;
  reversedAt: string | null;
  reversalPostingRequestId: string | null;
  rowVersion: number;
  lines: { kind: string; accountId: string; amount: string }[];
}

/** A fiscal year (contract C.3). Dates are ISO `yyyy-MM-dd` here; the wire is `dd-MM-yyyy`. */
export interface FakeFiscalYear {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
}

/** A fiscal period (contract C.3). `lastClosedBy` is fake-only: the person who last closed it. */
export interface FakeFiscalPeriod {
  id: string;
  fiscalYearId: string;
  number: number;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  lastClosedBy?: string;
}

/** A close request (contract C.3). Datetimes are kept as the instant text the wire carries. */
export interface FakeCloseRequest {
  id: string;
  fiscalPeriodId: string;
  status: string;
  closeBeforePeriodEnd: boolean;
  requestReason: string;
  requestedBy: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionReason: string | null;
  rowVersion: number;
}

/** The close evidence of a period's latest close (contract C.3). Dates are ISO. */
export interface FakeCloseEvidence {
  periodStart: string;
  periodEnd: string;
  businessDate: string;
  debitTotal: string;
  creditTotal: string;
  accountsMoved: number;
  periodEndOverridden: boolean;
  accountsRevalued: number;
}

/** A request to suspend a member, lift a suspension or reactivate (`member_status_request`). */
export interface FakeStatusRequest {
  id: string;
  memberId: string;
  kind: 'SUSPEND' | 'LIFT' | 'REACTIVATE';
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  reason: string;
  requestedBy: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionReason?: string | null;
  rowVersion: number;
}

interface FakeExitWithdrawal {
  requestedBy: string;
  requestedAt: string;
  reason: string;
}

/** A member's exit (`member_exit`). Its dates are ISO. */
export interface FakeMemberExit {
  id: string;
  memberId: string;
  kind: 'VOLUNTARY' | 'DECEASED' | 'EXPELLED';
  status: 'REQUESTED' | 'WITHDRAWN' | 'COMPLETED';
  noticeGivenOn: string;
  effectiveOn: string;
  previousStatus: FakeMember['status'];
  /** Why the deposits module holds it, and the last day to pay the deposits back (#600). */
  depositReasons?: string[];
  /** Why the lending module holds it (#616). */
  loanReasons?: string[];
  refundDueOn?: string;
  deathRecordId?: string;
  signedFormId?: string;
  resolutionReference?: string;
  /** Who stated the resolution, which the wire never says. */
  resolutionBy?: string;
  /** The cancellation that waits, or the one that ended the exit. */
  withdrawal?: FakeExitWithdrawal;
  /** Cancellations that went nowhere, the oldest first. */
  dropped?: (FakeExitWithdrawal & {
    outcome: 'REJECTED' | 'TAKEN_BACK';
    decidedBy: string;
    decidedAt: string;
    rejectionReason: string | null;
  })[];
  requestedBy: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  rowVersion: number;
}

export interface FakeImportFinding {
  /** 0 is the file itself. */
  line: number;
  severity: 'ERROR' | 'WARNING';
  code: string;
  column: string | null;
}

/** A file of members from an older system (`member_import_batch`, #549). */
export interface FakeMemberImport {
  id: string;
  organisationId: string;
  status:
    | 'VALIDATING'
    | 'INVALID'
    | 'PENDING'
    | 'APPROVED'
    | 'REJECTED'
    | 'WITHDRAWN'
    | 'APPLIED'
    | 'FAILED';
  rowCount: number;
  memberCount: number;
  highestNumber: number | null;
  /** The errors first, then by line. */
  findings: FakeImportFinding[];
  /** The file, until it is destroyed. */
  content?: string;
  proposedBy: string;
  proposedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionReason?: string;
  appliedAt?: string;
  failureCode?: string;
  rowVersion: number;
}

/** A request to turn a second-person check off (`maker_checker_switch_request`, ADR 0066). */
export interface FakeSwitchRequest {
  id: string;
  organisationId: string;
  /** The setting's key. */
  setting: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  reason: string;
  requestedBy: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionReason?: string | null;
  /** Whoever asked may no longer turn checks off, so an approval is refused. */
  requesterLostPermission?: boolean;
}

export interface FakeTenantSetting {
  organisationId: string;
  key: string;
  value: string;
  valueType: string;
  sensitive: boolean;
}

/** One isolated backend per bearer token (`e2e.<scenario>.<run>`). Later layers add collections. */
/** An authority limit as the fake stores it (#508). Dates are ISO; the route renders the wire. */
export interface FakeAuthorityLimit {
  id: string;
  organisationId: string;
  subjectType: 'ROLE' | 'USER';
  roleId: string | null;
  userId: string | null;
  operationClass:
    | 'JOURNAL_APPROVE'
    | 'JOURNAL_REVERSE'
    | 'CASH_TRANSFER'
    | 'TELLER_RECEIPT'
    | 'TELLER_PAYOUT'
    | 'LOAN_APPROVE'
    | 'LOAN_WAIVE';
  currencyCode: string;
  /** The stored amount at the platform's scale of six decimals. */
  maxAmount: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'SUPERSEDED';
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  rowVersion: number;
}

/** A message's text (platform V80, #536). The platform's own are seeded by the route. */
export interface FakeMessageTemplate {
  id: string;
  /** `null` for the platform's. */
  organisationId: string | null;
  eventCode: string;
  channel: 'SMS' | 'EMAIL';
  language: string;
  subject: string | null;
  body: string;
  active: boolean;
  updatedAt: string;
  rowVersion: number;
}

/** A by-law version (platform V77, #534). Dates are ISO here and `dd-MM-yyyy` on the wire. */
/** `deposit_product` (V126), of either family: only member deposits (BOSA) have the first type. */
export type FakeDepositProductType =
  'MEMBER_DEPOSIT' | 'ORDINARY' | 'TARGET' | 'CHILDREN' | 'HOLIDAY' | 'FIXED' | 'CALL';
export interface FakeDepositProduct {
  id: string;
  organisationId: string;
  code: string;
  name: string;
  productType: FakeDepositProductType;
  currencyCode: string;
  createdAt: string;
}

/** `deposit_product_version` (V126). Dates are ISO here and `dd-MM-yyyy` on the wire. */
export interface FakeDepositProductVersion {
  id: string;
  productId: string;
  versionNumber: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'SUPERSEDED';
  effectiveTo: string | null;
  terms: {
    effectiveFrom: string;
    dayCount: 'ACTUAL_365' | 'ACTUAL_360' | 'ACTUAL_ACTUAL';
    mappingSetId: string;
    minimumInterestBalance: string;
    interestPayment: 'NONE' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY' | 'AT_MATURITY';
    rateTiers: { from: string; rate: string }[];
    tierMethod: 'WHOLE' | 'SLICE' | null;
    minimumBalance: string;
    withdrawalLimitCount: number | null;
    withdrawalsFrom: number | null;
    withdrawalsTo: number | null;
    charges: Record<'withdrawal' | 'monthly' | 'belowMinimum', string | null> | null;
    dormancyMonths: number | null;
    termMonthsMin: number | null;
    termMonthsMax: number | null;
    callNoticeDays: number | null;
    earlyInterestPercent: string | null;
  };
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  rowVersion: number;
}

/** `loan_product` (V139). */
export interface FakeLoanProduct {
  id: string;
  organisationId: string;
  code: string;
  name: string;
  currencyCode: string;
}

/** The proposal and decision of a lending set-up act (V138, V139). */
export interface FakeLendingDecision {
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'SUPERSEDED';
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
}

/** `loan_product_version` and its `loan_charge` rows (V139). Its own dates are ISO. */
export interface FakeLoanProductVersion {
  id: string;
  productId: string;
  versionNumber: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  terms: FakeLoanTerms;
  decision: FakeLendingDecision;
  rowVersion: number;
}

/** `approval_policy` and its `approval_policy_stage` rows (V138), the stages as the wire holds them. */
export interface FakeLoanPolicy {
  id: string;
  organisationId: string;
  code: string;
  name: string;
  versionNumber: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  currencyCode: string;
  stages: {
    sequence: number;
    stage_type: 'RECOMMENDATION' | 'APPROVAL' | 'COMMITTEE' | 'BOARD';
    band_from: string;
    band_to: string | null;
    flags: string[];
    scope: 'BRANCH' | 'TENANT';
    quorum: number;
    rejection_rule: string;
    may_override_appraisal: boolean;
  }[];
  decision: FakeLendingDecision;
  rowVersion: number;
}

export interface FakeLoanPlanLine {
  number: number;
  /** ISO, as every date here. */
  periodFrom: string;
  dueOn: string;
  principal: string;
  interest: string;
  fees: string;
}

/** `loan_account` with its schedules, payouts and changes (V141, V142, V146). What is owed of the loan,
 * fees and penalties is the sum of its movements; interest is earned by the day, so it is worked out. */
export interface FakeLoan {
  id: string;
  organisationId: string;
  loanNumber: string;
  memberId: string;
  branchId: string;
  /** `null` for one the opening balances brought in. */
  applicationId: string | null;
  productId: string;
  versionId: string;
  annualRate: string;
  lent: string;
  replacesLoanId: string | null;
  status: 'ACTIVE' | 'CLOSED' | 'CANCELLED';
  paidOutOn: string;
  closedOn: string | null;
  /** The number of the plan in use; `plans[plan - 1]` are its lines. */
  plan: number;
  plans: FakeLoanPlanLine[][];
  /** How many instalments of the plan in use are paid. */
  paid: number;
  /** Interest of the unpaid instalments of that plan that was waived. */
  interestWaived?: number;
  payouts: {
    id: string;
    amount: string;
    keptBack: string;
    cleared: string;
    channel: 'SAVINGS' | 'BANK' | 'MOBILE_MONEY' | 'CHEQUE' | null;
    depositAccountId: string | null;
    payoutId: string | null;
    paidBy: string;
    returnedOn: string | null;
    createdAt: string;
  }[];
  changes?: {
    id: string;
    kind: 'RESCHEDULE' | 'RESTRUCTURE';
    applicationId: string;
    fromPlan: number;
    toPlan: number;
    daysLateBefore: number;
    capitalisedMovementId: string | null;
    appliedOn: string;
    appliedBy: string;
  }[];
  /** What an employer paid instead of what it was asked for, by month. */
  deductions?: {
    period: string;
    employerId: string;
    kind: 'SHORT' | 'EXCESS' | 'STOPPED' | 'LEFT_EMPLOYMENT';
    expected: string;
    credited: string;
  }[];
}

/** One step of an application's route and what was decided at it (`loan_application_stage`, `loan_decision`). */
export interface FakeLoanStage {
  id: string;
  round: number;
  sequence: number;
  type:
    | 'EMPLOYER_CONFIRMATION'
    | 'APPRAISAL'
    | 'SECURITY_CONFIRMATION'
    | 'RECOMMENDATION'
    | 'APPROVAL'
    | 'COMMITTEE'
    | 'BOARD';
  quorum: number;
  status: 'WAITING' | 'OPEN' | 'PASSED' | 'REJECTED' | 'RETURNED' | 'SKIPPED';
  openedAt: string | null;
  closedAt: string | null;
  decisions: {
    decided_by: string;
    decided_at: string;
    outcome: 'CONFIRM' | 'RECOMMEND' | 'APPROVE' | 'REJECT' | 'RETURN';
    amount: string;
    overridden_rules: string[];
    reason: string | null;
  }[];
}

/** `loan_application` with its stages and files (V140). Its dates are ISO. */
export interface FakeLoanApplication {
  id: string;
  organisationId: string;
  number: number;
  kind: 'NEW' | 'TOP_UP' | 'REFINANCE' | 'RESCHEDULE' | 'RESTRUCTURE';
  changesLoanId: string | null;
  memberId: string;
  branchId: string;
  productId: string;
  versionId: string;
  amount: string;
  instalments: number;
  purpose: string | null;
  sector: string | null;
  insider: boolean | null;
  consent: boolean | null;
  /** As the wire holds them; `null` while nothing was stated. */
  finances: {
    marital_status: string | null;
    dependants: number | null;
    monthly_income: string | null;
    monthly_deductions: string | null;
    monthly_expenses: string | null;
    assets_value: string | null;
    other_loans: { lender: string; outstanding: string; monthly_instalment: string }[] | null;
  } | null;
  status:
    | 'DRAFT'
    | 'IN_REVIEW'
    | 'OFFERED'
    | 'ACCEPTED'
    | 'DISBURSED'
    | 'REJECTED'
    | 'WITHDRAWN'
    | 'EXPIRED';
  statusReason: string | null;
  round: number;
  flags: string[];
  capturedBy: string;
  capturedAt: string;
  submittedBy: string | null;
  submittedOn: string | null;
  decideBy: string | null;
  approvedAmount: string | null;
  decidedOn: string | null;
  refusalCode: string | null;
  offerExpiresOn: string | null;
  acceptedAt: string | null;
  acceptedBy?: string;
  /** The members who signed for it, when it isn't an individual. */
  signedBy?: string[];
  stages: FakeLoanStage[];
  documents: {
    id: string;
    type: string;
    contentType: string;
    /** Base 64. */
    content: string;
    addedBy: string;
    addedAt: string;
  }[];
  rowVersion: number;
}

/** `loan_movement` (V141), signed: what it did to each part of the debt. */
export interface FakeLoanMovement {
  id: string;
  loanId: string;
  type:
    | 'DISBURSEMENT'
    | 'CHARGE'
    | 'REPAYMENT'
    | 'FEE'
    | 'PENALTY'
    | 'WAIVER'
    | 'ARREARS_CAPITALISED'
    | 'OPENING'
    | 'REVERSAL';
  valueDate: string;
  parts: { principal: string; interest: string; fees: string; penalty: string };
  paidFrom: 'RECEIPT' | 'DEPOSITS' | 'SHARES' | 'NEW_LOAN' | null;
  reversesMovementId: string | null;
}

/** `loan_adjustment` (V145): what somebody asks not to collect of a loan, and its decision. */
export interface FakeLoanWaiver {
  id: string;
  loanId: string;
  kind: 'PENALTY_WAIVER' | 'INTEREST_WAIVER' | 'FEE_WAIVER';
  amount: string;
  reason: string;
  decision: FakeLendingDecision;
  movementId: string | null;
  rowVersion: number;
}

/** `loan_insider` (V138). An end is asked by one person and agreed to by another. */
export interface FakeLoanInsider {
  id: string;
  organisationId: string;
  memberId: string;
  capacity: 'BOARD' | 'COMMITTEE' | 'MANAGER' | 'EMPLOYEE' | 'RELATED';
  relatedToMemberId: string | null;
  relationship: string | null;
  userId: string | null;
  effectiveFrom: string;
  end: {
    endsOn: string;
    proposedBy: string;
    proposedAt: string;
    agreedBy: string | null;
    agreedAt: string | null;
  } | null;
  decision: FakeLendingDecision;
  rowVersion: number;
}

/** `core_capital_figure` (V138). */
export interface FakeCoreCapital {
  id: string;
  organisationId: string;
  asOf: string;
  amount: string;
  currencyCode: string;
  sourceNote: string;
  decision: FakeLendingDecision;
  rowVersion: number;
}

/** `share_product` (V101). */
export interface FakeShareProduct {
  id: string;
  organisationId: string;
  code: string;
  name: string;
  shareClass: 'COMPULSORY' | 'VOLUNTARY';
  currencyCode: string;
  createdAt: string;
}

/** `share_opening_line` (V104) with the account it opens: what a member had paid by the opening. */
export interface FakeShareOpeningLine {
  batchId: string;
  accountId: string;
  accountNumber: string;
  memberId: string;
  productId: string;
  branchId: string;
  /** At storage scale. */
  amount: string;
  /** ISO. */
  firstPaidOn: string | null;
}

/** `deposit_opening_line` (V129), of either family: what only the other has is `null`. */
export interface FakeDepositOpeningLine {
  batchId: string;
  memberId: string;
  productId: string;
  branchId: string;
  /** Money is at storage scale, days are ISO. */
  amount: string;
  monthlyAmount: string | null;
  oldAccountNumber: string | null;
  lastActivityOn: string | null;
  accruedInterest: string | null;
  term: {
    ratePercent: string;
    placedOn: string;
    maturesOn: string | null;
    instruction: string | null;
  } | null;
}

/** `loan_opening_line` (V148). Money is at storage scale, days are ISO. */
export interface FakeLoanOpeningLine {
  batchId: string;
  memberId: string;
  productId: string;
  branchId: string;
  oldLoanNumber: string;
  paidOutOn: string;
  originalPrincipal: string;
  principal: string;
  accruedInterest: string;
  fees: string;
  penalties: string;
  principalOverdue: string;
  interestOverdue: string;
  overdueSince: string | null;
  annualRate: string;
  instalmentsLeft: number;
  nextDueOn: string | null;
  timesRestructured: number;
  pledgedAmount: string;
}

/** `share_account` (V102). What was paid is the sum of its movements. */
/** A row of `GET /share-buildup-arrears`. */
export interface FakeShareArrears {
  memberId: string;
  milestone: 'INITIAL' | 'FULL';
  /** ISO. */
  dueOn: string;
  required: string;
  paid: string;
}

export interface FakeShareAccount {
  id: string;
  organisationId: string;
  accountNumber: string;
  memberId: string;
  productId: string;
  branchId: string;
  /** ISO. */
  openedOn: string;
  closedOn: string | null;
  payoutRoute: 'SAVINGS' | 'CASH' | 'REINVEST' | 'PAYABLE' | null;
}

/** `deposit_account` (V127), of either family by its product. */
export interface FakeDepositAccount {
  id: string;
  organisationId: string;
  accountNumber: string;
  memberId: string;
  productId: string;
  branchId: string;
  status: 'OPEN' | 'FROZEN' | 'DORMANT' | 'CLOSED';
  /** ISO, as every date here. */
  openedOn: string;
  closedOn: string | null;
  /** What pledges and legal orders keep in it, with two decimals. */
  heldAmount: string;
  /** Earned and not yet added; always zero for member deposits. */
  accruedInterest: string;
  /** Member deposits only. */
  interestRoute: 'DEPOSITS' | 'SAVINGS' | 'CASH' | 'PAYABLE' | null;
  /** Savings only, as the rest. */
  name: string | null;
  target: { amount: string; on: string } | null;
  child: { name: string; bornOn: string } | null;
  lastMemberActivityOn: string | null;
  dormantSince: string | null;
  termRunning: boolean;
}

/** `deposit_account_request` (V127, V128): an act that a second person approves. */
export interface FakeDepositRequest {
  id: string;
  accountId: string;
  kind: 'FREEZE' | 'UNFREEZE' | 'REACTIVATE' | 'PLACE_HOLD' | 'RELEASE_HOLD' | 'END_TERM';
  /** Both only on a new legal hold. */
  holdAmount: string | null;
  holdReference: string | null;
  holdId: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  reason: string;
  requestedBy: string;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
}

/** `deposit_term` (V133). */
export interface FakeDepositTerm {
  id: string;
  accountId: string;
  status: 'RUNNING' | 'MATURED' | 'ROLLED' | 'ENDED' | 'ENDED_EARLY';
  /** With two decimals, as `forfeited`. */
  principal: string;
  ratePercent: string;
  earlyInterestPercent: string;
  /** Of a fixed deposit; of a call deposit it is `noticeDays`. */
  months: number | null;
  noticeDays: number | null;
  /** ISO, as every date here. */
  placedOn: string;
  maturesOn: string | null;
  calledOn: string | null;
  instruction: 'ROLL_PRINCIPAL' | 'ROLL_ALL' | 'TRANSFER' | 'PAY_OUT' | null;
  transferTo: string | null;
  signedBy: string[];
  endedOn: string | null;
  forfeited: string | null;
}

/** `interest_accrual_run` (V130): one day of one savings product in one branch. */
export interface FakeInterestDay {
  id: string;
  productId: string;
  branchId: string;
  /** ISO, as every date here. */
  accruedOn: string;
  status: 'RUNNING' | 'POSTED' | 'PAYMENT_DUE' | 'PAID';
  accounts: number;
  posted: string;
  notTakenBack: string;
  journalEntryId: string | null;
}

/** `rebate_declaration` (V131): the interest of a year, or the rate for members who leave. */
export interface FakeInterestDeclaration {
  id: string;
  productId: string;
  kind: 'YEAR' | 'INTERIM';
  status:
    | ('DRAFT' | 'PENDING' | 'APPROVED' | 'POSTED' | 'PAYING' | 'PAID')
    | ('REJECTED' | 'WITHDRAWN' | 'REVERSED');
  ratePercent: string;
  /** `null` for a rate for members who leave. */
  year: { id: string; startDate: string; endDate: string } | null;
  /** Set where the surplus pays for it. */
  appropriationId: string | null;
  effectiveFrom: string | null;
  /** The minute, as base64. */
  minute: { contentType: string; content: string } | null;
  /** Fixed by the first payment. */
  taxPercent: string | null;
  declaredBy: string;
  declaredAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  reversedBy: string | null;
  reversedOn: string | null;
  reversalReason: string | null;
  /** How and when each account was paid, by its id. */
  paid: Record<string, { route: string; on: string }>;
}

/** `standing_instruction` and what became of its due dates (V134). */
export interface FakeStandingInstruction {
  id: string;
  accountId: string;
  kind: 'FIXED_AMOUNT' | 'SWEEP_ABOVE';
  /** With two decimals. */
  amount: string;
  target: 'DEPOSIT_ACCOUNT' | 'OBLIGATION' | 'PAYOUT';
  toAccountId: string | null;
  obligation: 'FEE' | 'LOAN' | 'SHARES' | null;
  signedBy: string[];
  frequency: 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
  /** ISO, as every date here. */
  givenOn: string;
  startsOn: string;
  endsOn: string | null;
  nextRunOn: string | null;
  retries: number;
  status: 'ACTIVE' | 'PAUSED' | 'ENDED';
  runs: {
    id: string;
    dueOn: string;
    status: 'RETRYING' | 'DONE' | 'FAILED' | 'NOTHING_DUE';
    attempts: number;
    attemptedOn: string;
    failureCode: string | null;
  }[];
}

/** `deposit_hold` (V128). */
export interface FakeDepositHold {
  id: string;
  accountId: string;
  kind: 'LOAN_COLLATERAL' | 'GUARANTEE_LIEN' | 'UNCLEARED' | 'LEGAL';
  amount: string;
  reference: string;
  status: 'ACTIVE' | 'RELEASED' | 'OFFSET';
  createdAt: string;
  endedAt: string | null;
}

/** `deposit_contribution_plan` (V127), in the order they were stated. */
export interface FakeDepositPlan {
  id: string;
  accountId: string;
  amount: string;
  /** ISO, the first of a month. */
  from: string;
  createdAt: string;
  createdBy: string;
}

/** `deposit_movement` (V127), in the order they were posted. */
export interface FakeDepositMovement {
  id: string;
  accountId: string;
  type:
    | 'CREDIT'
    | 'WITHDRAWAL'
    | 'TRANSFER_IN'
    | 'TRANSFER_OUT'
    | 'INTEREST'
    | 'CHARGE'
    | 'OFFSET'
    | 'REFUND'
    | 'UNCLAIMED'
    | 'OPENING'
    | 'REVERSAL';
  /** Signed, with two decimals: negative when it leaves. */
  amount: string;
  valueDate: string;
  sourceReference: string;
  journalEntryId: string;
  reversesMovementId: string | null;
  createdBy: string | null;
}

/** `unclaimed_asset_case` (V135): savings nobody used for as long as the law allows. */
/** `deposit_refund` (V136): what one person was sent of a leaver's account. */
export interface FakeDepositRefund {
  id: string;
  accountId: string;
  exitId: string;
  /** A nominee of the member who died, `null` for the member. */
  nomineeId: string | null;
  amount: string;
  status: 'SENT' | 'OWED';
  attempt: number;
  createdAt: string;
}

/** `deposit_offset` (V136): a loan to be paid from an account. */
export interface FakeDepositOffset {
  id: string;
  accountId: string;
  loan: string;
  amount: string;
  parts: { principal: string; interest: string; fees: string } | null;
  /** ISO. */
  noticeGivenOn: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  reason: string;
  askedBy: string;
  askedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
}

export interface FakeUnclaimedCase {
  id: string;
  accountId: string;
  /** ISO dates. */
  presumedOn: string;
  memberToldOn: string | null;
  kinToldOn: string | null;
  destination: 'AUTHORITY' | 'SOCIETY_RESERVE';
  noticeDays: number;
  needsMeeting: boolean;
  status:
    | 'OPEN'
    | 'NOTIFIED'
    | 'PENDING'
    | 'REMITTED'
    | 'RESERVED'
    | 'RETURNED'
    | 'RESTORED'
    | 'RECLAIMED';
  minute: { contentType: string; content: string } | null;
  proposedBy: string | null;
  proposedAt: string | null;
  returnReason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  amount: string | null;
  externalReference: string | null;
}

/** `savings_withdrawal` (V132), the newest last. */
export interface FakeSavingsWithdrawal {
  id: string;
  accountId: string;
  amount: string;
  status: 'NOTICE' | 'POSTED' | 'RETURNED' | 'CANCELLED';
  /** ISO dates, both or neither. */
  noticeGivenOn: string | null;
  availableOn: string | null;
  signedBy: string[];
  payoutId: string | null;
  /** The day it was taken from the account. */
  postedOn: string | null;
  requestedBy: string;
  requestedAt: string;
}

/** `share_movement` (V102), in the order they were posted. */
export interface FakeShareMovement {
  id: string;
  accountId: string;
  type:
    | 'CONTRIBUTION'
    | 'TRANSFER_IN'
    | 'TRANSFER_OUT'
    | 'REFUND'
    | 'OFFSET'
    | 'SEIZURE'
    | 'REINVESTMENT'
    | 'OPENING'
    | 'REVERSAL';
  /** Signed, with two decimals: negative when shares leave. */
  amount: string;
  /** ISO. */
  valueDate: string;
  sourceReference: string;
  journalEntryId: string;
  reversesMovementId: string | null;
  reason: string | null;
  createdBy: string | null;
}

/** `share_reversal` (V102): a request to undo a payment, and its decision. */
export interface FakeShareReversal {
  id: string;
  movementId: string;
  accountId: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  reason: string;
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
}

/** `share_transfer` (V103): shares one member asked to give to another. */
export interface FakeShareTransfer {
  id: string;
  fromAccountId: string;
  toMemberId: string;
  toAccountId: string | null;
  amount: string;
  status: FakeShareReversal['status'];
  reason: string;
  minuteReference: string | null;
  /** ISO. */
  committeeMetOn: string | null;
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
}

/** `dividend_declaration` (V106, V108): a dividend on members' shares, its figures worked out when
 * asked. */
export interface FakeDividend {
  id: string;
  appropriationId: string;
  status: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'POSTED' | 'CANCELLED' | 'REVERSED';
  rates: { productId: string; percent: string }[];
  /** Whether the figures are worked out: the read after a change does it. */
  worked: boolean;
  /** Base64. */
  evidence: { contentType: string; content: string } | null;
  regulatorReference: string | null;
  /** Fixed by the approval. */
  taxPercent: string | null;
  returnReason: string | null;
  submittedBy: string | null;
  submittedAt: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  reversedBy: string | null;
  reversedAt: string | null;
  reversalReason: string | null;
  /** The route of each account paid, by its id. */
  paid: Record<string, string>;
  createdBy: string;
  createdAt: string;
}

/** `share_offset` (V105): shares asked to pay a member's loan. */
export interface FakeShareOffset {
  id: string;
  accountId: string;
  kind: 'DEFAULT_SEIZURE' | 'EXIT_NETTING';
  loanReference: string;
  amount: string;
  /** ISO. */
  noticeGivenOn: string;
  approvingOfficers: string[];
  status: FakeShareReversal['status'];
  reason: string;
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
}

/** `share_product_version` (V101): one version of a product's terms, its dates ISO. */
export interface FakeShareProductVersion {
  id: string;
  productId: string;
  versionNumber: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'SUPERSEDED';
  effectiveFrom: string;
  effectiveTo: string | null;
  parValue: string;
  minimumPaid: string;
  transferable: boolean;
  refundRule: string;
  seizableOnDefault: boolean;
  mappingSetId: string;
  regulatorApprovalReference: string | null;
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  rowVersion: number;
}

export interface FakeBylawVersion {
  id: string;
  organisationId: string;
  versionNumber: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'SUPERSEDED';
  effectiveFrom: string;
  effectiveTo: string | null;
  /** The stated values in the platform's canonical wire form; the last six are optional (#551). */
  parameters: {
    entrance_fee: { amount: string; currency: string };
    exit_notice_days: number;
    dormancy_months: number;
    allowed_member_types: string[];
    minimum_share_capital?: { amount: string; currency: string };
    share_buildup_months?: number;
    dividend_basis?: string;
    dividend_eligibility?: string;
    dividend_deducts_share_arrears?: boolean;
    dividend_default_payout_route?: string;
    payment_allocation_priority?: string[];
    excess_money_route?: string;
    cheque_bounce_fee?: { amount: string; currency: string };
    minimum_monthly_deposit?: { amount: string; currency: string };
    deposit_interest_basis?: string;
    deposit_interest_source?: string;
    deposit_interest_default_route?: string;
    withdrawal_notice_above?: { amount: string; currency: string };
    withdrawal_notice_days?: number;
    loan_deposit_multiple?: string;
    loan_minimum_net_pay_percent?: string;
    loan_minimum_membership_months?: number;
    loan_minimum_share_capital?: { amount: string; currency: string };
  };
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  rowVersion: number;
}

/** An employer of the society's members (platform pull request 775, V84). */
export interface FakeEmployer {
  id: string;
  organisationId: string;
  code: string;
  name: string;
  checkOffCode: string | null;
  status: 'PENDING_APPROVAL' | 'ACTIVE' | 'INACTIVE' | 'REJECTED' | 'WITHDRAWN';
  /** Set while a change waits; `proposedStatus` while a deactivation or a reactivation does. */
  proposedName: string | null;
  proposedCheckOffCode: string | null;
  proposedStatus: 'ACTIVE' | 'INACTIVE' | null;
  proposedBy: string;
  /** Null while something waits. */
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  proposalWithdrawn: boolean;
  rowVersion: number;
}

/** `payment-file-profiles` as sent and answered (platform #568, V113): kept in its wire shape. */
export interface FakeFileLayout {
  columns: {
    meaning: string;
    header: string | null;
    position: number | null;
    text: string | null;
  }[];
  delimiter: 'COMMA' | 'SEMICOLON' | 'TAB';
  encoding: 'UTF_8' | 'WINDOWS_1252';
  has_header: boolean;
  skip_lines: number;
  footer_lines: number;
  date_format: string | null;
  decimal_separator: string;
  group_separator: string | null;
  direction: 'TWO_COLUMNS' | 'SIGNED' | 'CODE' | null;
  in_codes: string[];
  out_codes: string[];
  accepted_statuses: string[];
}

export interface FakeFileProfile {
  id: string;
  organisationId: string;
  code: string;
  name: string;
  kind: 'STATEMENT' | 'PAYOUT_BATCH' | 'CHECKOFF_SCHEDULE' | 'CHECKOFF_REMITTANCE';
  format: 'CSV' | 'CAMT_053' | 'MT940';
  /** Null for a published format. */
  layout: FakeFileLayout | null;
  status: 'ACTIVE' | 'RETIRED';
  createdAt: string;
  rowVersion: number;
}

/** A bank account, mobile money float or cheque clearing account (platform #568, V113). */
export interface FakeSettlementAccount {
  /** What the ledger says is on it, `0` when left out. */
  balance?: string;
  id: string;
  organisationId: string;
  code: string;
  name: string;
  kind: 'BANK' | 'MOBILE_MONEY_FLOAT' | 'CHEQUE_CLEARING';
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'CLOSED';
  branchId: string;
  currencyCode: string;
  mappingSetId: string;
  glAccountId: string;
  providerCode: string | null;
  accountNumberMasked: string | null;
  statementProfileId: string | null;
  payoutProfileId: string | null;
  statementExpected: boolean;
  floatMinimum: string | null;
  floatMaximum: string | null;
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  selfApproved: boolean;
  closedBy: string | null;
  closedAt: string | null;
  rowVersion: number;
}

/** A teller's till or a branch's vault (platform #570, V114). */
export interface FakeTill {
  id: string;
  organisationId: string;
  branchId: string;
  code: string;
  name: string;
  kind: 'TILL' | 'VAULT';
  status: 'ACTIVE' | 'CLOSED';
  cashLimit: string | null;
  cashBalance: string;
  rowVersion: number;
}

/** One person's day at a till (platform #570 and #574, V114). */
export interface FakeTillSession {
  id: string;
  tillId: string;
  tellerId: string;
  /** ISO, as `businessDateOf` answers it. */
  businessDate: string;
  status: 'OPEN' | 'BALANCING' | 'CLOSED';
  openingBalance: string;
  openedAt: string;
  expected: string | null;
  counted: string | null;
  denominations: { value: string; count: number }[] | null;
  varianceStatus: 'PENDING' | 'APPROVED' | null;
  varianceReason: string | null;
  varianceDecidedBy: string | null;
  varianceDecidedAt: string | null;
  varianceSelfApproved: boolean;
  varianceJournalId: string | null;
  reopenedBy: string | null;
  reopenedAt: string | null;
  reopenReason: string | null;
  closedAt: string | null;
  rowVersion: number;
}

/** Cash in or out of a till during a day at it, signed (platform #570, V114). */
export interface FakeTillMovement {
  id: string;
  sessionId: string;
  type:
    | 'RECEIPT'
    | 'PAYOUT'
    | 'TRANSFER_IN'
    | 'TRANSFER_OUT'
    | 'OVER'
    | 'SHORT'
    | 'OPENING'
    | 'REVERSAL';
  amount: string;
  origin: {
    type: 'RECEIPT' | 'PAYOUT' | 'CASH_TRANSFER' | 'TREASURY_TRANSFER';
    id: string;
    number: string | null;
    memberId: string | null;
  } | null;
  at: string;
}

/** Money received (platform #573, V117). `parts` is what it paid. */
export interface FakeReceipt {
  id: string;
  organisationId: string;
  number: string;
  channel: 'CASH' | 'BANK' | 'MOBILE_MONEY' | 'CHEQUE' | 'CHECK_OFF' | 'INTERNAL';
  branchId: string;
  accountId: string | null;
  sessionId: string | null;
  memberId: string | null;
  employerId: string | null;
  amount: string;
  /** ISO dates. */
  businessDate: string;
  valueDate: string;
  reference: string;
  payer: string | null;
  status: 'UNCLEARED' | 'ALLOCATED' | 'IN_SUSPENSE' | 'SPLIT' | 'BOUNCED' | 'REVERSED';
  /** Whether the by-laws made the split. */
  byPolicy: boolean;
  recordedBy: string;
  recordedAt: string;
  reversedAt: string | null;
  parts: FakeReceiptPart[];
}
export interface FakeReceiptPart {
  id: string;
  type: 'FEE' | 'LOAN' | 'SHARES' | 'DEPOSIT' | 'HELD';
  reference: string;
  branchId: string;
  amount: string;
  /** What it did to a loan, for undoing it. */
  repaid?: FakeRepayment;
}
/** One repayment of a loan: what it booked, and what of the plan it settled. */
export interface FakeRepayment {
  movementIds: string[];
  instalments: number;
  interestWaived: number;
}

/** An employer's month (platform `checkoff_cycle`, V118). Dates `yyyy-mm-dd`. */
export interface FakeCheckoffCycle {
  id: string;
  organisationId: string;
  employerId: string;
  /** The first day of the month. */
  period: string;
  status: 'OPEN' | 'BUILDING' | 'SCHEDULED' | 'REMITTED' | 'RECONCILED' | 'CLOSED';
  layoutId: string | null;
  asOf: string | null;
  failure: 'NOTHING_EXPECTED' | 'NOT_ENCODABLE' | 'TOO_MANY_MEMBERS' | null;
  schedule: { lineCount: number; excludedCount: number; amount: string; madeAt: string } | null;
  openedBy: string | null;
  openedAt: string;
  closedAt: string | null;
  rowVersion: number;
}

/** What a member should pay to one obligation, or why they are left out (`checkoff_schedule_line`). */
export interface FakeCheckoffLine {
  cycleId: string;
  memberId: string;
  type: FakeObligation['type'] | null;
  reference: string | null;
  amount: string;
  overdue: string;
  exclusion: 'LEFT_EMPLOYER' | 'NOT_ACTIVE' | 'NO_PAYROLL_NUMBER' | null;
  payrollNumber: string | null;
}

/** What an employer says it deducted (platform `checkoff_remittance`, V123). */
export interface FakeRemittance {
  id: string;
  organisationId: string;
  cycleId: string;
  layoutId: string;
  status:
    | 'UPLOADED'
    | 'REFUSED'
    | 'READ'
    | 'PENDING'
    | 'APPROVED'
    | 'CREDITED'
    | 'REJECTED'
    | 'WITHDRAWN';
  findings: { line: number; code: string }[];
  lineCount: number | null;
  amount: string | null;
  receiptId: string | null;
  submittedBy: string | null;
  submittedAt: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  reason: string | null;
  creditedAt: string | null;
  uploadedBy: string;
  uploadedAt: string;
  rowVersion: number;
  digest: string;
  content: string;
}

export interface FakeRemittanceLine {
  id: string;
  remittanceId: string;
  lineNumber: number | null;
  memberId: string | null;
  payrollNumber: string;
  amount: string;
  expected: string;
  unpaid: string;
  variance: 'NONE' | 'SHORT' | 'EXCESS' | 'STOPPED' | 'LEFT_EMPLOYMENT' | 'UNKNOWN';
  receiptId: string | null;
}

/** A statement of a bank account or a float (platform `statement_import`, V115). Dates `yyyy-mm-dd`. */
export interface FakeStatement {
  id: string;
  organisationId: string;
  accountId: string;
  layoutId: string;
  from: string;
  to: string;
  status: 'UPLOADED' | 'PARSED' | 'REFUSED' | 'MATCHED';
  lineCount: number | null;
  newLineCount: number | null;
  closingBalance: string | null;
  findings: { line: number; code: string }[];
  uploadedBy: string | null;
  uploadedAt: string;
  rowVersion: number;
  /** Of the file, which an account takes once. */
  digest?: string;
  /** Until the file is read. */
  content?: string;
}

/** A transaction of one that no earlier file had (`statement_line`). */
export interface FakeStatementLine {
  id: string;
  statementId: string;
  lineNumber: number;
  bookedOn: string;
  direction: 'IN' | 'OUT';
  amount: string;
  reference: string | null;
  details: string | null;
  counterparty: string | null;
  memberNumber: string | null;
  result: 'UNMATCHED' | 'MATCHED' | 'CREATED_RECEIPT' | 'EXPLAINED' | 'IGNORED';
  /** The record it shows, once somebody said so. */
  shows?: FakeReconciled;
  /** What it was for is recorded by now: matching again finds it. */
  recordedSince?: true;
}

/** What a statement and the books don't agree on (platform `reconciliation_exception`, V121). */
export interface FakeDifference {
  id: string;
  organisationId: string;
  problem:
    | 'UNEXPLAINED_IN'
    | 'UNEXPLAINED_OUT'
    | 'AMOUNT_DIFFERS'
    | 'NOT_ON_STATEMENT'
    | 'TRANSFER_OVERDUE'
    | 'BALANCE_DIFFERS';
  accountId: string;
  lineId: string | null;
  record: FakeReconciled | null;
  /** The statement whose balance differs. */
  statementId: string | null;
  open: boolean;
  /** ISO dates. */
  foundOn: string;
  settleBy: string | null;
  escalatedOn: string | null;
  resolution: string | null;
  settledBy: string | null;
  settledAt: string | null;
  journalId: string | null;
  note: string | null;
  involved: boolean;
}
export interface FakeReconciled {
  kind: 'RECEIPT' | 'PAYOUT' | 'TRANSFER' | 'PAYOUT_BATCH';
  id: string;
}

/** A cheque a member paid with, or one of the institution's own (platform `cheque`, #580). */
export interface FakeCheque {
  id: string;
  organisationId: string;
  direction: 'IN' | 'OUT';
  status: 'RECEIVED' | 'CLEARED' | 'BOUNCED' | 'ISSUED' | 'PRESENTED' | 'CANCELLED';
  receiptId: string | null;
  payoutId: string | null;
  /** The bank account it is paid into, or drawn on. */
  accountId: string;
  chequeNumber: string;
  bankCode: string | null;
  /** ISO dates. */
  chequeDate: string;
  settledOn: string | null;
  bounceReason: string | null;
  bounceFee: string | null;
  bounceFeePaid: string | null;
  drawer: string | null;
  /** Who wrote one of the institution's own, and when; a member's has its receipt for that. */
  writtenBy?: string;
  writtenAt?: string;
}

/** Something a member can pay (platform `ObligationProvider`, #569). */
export interface FakeObligation {
  memberId: string;
  type: 'FEE' | 'LOAN' | 'SHARES' | 'DEPOSIT';
  reference: string;
  name: string | null;
  branchId: string;
  due: string;
  /** An ISO date. */
  dueSince: string | null;
  accepts: string | null;
}

/** A request to undo a receipt (platform `receipt_reversal`, #573, V117). */
export interface FakeUndoRequest {
  id: string;
  organisationId: string;
  receiptId: string;
  requestReason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  outcome: 'REVERSED' | 'TO_SUSPENSE' | null;
  requestedBy: string;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  selfApproved: boolean;
}

/** Money whose owner nobody knows, with what was said of it, the newest last (platform #577, V119). */
export interface FakeSuspenseItem {
  id: string;
  receiptId: string;
  status: 'OPEN' | 'IDENTIFIED' | 'REFUNDED' | 'REVERSED';
  /** ISO dates. */
  openedOn: string;
  settleBy: string | null;
  escalatedOn: string | null;
  closedOn: string | null;
  claims: FakeSuspenseClaim[];
}
export interface FakeSuspenseClaim {
  id: string;
  kind: 'IDENTIFY' | 'EMPLOYER' | 'REFUND';
  memberId: string | null;
  employerId: string | null;
  refundReference: string | null;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  requestedBy: string;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
}

/** Where a member is paid (platform `member_payout_account`, #572, V116). */
export interface FakePayoutAccount {
  id: string;
  organisationId: string;
  memberId: string;
  channel: 'BANK' | 'MOBILE_MONEY';
  holderName: string;
  account: string;
  bankCode: string | null;
  branchCode: string | null;
  preferred: boolean;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'ENDED';
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  selfApproved: boolean;
  endedAt: string | null;
}

/** Money owed to a member and how it leaves (platform `payout_instruction`, #572, V116). */
export interface FakePayout {
  id: string;
  organisationId: string;
  number: string;
  sourceModule: 'payments' | 'shares' | 'deposits' | 'lending';
  memberId: string;
  branchId: string;
  amount: string;
  channel: 'BANK' | 'MOBILE_MONEY' | 'CASH' | 'CHEQUE';
  /** Savings withdrawn (platform #595, V132): a teller pays the cash while it waits. */
  tellerDecides?: boolean;
  status: 'PENDING' | 'APPROVED' | 'ISSUED' | 'CONFIRMED' | 'FAILED' | 'CANCELLED';
  batchId: string | null;
  accountId: string | null;
  sessionId: string | null;
  externalReference: string | null;
  failureCode: string | null;
  requestedBy: string;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  rowVersion: number;
}

/** Payouts that leave in one file (platform #572, V116). Its payouts name it. */
export interface FakePaymentFile {
  id: string;
  organisationId: string;
  accountId: string;
  layoutId: string;
  count: number;
  total: string;
  status: 'PENDING' | 'APPROVED' | 'EXPORTED' | 'SETTLED' | 'REJECTED' | 'WITHDRAWN';
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  selfApproved: boolean;
  exportedAt: string | null;
  rowVersion: number;
}

/** Cash above a teller's own limit (platform #578, V120). */
export interface FakeTellerApproval {
  id: string;
  organisationId: string;
  sessionId: string;
  operation: 'RECEIPT' | 'PAYOUT';
  memberId: string;
  /** Set for a `PAYOUT`. */
  payoutId?: string;
  amount: string;
  receiptId: string | null;
  status: 'PENDING' | 'APPROVED' | 'USED' | 'REJECTED' | 'WITHDRAWN' | 'EXPIRED';
  requestedBy: string;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  selfApproved: boolean;
}

/** Cash between two tills (platform #570, V114). */
export interface FakeCashTransfer {
  id: string;
  organisationId: string;
  fromTillId: string;
  toTillId: string;
  amount: string;
  status: 'PENDING' | 'APPROVED' | 'RECEIVED' | 'REJECTED' | 'WITHDRAWN' | 'CANCELLED';
  requestReason: string | null;
  requestedBy: string;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  selfApproved: boolean;
  receivedBy: string | null;
  receivedAt: string | null;
  journalEntryId: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
}

/** Where money leaves or arrives. */
export interface FakeTreasuryEnd {
  kind: 'VAULT' | 'ACCOUNT';
  id: string;
}

/** Money between a vault, a bank account and a float (platform #576). */
export interface FakeTreasuryTransfer {
  id: string;
  organisationId: string;
  from: FakeTreasuryEnd;
  to: FakeTreasuryEnd;
  amount: string;
  /** ISO. */
  expectedOn: string;
  status: 'PENDING' | 'APPROVED' | 'SENT' | 'RECEIVED' | 'REJECTED' | 'WITHDRAWN' | 'CANCELLED';
  requestReason: string | null;
  requestedBy: string;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  selfApproved: boolean;
  reference: string | null;
  /** Never answered by the platform (PG-19). */
  sentBy: string | null;
  sentJournalId: string | null;
  receivedBy: string | null;
  receivedAt: string | null;
  receivedJournalId: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
}

/** A member of the society (platform V76, #532), never a staff membership. */
/** A step of a member's life (platform `member_transition_log`). */
export interface FakeMemberTransition {
  id: string;
  transition: string;
  from: FakeMember['status'];
  to: FakeMember['status'];
  occurredAt: string;
  actorId: string;
  /** Of a return, a rejection and a withdrawal; gone once the member is erased. */
  reason: string | null;
}

export interface FakeMember {
  id: string;
  organisationId: string;
  /** Issued at admission: `null` until then. */
  memberNumber: string | null;
  memberType: 'INDIVIDUAL' | 'JOINT' | 'GROUP' | 'CORPORATE';
  status:
    | 'DRAFT'
    | 'SUBMITTED'
    | 'UNDER_REVIEW'
    | 'APPROVED'
    | 'ACTIVE'
    | 'DORMANT'
    | 'SUSPENDED'
    | 'EXITING'
    | 'EXITED'
    | 'REJECTED'
    | 'WITHDRAWN';
  homeBranchId: string;
  displayName: string;
  createdBy: string;
  /** The import that brought the member in. */
  importBatchId?: string;
  /** Who uploaded and who approved it: `createdBy` is who uploaded. */
  importedBy?: readonly string[];
  rowVersion: number;
  /** Absent = English, the platform's default. */
  preferredLanguage?: string;
  /** Absent = the display name's words, and nothing else recorded. */
  person?: FakeMemberPerson;
  addresses?: FakeMemberAddress[];
  /** The current identifiers, whole: the route masks them. */
  identifiers?: FakeMemberIdentifier[];
  /** Oldest first. */
  identityChecks?: FakeIdentityCheck[];
  /** The current related parties, whole, in the order they were added. */
  relatedParties?: FakeRelatedParty[];
  employments?: FakeEmployment[];
  /** Who signs for a joint, group or corporate member. */
  signatories?: FakeSignatory[];
  mandateRule?: 'ANY_ONE' | 'ANY_TWO' | 'ALL';
  documents?: FakeMemberDocument[];
  /** In the order they were recorded. */
  consents?: FakeConsent[];
  /** The ISO day an application was refused or withdrawn, or a member left. */
  closedOn?: string;
  /** When it was last submitted, and by whom. */
  submittedAt?: string;
  submittedBy?: string;
  /** The by-laws it was last submitted under, whose fee it is charged. */
  submittedBylawId?: string;
  /** Why it was last sent back, rejected or withdrawn, until its next step. */
  statusReason?: string;
  /** What happened to it, the oldest first. */
  transitions?: FakeMemberTransition[];
  /** The business date of admission, `dd-MM-yyyy`. */
  admittedOn?: string;
  /** What its admission posted, if it charged anything. */
  feeJournal?: { id: string; reference: string };
  createdAt?: string;
  updatedAt?: string;
}

export interface FakeDataRequest {
  id: string;
  organisationId: string;
  memberId: string;
  kind: 'ACCESS' | 'RECTIFICATION' | 'ERASURE' | 'OBJECTION' | 'CONSENT_WITHDRAWAL';
  status: 'OPEN' | 'COMPLETED' | 'REFUSED';
  /** ISO dates. */
  receivedOn: string;
  dueOn: string | null;
  outcomeCode: 'FULFILLED' | 'PARTLY_FULFILLED' | 'NO_ACTION_NEEDED' | 'ERASED' | null;
  refusalReason: string | null;
  recordedBy: string;
  completedBy: string | null;
  completedAt: string | null;
  rowVersion: number;
}

export interface FakeConsent {
  id: string;
  purpose: 'PROCESSING' | 'MARKETING' | 'CREDIT_BUREAU';
  channel: 'SMS' | 'EMAIL' | null;
  granted: boolean;
  method: 'SIGNED_FORM' | 'IN_PERSON' | 'SMS';
  wordingVersion: string;
  recordedAt: string;
  recordedBy: string;
  /** `dd-MM-yyyy`, where an import states it. */
  givenOn?: string;
}

export interface FakeMemberDocument {
  id: string;
  type: string;
  paymentReference: string | null;
  /** The wire's `dd-MM-yyyy`. */
  expiresOn: string | null;
  uploadedAt: string;
  /** Who added it; the member's author for one seeded without it. */
  uploadedBy?: string;
  contentType: string;
  /** The file, in base64. */
  content: string;
}

/** One side of a change to a member: the sections it touches, whole (`MemberChangePayload`). */
export interface FakeChangeSide {
  homeBranchId?: string;
  /** Of an individual, or what any other member is called. */
  person?: FakeMemberPerson;
  name?: string;
  addresses?: FakeMemberAddress[];
  preferredLanguage?: string;
  identifiers?: Pick<FakeMemberIdentifier, 'type' | 'value' | 'expiresOn'>[];
  relatedParties?: Omit<FakeRelatedParty, 'id'>[];
  employments?: Omit<FakeEmployment, 'id'>[];
  mandate?: { mandateRule?: FakeMember['mandateRule']; signatories: FakeSignatory[] };
}

/** A change to an admitted member, which a second person decides (platform #545, V88). */
export interface FakeMemberChange {
  id: string;
  memberId: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  proposedBy: string;
  proposedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionReason?: string;
  rowVersion: number;
  before: FakeChangeSide;
  after: FakeChangeSide;
  /** Whether files may be attached to it. */
  declaresDocuments: boolean;
  documents: (FakeMemberDocument & { replaces: string[] })[];
}

/** What the pack's KYC keys ask of a member (ADR 0062 P3). */
/** One periodic KYC review of a member (platform #546, `kyc_review`). */
export interface FakeKycReview {
  id: string;
  memberId: string;
  /** ISO. */
  dueOn: string;
  status: 'DUE' | 'PENDING_APPROVAL' | 'COMPLETED' | 'CANCELLED';
  /** ISO. */
  completedOn?: string;
  outcome?: 'CONFIRMED' | 'UPDATED';
  submittedBy?: string;
  submittedAt?: string;
  decidedBy?: string;
  decidedAt?: string;
  returnReason?: string;
  rowVersion: number;
}

export interface FakeMemberKyc {
  /** `kyc_refresh_months`: absent, no review follows another. */
  refreshMonths?: number;
  /** The identity numbers accepted, of which one is needed. */
  identityDocuments: string[];
  taxNumber: boolean;
  individualDocuments: string[];
  entityDocuments: string[];
  entityIdentifiers: string[];
}

export interface FakeSignatory {
  memberId: string;
  role: string;
}

/** Dates are the wire's `dd-MM-yyyy`. */
export interface FakeMemberPerson {
  firstName: string;
  middleName?: string;
  lastName: string;
  dateOfBirth?: string;
  placeOfBirth?: string;
  occupation?: string;
  gender?: string;
  maritalStatus?: string;
  nationality?: string;
}

export interface FakeMemberAddress {
  type: 'PHYSICAL' | 'POSTAL';
  line1: string;
  line2?: string;
  locality?: string;
  region?: string;
  postalCode?: string;
  countryCode: string;
}

export interface FakeMemberIdentifier {
  id: string;
  type: 'NATIONAL_ID' | 'PASSPORT' | 'TAX_ID' | 'REGISTRATION_NUMBER' | 'PHONE' | 'EMAIL';
  value: string;
  verificationStatus: 'UNVERIFIED' | 'VERIFIED' | 'FAILED';
  expiresOn?: string;
}

/** One check of an identity number, made by hand: no register is connected. */
export interface FakeIdentityCheck {
  id: string;
  identifierId: string;
  outcome: 'VERIFIED' | 'NOT_VERIFIED';
  documentSeen: string;
  verifiedBy: string;
  verifiedAt: string;
}

export interface FakeEmployment {
  id: string;
  employerId: string;
  payrollNumber?: string;
  fromDate: string;
  toDate?: string;
}

export interface FakeRelatedParty {
  id: string;
  kind: 'NEXT_OF_KIN' | 'NOMINEE' | 'BENEFICIARY';
  fullName: string;
  relationship: string;
  contact?: string;
  /** Two decimals, as the platform stores a share. */
  allocationPercent?: string;
  dateOfBirth?: string;
  guardianName?: string;
  guardianContact?: string;
  identificationType?: 'NATIONAL_ID' | 'PASSPORT' | 'BIRTH_CERTIFICATE';
  identificationNumber?: string;
}

/** An exchange-rate tolerance as the fake stores it; `currencyCode: null` is the default. */
export interface FakeExchangeRateTolerance {
  id: string;
  currencyCode: string | null;
  bandBps: number;
  maxRateAgeDays: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'RETIRED';
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  retiredBy: string | null;
  retiredAt: string | null;
  /** Absent: a replacement retired it, or nothing has. */
  retirementReason?: string;
  rowVersion: number;
}

/** A reference exchange rate as the fake stores it: the date is ISO, the rate at ten decimals. */
export interface FakeExchangeRate {
  id: string;
  currencyCode: string;
  rateType: 'DAILY' | 'CLOSING';
  rateDate: string;
  rate: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'SUPERSEDED' | 'REVOKED';
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  /** The correction that replaced a superseded rate; absent on one from before the platform kept it. */
  supersededByRateId?: string;
  revocation?: { by: string; at: string; reason: string };
  rowVersion: number;
}

/** A line of the tenant's pack (routes/classifications.mts). `inForce: false`: a replaced pack's line. */
export interface FakeReportingLine {
  id: string;
  scheme: string;
  statementCode: string;
  section: string | null;
  lineCode: string;
  label: string;
  inForce: boolean;
}

export interface FakeClassificationState {
  lines: FakeReportingLine[];
  requiredSchemes: string[];
  /** Line ids by account id. */
  held: Record<string, string[]>;
}

/** A balance-watch threshold (routes/balance-watch-thresholds.mts); the amount has six decimals. */
export interface FakeBalanceWatchThreshold {
  id: string;
  watchKind: 'SUSPENSE' | 'CLEARING';
  amount: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'SUPERSEDED';
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  rowVersion: number;
}

/** One balance a revaluation run looked at, at storage scale. */
export interface FakeRevaluationLine {
  accountId: string;
  branchId: string | null;
  currencyCode: string;
  foreignBalance: string;
  functionalBalance: string;
  closingRate: string;
  targetFunctional: string;
  adjustmentFunctional: string;
  journalEntryId: string | null;
}

/** A period-end FX revaluation run (fx-revaluation.mts). `revaluationDate` is ISO. */
export interface FakeRevaluationRun {
  id: string;
  fiscalPeriodId: string;
  runNumber: number;
  revaluationDate: string;
  functionalCurrencyCode: string;
  linesAdjusted: number;
  journalsPosted: number;
  createdAt: string;
  createdBy: string;
  lines: FakeRevaluationLine[];
}

/** A tenant or branch closure as the fake stores it (#507, V62). Dates are ISO; the route renders the wire. */
export interface FakeBusinessCalendarClosure {
  id: string;
  organisationId: string;
  branchId: string | null;
  closureDate: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'CANCELLED';
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
}

/** One version of an institution's data key, as the platform stores it. Never key material. */
export interface FakeDataKey {
  organisationId: string;
  version: number;
  status: 'ACTIVE' | 'DECRYPT_ONLY' | 'DESTROYED';
  algorithm: string;
  kekReference: string;
  activatedAt: string;
  retiredAt: string | null;
  destroyedAt: string | null;
  /** Stored ciphertexts still encrypted under this version, as the platform counts them. */
  ciphertextCount: number;
}

/** A market public holiday as the fake stores it (#507, V62). `marketCode` is an ISO country code. */
export interface FakeMarketHoliday {
  id: string;
  marketCode: string;
  holidayDate: string;
  name: string;
  sourceCitation: string;
  status: 'ACTIVE' | 'CANCELLED';
  createdAt: string;
  updatedAt: string;
}

/** A background job whose retries have ended, as the platform lists it (ADR 0063 decision 13). */
export interface FakeFailedJob {
  id: string;
  kind: string;
  failure: string;
  failedAt: string;
  failures: number;
}

export interface RunState {
  actorUserId: string;
  forbidOrganisationSelection: boolean;
  organisations: FakeOrganisation[];
  users: FakeUser[];
  memberships: FakeMembership[];
  branches: FakeBranch[];
  branchAssignments: FakeBranchAssignment[];
  roles: FakeRole[];
  roleAssignments: FakeRoleAssignment[];
  auditEvents: FakeAuditEvent[];
  /** The configuration change log, newest last; the route sorts it. Absent until seeded. */
  configurationChanges?: FakeConfigurationChange[];
  businessDates: FakeBusinessDate[];
  /** Newest first, like the API. */
  businessDateHistory: FakeBusinessDateEvent[];
  /** Idempotency-Key → the successful response it replays. */
  idempotency: Map<string, { fingerprint: string; status: number; body: unknown }>;
  /** The audit export's row cap (the platform's is 10,000); a scenario lowers it. */
  auditExportCap?: number;
  /** The trial balance export's account cap (the platform's is 10,000); a scenario lowers it. */
  reportExportCap?: number;
  /** When each export ran, for the platform's `tenant-export` limit of 5 a minute. */
  exportTimes?: number[];
  /** Mutations that fail with a lock timeout before one succeeds. */
  lockTimeoutsRemaining: number;
  /** Stored tenant settings only; an unset catalogue key shows its default, and `base_currency`
   * reads the organisation's column (contract §H). */
  tenantSettings: FakeTenantSetting[];
  /** The chart of accounts. Absent until its first route call seeds it (routes/gl-accounts.mts), so
   * each run gets its own 60-account chart without touching the scenario builders. */
  glAccounts?: FakeGlAccount[];
  /** The pack's chart template (routes/chart-templates.mts): its languages, which are then the
   * regulatory profile's too, and the requests to adopt it, oldest first. Absent: no template. */
  chartTemplates?: { languages: string[]; adoptions: FakeAdoption[] };
  /** The account mapping sets, seeded on first use (routes/account-mappings.mts). */
  mappingSets?: FakeMappingSet[];
  /** The posting rules and their versions, seeded on first use (routes/posting-rules.mts). */
  postingRules?: { rules: FakePostingRule[]; versions: FakeRuleVersion[] };
  /** The tenant's authority limits (#508, V63), newest proposal first when listed. */
  authorityLimits?: FakeAuthorityLimit[];
  /** The tenant's by-law versions (#534, V77). */
  bylaws?: FakeBylawVersion[];
  depositProducts?: FakeDepositProduct[];
  depositProductVersions?: FakeDepositProductVersion[];
  /** The bound pack's `deposit_product_types_allowed`, which no pack version states yet. */
  depositPack?: {
    productTypesAllowed: readonly FakeDepositProductType[];
    /** Absent where the pack states no tax on interest. */
    interestTaxPercent?: string;
  };
  loanProducts?: FakeLoanProduct[];
  loanProductVersions?: FakeLoanProductVersion[];
  loanPolicies?: FakeLoanPolicy[];
  /** The pack's `loan_committee_required`; absent, the pack doesn't state it. */
  loanCommitteeRequired?: boolean;
  loans?: FakeLoan[];
  loanApplications?: FakeLoanApplication[];
  /** Oldest first for each loan. */
  loanMovements?: FakeLoanMovement[];
  /** Oldest first. */
  loanWaivers?: FakeLoanWaiver[];
  loanInsiders?: FakeLoanInsider[];
  coreCapital?: FakeCoreCapital[];
  /** The pack's limits for one borrower, in percent of core capital; left out where it has none. */
  borrowerLimits?: { secured: string; other: string };
  shareProducts?: FakeShareProduct[];
  shareProductVersions?: FakeShareProductVersion[];
  /** The members' shares of the opening batches (routes/share-openings.mts). */
  shareOpeningLines?: FakeShareOpeningLine[];
  depositOpeningLines?: FakeDepositOpeningLine[];
  loanOpeningLines?: FakeLoanOpeningLine[];
  depositAccounts?: FakeDepositAccount[];
  /** Oldest first. */
  depositMovements?: FakeDepositMovement[];
  savingsWithdrawals?: FakeSavingsWithdrawal[];
  unclaimedCases?: FakeUnclaimedCase[];
  depositRefunds?: FakeDepositRefund[];
  depositOffsets?: FakeDepositOffset[];
  depositRequests?: FakeDepositRequest[];
  depositTerms?: FakeDepositTerm[];
  interestDays?: FakeInterestDay[];
  interestDeclarations?: FakeInterestDeclaration[];
  /** Who is behind with their monthly deposits, which the platform works out when it is asked. */
  depositArrears?: { memberId: string; overdue: string; expected: string; since: string }[];
  /** The oldest first. */
  standingInstructions?: FakeStandingInstruction[];
  /** The pack's `interest_withholding_tax_percent`; left out where it doesn't say. */
  interestTaxPercent?: string;
  /** What the accounts' `heldAmount` adds up to, where a scenario lists it. */
  depositHolds?: FakeDepositHold[];
  /** The pack's `member_to_member_transfer_allowed`; left out where it doesn't say. */
  memberTransfersAllowed?: boolean;
  depositPlans?: FakeDepositPlan[];
  shareAccounts?: FakeShareAccount[];
  /** Oldest first. */
  shareMovements?: FakeShareMovement[];
  shareReversals?: FakeShareReversal[];
  shareTransfers?: FakeShareTransfer[];
  shareOffsets?: FakeShareOffset[];
  dividends?: FakeDividend[];
  /** What the bound pack says about dividends: the tax is `null` where it states none yet. */
  dividendPack?: { taxPercent: string | null; regulatorRequired: boolean };
  /** What accounts are behind with, by their id, where the by-laws take it from a dividend. */
  dividendArrears?: Record<string, string>;
  /** Who is behind with their compulsory shares, which the platform works out when it is asked. */
  shareArrears?: FakeShareArrears[];
  /** What the bound pack says about shares: a key left out is in no pack version yet. */
  sharePack?: {
    compulsory_shares_seizable?: boolean;
    share_terms_increase_requires_approval?: boolean;
    max_share_ownership_percent?: number;
  };
  /** The market's limits on by-laws (platform pull request 814); absent, there is no limit. */
  bylawLimits?: { max_exit_notice_days?: number; min_dormancy_months?: number };
  /** Requests to suspend a member, or to bring them back (#547). */
  statusRequests?: FakeStatusRequest[];
  /** The exits of members, open and closed (#548). */
  memberExits?: FakeMemberExit[];
  /** Files of members from an older system (#549). */
  memberImports?: FakeMemberImport[];
  /** Requests to turn a second-person check off (ADR 0066). */
  switchRequests?: FakeSwitchRequest[];
  /** The institutions' own message texts (#536, V80). */
  messageTemplates?: FakeMessageTemplate[];
  /** Absent, as in every seeded pack, the readiness and submission are blocked. */
  memberKyc?: FakeMemberKyc;
  /** The platform's own texts this run has rewritten, over the seeded ones (#808). */
  defaultMessageTemplates?: FakeMessageTemplate[];
  /** The society's members (#532, V76). */
  members?: FakeMember[];
  /** #545: the changes proposed to them, the oldest first. */
  memberChanges?: FakeMemberChange[];
  /** #546: their KYC reviews, the oldest first; at most the last of a member's is open. */
  kycReviews?: FakeKycReview[];
  /** #542: what members ask about their own data; absent reads as none. */
  dataRequests?: FakeDataRequest[];
  /** The days the pack gives to answer a request; absent = none. */
  dataRequestDays?: number;
  /** The institution's employers (platform pull request 775, V84). */
  employers?: FakeEmployer[];
  /** How the files of banks and employers are laid out (#568, V113). */
  fileProfiles?: FakeFileProfile[];
  /** Where the institution's money is kept (#568, V113). */
  settlementAccounts?: FakeSettlementAccount[];
  /** The branches' tills and vaults, and each person's day at one (#570, V114). */
  tills?: FakeTill[];
  tillSessions?: FakeTillSession[];
  tillMovements?: FakeTillMovement[];
  cashTransfers?: FakeCashTransfer[];
  treasuryTransfers?: FakeTreasuryTransfer[];
  tellerApprovals?: FakeTellerApproval[];
  undoRequests?: FakeUndoRequest[];
  suspenseItems?: FakeSuspenseItem[];
  /** The newest first. */
  dayOverrides?: FakeDayOverride[];
  /** The newest first. */
  carried?: FakeCarried[];
  payoutAccounts?: FakePayoutAccount[];
  payouts?: FakePayout[];
  paymentFiles?: FakePaymentFile[];
  /** The newest last. */
  receipts?: FakeReceipt[];
  /** The newest last. */
  cheques?: FakeCheque[];
  statements?: FakeStatement[];
  checkoffCycles?: FakeCheckoffCycle[];
  checkoffLines?: FakeCheckoffLine[];
  remittances?: FakeRemittance[];
  remittanceLines?: FakeRemittanceLine[];
  statementLines?: FakeStatementLine[];
  differences?: FakeDifference[];
  /** What members can pay, in the order the by-laws pay it. */
  obligations?: FakeObligation[];
  /** The tenant's data key cannot be opened: every read of a member's protected values is a 409. */
  memberKeysUnavailable?: boolean;
  /** What accounting refuses to post an entrance fee with (`accounting.*`). */
  entranceFeeRefusal?: string;
  /** A product's posting rule doesn't take its money from the receipts clearing account yet. */
  receiptsNotReady?: boolean;
  /** When this person searched the members, for the 30 a minute; the limit unless a scenario sets it. */
  memberSearchTimes?: number[];
  memberSearchesPerMinute?: number;
  /** The exchange-rate tolerances (routes/exchange-rate-tolerances.mts), seeded by its scenarios only:
   * while an approved default is among them, a journal's foreign rates are checked. */
  exchangeRateTolerances?: FakeExchangeRateTolerance[];
  /** The reference exchange rates (routes/exchange-rates.mts), seeded by the rates scenarios only. */
  exchangeRates?: FakeExchangeRate[];
  /** The balance-watch thresholds; none is seeded outside the balance-watch scenarios. */
  balanceWatchThresholds?: FakeBalanceWatchThreshold[];
  /** The account the balance-watch scenarios seed as watched for suspense, by code. */
  watchedAccountCode?: string;
  /** The pack's reporting lines and what is classified to them; absent: a pack without lines. */
  classification?: FakeClassificationState;
  /** The FX revaluation runs, oldest first; none is seeded. */
  revaluationRuns?: FakeRevaluationRun[];
  /** Seeds an account that holds FX_REVALUATION (routes/gl-accounts.mts). */
  revaluesFx?: boolean;
  /** The tenant's regulatory bindings (#513, V65), seeded on first use (routes/regulatory-bindings.mts). */
  regulatoryBindings?: FakeRegulatoryBinding[];
  /** The platform's pack versions (#513, ADR 0060 W1), copied from the fixtures on first use (routes/regulatory-packs.mts). */
  regulatoryPackVersions?: FakePackVersion[];
  /** The user who proposed and submitted the pending version, when it is not the seeded operator (the checker's run). */
  regulatoryPackPendingAuthor?: string;
  /** The tenant and branch closures (#507, V62), newest proposal last; listed by date. */
  businessCalendarClosures?: FakeBusinessCalendarClosure[];
  /** An institution's data-key versions (#505, V61), seeded on first use (routes/data-keys.mts). */
  dataKeys?: FakeDataKey[];
  /** The keys one KEK re-wrap call covers (`rewrap-batch-size`); the platform's default is 500. */
  rewrapBatchSize?: number;
  /** The platform's market public holidays (#507, V62), read by the tenant's market. */
  marketHolidays?: FakeMarketHoliday[];
  /** The failed background jobs; one leaves the list when it is queued again (routes/failed-jobs.mts). */
  failedJobs?: FakeFailedJob[];
  /** The jobs queued again: running one of them once more is a 409, not a 404. */
  rerunJobIds?: string[];
  /** The fiscal calendar (routes/fiscal-calendar.mts). Each is absent until its first route call
   * seeds it, so each run gets its own calendar without touching the scenario builders. */
  /** Seeds the calendar at the year's end: FY2026's last period open, and a retained earnings
   * account in the chart (`accounting-year-end-as-*`). */
  atYearEnd?: boolean;
  fiscalYears?: FakeFiscalYear[];
  fiscalPeriods?: FakeFiscalPeriod[];
  closeRequests?: FakeCloseRequest[];
  /** Keyed by period id; a period with no entry was never closed (`204`). */
  closeEvidence?: Map<string, FakeCloseEvidence>;
  /** The manual journals (routes/manual-journals.mts). Each field is absent until the first
   * manual-journal route call seeds it, so each run gets its own journals and sequences. */
  manualJournals?: FakeManualJournal[];
  manualJournalRevisions?: FakeManualJournalRevision[];
  /** The last created journal's sequence number (its id's last twelve digits). */
  manualJournalSequence?: number;
  /** The last entry number a posting issued; the next approval takes the following one. */
  journalEntrySequence?: number;
  /** The run's posted entries (routes/journals.mts), seeded with the manual journals (ledger.mts). */
  journalEntries?: FakeJournalEntry[];
  /** Which opening-balance batches the run starts with, and that its ledger is empty (opening
   * balances come before any other journal). Absent: no batch, and the ordinary seeded ledger. */
  openingSeed?:
    'empty' | 'draft' | 'pending' | 'posted' | 'shares' | 'sharesPending' | 'deposits' | 'loans';
  /** Someone saves the batch while its lines are first read, so its version moves once, mid-read. */
  openingMovesOnLinesRead?: boolean;
  /** The opening-balance batches (routes/opening-balances.mts), seeded on its first route call. */
  openingBatches?: FakeOpeningBatch[];
  /** Which surplus appropriation the run starts with; the run then has the two designated accounts. */
  appropriationSeed?: 'draft' | 'rejected' | 'pending' | 'posted';
  /** The regulatory pack holds no minimum reserve transfer, as every seeded pack today. */
  noReserveMinimum?: boolean;
  /** The surplus appropriations (routes/appropriations.mts), seeded on its first route call. */
  appropriations?: FakeAppropriation[];
}

const runs = new Map<string, RunState>();
const TOKEN_PATTERN = /^e2e\.([a-z0-9-]+)\.([A-Za-z0-9-]+)$/;

/**
 * Resolves (and on first use seeds) the state for a bearer token. An unknown shape or scenario
 * behaves like an invalid JWT (ApiBearerTokenEntryPoint, BG-30): a 401 problem body with its
 * request id and the RFC 6750 `invalid_token` challenge, as `BearerTokenErrors.invalidToken` builds
 * it with the platform's fixed description.
 */
export function stateForToken(token: string): RunState {
  const match = TOKEN_PATTERN.exec(token);
  const scenario = match?.[1];
  if (!match || scenario === undefined || !SCENARIOS.includes(scenario)) {
    throw new ProblemError({
      status: 401,
      code: 'authentication_required',
      detail: 'Authentication is required.',
      challenge:
        'error="invalid_token", error_description="The access token is invalid or has expired.", ' +
        'error_uri="https://tools.ietf.org/html/rfc6750#section-3.1"',
    });
  }
  const existing = runs.get(token);
  if (existing) {
    return existing;
  }
  const seeded = seedScenario(scenario);
  runs.set(token, seeded);
  return seeded;
}
