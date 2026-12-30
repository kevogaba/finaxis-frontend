import { randomUUID } from 'node:crypto';
import {
  branchVisibility,
  canSee,
  mutationVisibility,
  requireAuthority,
  requireBranchPermission,
  requireContext,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeChangeSide, FakeMember, FakeMemberIdentifier, RunState } from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';
import { isErased } from './data-requests.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import {
  bylawsInForce,
  canonicalIdentifier,
  CAPTURE,
  countsForMandate,
  invalidBody,
  invalidParameter,
  isMinor,
  isoOfWire,
  lockDraft,
  mutableMember,
  mutationAnswer,
  recordMemberEvent,
  required,
  requiredSignatories,
  versionOf,
  visibleMember,
} from './members.mts';
import { supportedLanguages } from './regulatory-profile.mts';
import { heldFor, keepReceipt } from './receipts.mts';
import { makerCheckerRequired, receiptsOnly } from './settings.mts';

/**
 * What an application needs (platform #543, `MemberApplicationController`,
 * `MemberApplicationRequirements`): what can be captured, and everything a draft still lacks, by the
 * checks submission makes, in its order.
 */

const PATH = '/api/v1/members';
const APPROVE = 'member.approve';
const VERIFY = 'member_identity.verify';

export interface FakeRequirement {
  code: string;
  section: string;
  item: string | null;
}
export const unmet = (
  code: string,
  section: string,
  item: string | null = null,
): FakeRequirement => ({
  code: `member.${code}`,
  section,
  item,
});

const BUSINESS_DATE_MISSING = 'member.business_date_missing';
const BYLAWS_MISSING = 'member.bylaw_version_missing';
/** No seeded pack states the KYC keys, so a run without `memberKyc` is refused as the platform does. */
const PARAMETER_MISSING = 'regulatory.parameter_missing';

function requireCapture(access: AccessContext): void {
  requireTenantContext(access);
  const visibility = mutationVisibility(access, CAPTURE);
  if (visibility !== 'all' && visibility.size === 0) {
    throw problem(403, 'forbidden', `Missing permission: ${CAPTURE}.`);
  }
}

function captureOptions(context: RouteContext): void {
  const access = requireContext(context);
  requireCapture(access);
  const { state } = context;
  const today = businessDateOf(state, access.organisation.id);
  const bylaws = today === null ? undefined : bylawsInForce(state, access.organisation.id, today);
  const order = ['INDIVIDUAL', 'JOINT', 'GROUP', 'CORPORATE'];
  sendNamed(context, {
    member_types: bylaws
      ? order.filter((type) =>
          bylaws.parameters.allowed_member_types.some((allowed) => allowed === type),
        )
      : ['INDIVIDUAL'],
    languages: today === null ? ['en'] : [...new Set(['en', ...supportedLanguages(state)])],
    default_language: 'en',
    blocked_by: today === null ? [BUSINESS_DATE_MISSING] : bylaws ? [] : [BYLAWS_MISSING],
  });
}

function signatoryProblems(state: RunState, member: FakeMember): FakeRequirement[] {
  if (member.memberType === 'INDIVIDUAL') return [];
  const needed = requiredSignatories(member);
  if (needed === undefined) return [unmet('mandate_rule_missing', 'SIGNATORIES')];
  const people = (member.signatories ?? []).map(({ memberId }) =>
    state.members?.find(({ id }) => id === memberId),
  );
  return [
    ...(people.some((person) => person?.status !== 'ACTIVE')
      ? [unmet('signatory_not_active', 'SIGNATORIES')]
      : []),
    ...(people.length < needed ? [unmet('signatories_insufficient', 'SIGNATORIES')] : []),
  ];
}

function personProblems(member: FakeMember, today: string): FakeRequirement[] {
  if (member.memberType !== 'INDIVIDUAL') return [];
  const { person } = member;
  const born = person?.dateOfBirth;
  const lacking: [boolean, string, string][] = [
    [!born, 'date_of_birth_required', 'PERSONAL_DETAILS'],
    [born !== undefined && isMinor(born, today), 'under_age', 'PERSONAL_DETAILS'],
    [!member.addresses?.some(({ type }) => type === 'PHYSICAL'), 'address_required', 'ADDRESS'],
    [!person?.gender, 'gender_required', 'PERSONAL_DETAILS'],
    [!person?.maritalStatus, 'marital_status_required', 'PERSONAL_DETAILS'],
    [!person?.occupation, 'occupation_required', 'PERSONAL_DETAILS'],
  ];
  return lacking.flatMap(([is, code, section]) => (is ? [unmet(code, section)] : []));
}

function documentProblems(
  state: RunState,
  member: FakeMember,
  today: string,
  feeDue: boolean,
): FakeRequirement[] {
  const held = member.documents ?? [];
  const holds = (type: string) => held.some((document) => document.type === type);
  const { memberKyc } = state;
  const required =
    member.memberType === 'JOINT'
      ? ['MANDATE']
      : member.memberType === 'INDIVIDUAL'
        ? (memberKyc?.individualDocuments ?? [])
        : memberKyc
          ? [...new Set([...memberKyc.entityDocuments, 'MANDATE', 'REGISTRATION_CERTIFICATE'])]
          : [];
  const expired = held.filter(
    ({ expiresOn }) => expiresOn !== null && isoOfWire(expiresOn) < today,
  );
  const proofs = held.filter(({ type }) => type === 'PROOF_OF_PAYMENT');
  return [
    ...required
      .filter((type) => type !== 'PROOF_OF_PAYMENT' && !holds(type))
      .map((type) => unmet('document_required', 'DOCUMENTS', type)),
    ...[...new Set(expired.map(({ type }) => type))].map((type) =>
      unmet('document_expired', 'DOCUMENTS', type),
    ),
    ...(feeDue && proofs.length === 0 ? [unmet('payment_proof_required', 'DOCUMENTS')] : []),
    ...(feeDue && proofs.length > 0 && proofs.every(({ paymentReference }) => !paymentReference)
      ? [unmet('payment_reference_required', 'DOCUMENTS')]
      : []),
  ];
}

function identifierProblems(state: RunState, member: FakeMember, today: string): FakeRequirement[] {
  const held = member.identifiers ?? [];
  const { memberKyc } = state;
  const holds = (type: string) => held.some((identifier) => identifier.type === type);
  const individual = member.memberType === 'INDIVIDUAL';
  return [
    ...(memberKyc && !individual && member.memberType !== 'JOINT'
      ? memberKyc.entityIdentifiers
          .filter((type) => !holds(type))
          .map((type) => unmet('entity_identifiers_missing', 'IDENTIFIERS', type))
      : []),
    ...(memberKyc && individual && !memberKyc.identityDocuments.some(holds)
      ? [
          unmet(
            'identity_identifier_required',
            'IDENTIFIERS',
            memberKyc.identityDocuments.join('|'),
          ),
        ]
      : []),
    ...(memberKyc?.taxNumber && individual && !holds('TAX_ID')
      ? [unmet('tax_identifier_required', 'IDENTIFIERS')]
      : []),
    ...held
      .filter(({ expiresOn }) => expiresOn !== undefined && isoOfWire(expiresOn) < today)
      .map(({ type }) => unmet('identifier_expired', 'IDENTIFIERS', type)),
  ];
}

function relatedPartyProblems(member: FakeMember): FakeRequirement[] {
  const parties = member.relatedParties ?? [];
  const nominees = parties.filter(({ kind }) => kind === 'NOMINEE');
  const hundredths = nominees.reduce(
    (total, { allocationPercent }) => total + Math.round(Number(allocationPercent ?? 0) * 100),
    0,
  );
  return [
    ...(member.memberType === 'INDIVIDUAL' && !parties.some(({ kind }) => kind === 'NEXT_OF_KIN')
      ? [unmet('next_of_kin_required', 'RELATED_PARTIES')]
      : []),
    ...(nominees.length > 0 && hundredths !== 10_000
      ? [unmet('allocation_incomplete', 'RELATED_PARTIES')]
      : []),
  ];
}

/** What a change asks of the sets it states, as they would be once it is approved. */
export function setProblems(
  state: RunState,
  member: FakeMember,
  { identifiers, relatedParties }: FakeChangeSide,
  today: string,
): FakeRequirement[] {
  const held = <T extends object>(entries: readonly T[] | undefined) =>
    entries?.map((entry, at) => ({ id: String(at), verificationStatus: 'VERIFIED', ...entry }));
  const after = {
    ...member,
    identifiers: held(identifiers),
    relatedParties: held(relatedParties),
  } as FakeMember;
  return [
    ...(identifiers ? identifierProblems(state, after, today) : []),
    ...(relatedParties ? relatedPartyProblems(after) : []),
  ];
}

/** `MemberApplicationRequirements.refreshChecks` (#546): what a KYC review asks of a member. */
export const reviewProblems = (
  state: RunState,
  member: FakeMember,
  today: string,
): FakeRequirement[] => {
  const evidence = ['ID_SCAN', 'REGISTRATION_CERTIFICATE', 'MANDATE'];
  return [
    ...identifierProblems(state, member, today),
    // Of the documents, only one that proves who they are stops a review by expiring.
    ...documentProblems(state, member, today, false).filter(
      ({ code, item }) => code !== 'member.document_expired' || evidence.includes(item ?? ''),
    ),
  ];
};

/** `MemberApplicationRequirements.checks`, all of them, and the sources that held no value. */
export function applicationProblems(
  state: RunState,
  member: FakeMember,
): { requirements: FakeRequirement[]; blockedBy: string[] } {
  const today = businessDateOf(state, member.organisationId);
  if (today === null) return { requirements: [], blockedBy: [BUSINESS_DATE_MISSING] };
  const bylaws = bylawsInForce(state, member.organisationId, today);
  const branch = state.branches.find(({ id }) => id === member.homeBranchId);
  const agreed = (member.consents ?? []).findLast(({ purpose }) => purpose === 'PROCESSING');
  return {
    requirements: [
      ...(branch?.status === 'ACTIVE' ? [] : [unmet('home_branch_not_active', 'BRANCH')]),
      ...(bylaws && !bylaws.parameters.allowed_member_types.includes(member.memberType)
        ? [unmet('member_type_not_allowed', 'BY_LAWS')]
        : []),
      ...signatoryProblems(state, member),
      ...personProblems(member, today),
      ...identifierProblems(state, member, today),
      ...documentProblems(
        state,
        member,
        today,
        Number(bylaws?.parameters.entrance_fee.amount ?? 0) > 0,
      ),
      ...relatedPartyProblems(member),
      ...(agreed?.granted ? [] : [unmet('consent_required', 'CONSENT')]),
    ],
    blockedBy: [
      ...(bylaws ? [] : [BYLAWS_MISSING]),
      // A joint member's numbers and documents are not the pack's to say.
      ...(state.memberKyc || member.memberType === 'JOINT' ? [] : [PARAMETER_MISSING]),
    ],
  };
}

function readiness(context: RouteContext): void {
  const access = requireContext(context);
  if (!UUID_PATTERN.test(context.params.member_id ?? '')) throw invalidParameter('member_id');
  requireCapture(access);
  const member = mutableMember(context, access, CAPTURE);
  if (isErased(member)) throw problem(409, 'member.erased', 'Erased.');
  if (member.status !== 'DRAFT') {
    throw problem(409, 'member.not_draft', 'Only a draft member has requirements to meet.');
  }
  const { requirements, blockedBy } = applicationProblems(context.state, member);
  const notCounting = member.signatories?.some(
    ({ memberId }) => !countsForMandate(context.state.members?.find(({ id }) => id === memberId)),
  );
  sendNamed(context, {
    member_id: member.id,
    row_version: member.rowVersion,
    requirements,
    warnings: [
      ...(member.identifiers?.some(({ type }) => type === 'PHONE') ? [] : ['NO_PHONE']),
      ...(notCounting ? ['SIGNATORY_NOT_COUNTING'] : []),
    ],
    blocked_by: blockedBy,
  });
}

/** `GET /members/{id}/transitions`: the newest first, each with its own reason (platform `V90`). */
function transitions(context: RouteContext): void {
  const { member } = visibleMember(context);
  const page = pageOf([...(member.transitions ?? [])].reverse(), context.query);
  sendNamed(context, {
    ...page,
    items: page.items.map((entry) => ({
      id: entry.id,
      transition: entry.transition,
      from_status: entry.from,
      to_status: entry.to,
      occurred_at: entry.occurredAt,
      actor_id: entry.actorId,
      reason: entry.reason,
    })),
  });
}

/** `MemberStateChange.apply`: the member's next step, its log row and its audit row. */
export function move(
  context: RouteContext,
  access: AccessContext,
  member: FakeMember,
  step: { transition: string; to: FakeMember['status']; action: string; reason: string | null },
): void {
  const now = new Date().toISOString();
  (member.transitions ??= []).push({
    id: randomUUID(),
    transition: step.transition,
    from: member.status,
    to: step.to,
    occurredAt: now,
    actorId: access.membership.userId,
    reason: step.reason,
  });
  Object.assign(member, {
    status: step.to,
    statusReason: step.reason ?? undefined,
    updatedAt: now,
    rowVersion: member.rowVersion + 1,
  });
  recordMemberEvent(context, access, member, step.action);
}

/** `MemberApplicationLock.requireState`: not erased, then the state, then the version. */
export function requireState(
  member: FakeMember,
  rowVersion: number,
  statuses: readonly FakeMember['status'][],
  code: string,
): void {
  if (isErased(member)) throw problem(409, 'member.erased', 'Erased.');
  if (!statuses.includes(member.status)) throw problem(409, code, 'Not in this state.');
  if (member.rowVersion !== rowVersion) {
    throw problem(409, 'member.stale', 'The member changed since it was read.');
  }
}

/** Who holds an identity number already: `uq_member_identifier_live`, for every type but email. */
const LIVE: readonly FakeMember['status'][] = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'ACTIVE',
  'DORMANT',
  'SUSPENDED',
  'EXITING',
];

function takenIdentifier(state: RunState, member: FakeMember): string | undefined {
  const others = (state.members ?? []).filter(
    ({ id, organisationId, status }) =>
      id !== member.id && organisationId === member.organisationId && LIVE.includes(status),
  );
  return member.identifiers?.find(
    ({ type, value }) =>
      type !== 'EMAIL' &&
      others.some(({ identifiers }) =>
        identifiers?.some((held) => held.type === type && held.value === value),
      ),
  )?.type;
}

const refusal = (status: number, code: string, field: string | null) =>
  problem(
    status,
    code,
    'Refused.',
    field === null ? null : [{ field, code: 'invalid', message: 'Refused.' }],
  );

/** `member.capture`, its author, a draft at the version read; then the first thing it lacks. */
async function submit(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  if (!UUID_PATTERN.test(context.params.member_id ?? '')) throw invalidParameter('member_id');
  const raw = await readBody(context.req);
  const rowVersion = versionOf(objectBody(raw, ['row_version']));
  requireTenantContext(access);
  sendIdempotent(context, raw, () => {
    const member = lockDraft(context, access, rowVersion);
    const { requirements, blockedBy } = applicationProblems(context.state, member);
    const [unknown] = blockedBy;
    if (unknown !== undefined) throw problem(409, unknown, 'Not set up.');
    const [first] = requirements;
    if (first) throw refusal(422, first.code, first.item);
    const taken = takenIdentifier(context.state, member);
    if (taken !== undefined) throw refusal(409, 'member.identifier_duplicate', taken);
    member.submittedAt = new Date().toISOString();
    member.submittedBy = access.membership.userId;
    member.submittedBylawId = bylawsToday(context.state, member.organisationId)?.id;
    move(context, access, member, {
      transition: 'SUBMIT',
      to: 'SUBMITTED',
      action: 'member.submit',
      reason: null,
    });
    return mutationAnswer(member);
  });
}

/** The document that proves each number (`IdentifierType.provingDocument`). */
const PROOFS: Readonly<Partial<Record<FakeMemberIdentifier['type'], string>>> = {
  NATIONAL_ID: 'NATIONAL_ID_CARD',
  PASSPORT: 'PASSPORT',
  TAX_ID: 'TAX_CERTIFICATE',
  REGISTRATION_NUMBER: 'REGISTRATION_CERTIFICATE',
};

/** `requireSecondPerson`: whoever started or submitted it neither checks nor decides, unless the
 * society turned that check off. */
function requireSecondPerson(
  state: RunState,
  access: AccessContext,
  member: FakeMember,
  code: 'member.verifier_is_maker' | 'member.checker_is_maker',
): void {
  const actor = access.membership.userId;
  const own = member.createdBy === actor || member.submittedBy === actor;
  if (
    own &&
    makerCheckerRequired(
      state,
      access.organisation.id,
      code === 'member.verifier_is_maker'
        ? 'require_maker_checker_for_identity_verification'
        : 'require_maker_checker_for_member_applications',
    )
  ) {
    throw problem(403, code, 'A second person does this.');
  }
}

/** `MemberImporterExclusion`: who uploaded or approved an import verifies none of it. */
export function requireNotImporter(
  state: RunState,
  access: AccessContext,
  member: FakeMember,
): void {
  if (
    member.importedBy?.includes(access.membership.userId) &&
    makerCheckerRequired(
      state,
      access.organisation.id,
      'require_maker_checker_for_member_import_verification',
    )
  ) {
    throw problem(403, 'member.verifier_is_maker', 'Somebody else verifies these.');
  }
}

/** `POST …/verifications`: a number typed from its document is compared with the one recorded. */
async function verifyIdentifier(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [VERIFY]);
  for (const name of ['member_id', 'identifier_id']) {
    if (!UUID_PATTERN.test(context.params[name] ?? '')) throw invalidParameter(name);
  }
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['row_version', 'outcome', 'document_seen', 'document_number']);
  const rowVersion = versionOf(body);
  const outcome = (['VERIFIED', 'NOT_VERIFIED'] as const).find((known) => known === body.outcome);
  const documentSeen = Object.values(PROOFS).find((known) => known === body.document_seen);
  const typed = body.document_number;
  if (outcome === undefined || documentSeen === undefined) throw invalidBody();
  if (typed !== undefined && typed !== null && (typeof typed !== 'string' || typed.length > 254)) {
    throw invalidBody();
  }
  requireTenantContext(access);
  sendIdempotent(
    context,
    raw,
    () => {
      const member = mutableMember(context, access, VERIFY);
      if (member.importedBy) {
        requireNotImporter(context.state, access, member);
        const open: FakeMember['status'][] = ['ACTIVE', 'DORMANT', 'SUSPENDED'];
        requireState(member, rowVersion, open, 'member.verification_not_open');
      } else {
        requireSecondPerson(context.state, access, member, 'member.verifier_is_maker');
        requireState(member, rowVersion, ['SUBMITTED'], 'member.not_submitted');
      }
      const held = member.identifiers?.find(({ id }) => id === context.params.identifier_id);
      if (!held) throw problem(404, 'resource_not_found', 'The requested resource was not found.');
      const proof = PROOFS[held.type];
      if (proof === undefined) {
        throw problem(422, 'member.identifier_not_verifiable', 'No document to check.');
      }
      if (member.importedBy && held.verificationStatus === 'VERIFIED') {
        throw problem(409, 'member.identifier_already_verified', 'Already verified.');
      }
      if (proof !== documentSeen) {
        throw problem(422, 'member.document_not_matching', `Checked against a ${proof} only.`);
      }
      if (outcome === 'VERIFIED') {
        if (typeof typed !== 'string') {
          throw problem(422, 'member.document_number_required', 'Type the number.');
        }
        if (canonicalIdentifier(held.type, typed) !== held.value) {
          throw problem(422, 'member.identifier_mismatch', 'Not the number recorded.');
        }
      }
      held.verificationStatus = outcome === 'VERIFIED' ? 'VERIFIED' : 'FAILED';
      (member.identityChecks ??= []).push({
        id: randomUUID(),
        identifierId: held.id,
        outcome,
        documentSeen,
        verifiedBy: access.membership.userId,
        verifiedAt: new Date().toISOString(),
      });
      member.rowVersion += 1;
      member.updatedAt = new Date().toISOString();
      recordMemberEvent(context, access, member, 'member.identifier_verify');
      return mutationAnswer(member);
    },
    201,
  );
}

/** `GET …/verifications`: the newest first, and never a number. */
function verifications(context: RouteContext): void {
  const { member } = visibleMember(context);
  const id = context.params.identifier_id ?? '';
  if (!UUID_PATTERN.test(id)) throw invalidParameter('identifier_id');
  const checks = (member.identityChecks ?? []).filter(({ identifierId }) => identifierId === id);
  const page = pageOf(checks.reverse(), context.query);
  sendNamed(context, {
    ...page,
    items: page.items.map((check) => ({
      id: check.id,
      source: 'MANUAL',
      outcome: check.outcome,
      document_seen: check.documentSeen,
      external_reference: null,
      fallback_reason: null,
      verified_by: check.verifiedBy,
      verified_at: check.verifiedAt,
    })),
  });
}

/** `MemberReviewGate.requireVerified`: every number that a document proves. */
export function requireVerified(member: FakeMember): void {
  const open = member.identifiers?.find(
    ({ type, verificationStatus }) =>
      PROOFS[type] !== undefined && verificationStatus !== 'VERIFIED',
  );
  if (open) throw refusal(422, 'member.identifier_not_verified', open.type);
}

async function completeVerification(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [VERIFY]);
  if (!UUID_PATTERN.test(context.params.member_id ?? '')) throw invalidParameter('member_id');
  const raw = await readBody(context.req);
  const rowVersion = versionOf(objectBody(raw, ['row_version']));
  requireTenantContext(access);
  sendIdempotent(context, raw, () => {
    const member = mutableMember(context, access, VERIFY);
    requireSecondPerson(context.state, access, member, 'member.verifier_is_maker');
    requireState(member, rowVersion, ['SUBMITTED'], 'member.not_submitted');
    requireVerified(member);
    move(context, access, member, {
      transition: 'VERIFY',
      to: 'UNDER_REVIEW',
      action: 'member.complete_verification',
      reason: null,
    });
    return mutationAnswer(member);
  });
}

/** `lockedFor` in `MemberReviewService`: the decisions of a second person with `member.approve`. */
async function decide(
  context: RouteContext,
  { keys, states, code }: { keys: string[]; states: FakeMember['status'][]; code: string },
  step: (
    member: FakeMember,
    access: AccessContext,
    reason: string | null,
  ) => { transition: string; to: FakeMember['status']; action: string },
): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [APPROVE]);
  if (!UUID_PATTERN.test(context.params.member_id ?? '')) throw invalidParameter('member_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, keys);
  const rowVersion = versionOf(body);
  const reason = keys.includes('reason') ? required(body.reason, 500).trim() : null;
  requireTenantContext(access);
  sendIdempotent(context, raw, () => {
    const member = mutableMember(context, access, APPROVE);
    requireSecondPerson(context.state, access, member, 'member.checker_is_maker');
    requireState(member, rowVersion, states, code);
    move(context, access, member, { ...step(member, access, reason), reason });
    return mutationAnswer(member);
  });
}

/** Its numbers are free again, and nobody works or signs through it. */
function closeApplication(context: RouteContext, access: AccessContext, member: FakeMember): void {
  member.employments = [];
  member.signatories = [];
  member.closedOn = businessDateOf(context.state, access.organisation.id) ?? undefined;
}

const returnToDraft = (context: RouteContext) =>
  decide(
    context,
    {
      keys: ['row_version', 'reason'],
      states: ['SUBMITTED', 'UNDER_REVIEW'],
      code: 'member.not_returnable',
    },
    (member) => {
      for (const identifier of member.identifiers ?? [])
        identifier.verificationStatus = 'UNVERIFIED';
      return {
        transition: member.status === 'SUBMITTED' ? 'RETURN_UNVERIFIED' : 'RETURN',
        to: 'DRAFT',
        action: 'member.return',
      };
    },
  );

const UNDER_REVIEW = {
  states: ['UNDER_REVIEW'] as FakeMember['status'][],
  code: 'member.not_under_review',
};

const reject = (context: RouteContext) =>
  decide(context, { keys: ['row_version', 'reason'], ...UNDER_REVIEW }, (member, access) => {
    closeApplication(context, access, member);
    return { transition: 'REJECT', to: 'REJECTED', action: 'member.reject' };
  });

/** `requireStillApprovable`: the numbers are verified and nothing has expired. */
const approve = (context: RouteContext) =>
  decide(context, { keys: ['row_version'], ...UNDER_REVIEW }, (member, access) => {
    requireVerified(member);
    const today = businessDateOf(context.state, access.organisation.id);
    if (today === null) throw problem(409, BUSINESS_DATE_MISSING, 'No business date.');
    const past = (day: string | null | undefined) => Boolean(day) && isoOfWire(day ?? '') < today;
    const identifier = member.identifiers?.find(({ expiresOn }) => past(expiresOn));
    if (identifier) throw refusal(422, 'member.identifier_expired', identifier.type);
    const document = member.documents?.find(({ expiresOn }) => past(expiresOn));
    if (document) throw refusal(422, 'member.document_expired', document.type);
    return { transition: 'APPROVE', to: 'APPROVED', action: 'member.approve' };
  });

const referenceOf = (member: FakeMember) =>
  member.documents?.find(({ type }) => type === 'PROOF_OF_PAYMENT')?.paymentReference ?? null;

/** `MemberEntranceFee.problems`: what the member register can see that would refuse the posting. */
const feeProblems = (access: AccessContext, member: FakeMember, fee: number): string[] => [
  ...paymentProblems(access, member, fee),
  ...(access.claims.branchId === member.homeBranchId
    ? []
    : ['member.admission_branch_not_selected']),
];

/** A proof of payment, or money held for the applicant once receipts are the only way to pay. */
function paymentProblems(access: AccessContext, member: FakeMember, fee: number): string[] {
  if (!receiptsOnly(access.state, access.organisation.id)) {
    return referenceOf(member) === null ? ['member.payment_reference_missing'] : [];
  }
  return holdingBranch(access, member, fee) === undefined ? ['member.admission_fee_not_held'] : [];
}

const holdingBranch = (access: AccessContext, member: FakeMember, fee: number) =>
  [...heldFor(access, member.id)].find(([, held]) => held >= fee)?.[0];

/** `HeldForAdmission.settle`, but for what else the held money could pay. */
function settleFee(access: AccessContext, member: FakeMember, fee: number, today: string): void {
  const branchId = holdingBranch(access, member, fee);
  if (branchId === undefined) return;
  const reference = `entrance-fee:${member.id}`;
  keepReceipt(access, {
    ...{ channel: 'INTERNAL', branchId, accountId: null, sessionId: null, memberId: member.id },
    ...{ employerId: null, amount: String(fee), status: 'ALLOCATED', byPolicy: true, reference },
    parts: [
      {
        id: randomUUID(),
        type: 'FEE',
        reference,
        branchId: member.homeBranchId,
        amount: String(fee),
      },
    ],
    ...{ businessDate: today, valueDate: today, payer: null },
    recordedAt: new Date().toISOString(),
  });
}

const bylawsToday = (state: RunState, organisationId: string) => {
  const today = businessDateOf(state, organisationId);
  return today === null ? undefined : bylawsInForce(state, organisationId, today);
};

/** The by-laws an application was submitted under, or those in force while it is a draft. */
const feeBylaws = (state: RunState, member: FakeMember) =>
  (member.status === 'DRAFT'
    ? undefined
    : state.bylaws?.find(({ id }) => id === member.submittedBylawId)) ??
  bylawsToday(state, member.organisationId);

/** `GET /members/{id}/admission-fee` (`MemberAdmissionFeeQueryService`). */
function admissionFee(context: RouteContext): void {
  const { access, member } = visibleMember(context);
  const { state } = context;
  const answer = (over: Record<string, unknown>) => {
    sendNamed(context, {
      state: 'NONE',
      amount: null,
      currency_code: null,
      bylaw_version_number: null,
      payment_reference_recorded: false,
      problems: [],
      warnings: [],
      other_members_with_reference: 0,
      journal: null,
      ...over,
    });
  };
  const over = ['REJECTED', 'WITHDRAWN'].includes(member.status);
  if (over || (member.memberNumber !== null && !member.feeJournal)) {
    answer({});
    return;
  }
  const bylaws = feeBylaws(state, member);
  if (!bylaws) {
    const today = businessDateOf(state, access.organisation.id);
    answer({
      state: 'UNKNOWN',
      problems: [today === null ? BUSINESS_DATE_MISSING : BYLAWS_MISSING],
    });
    return;
  }
  const { amount, currency } = bylaws.parameters.entrance_fee;
  const charged = {
    amount,
    currency_code: currency,
    bylaw_version_number: bylaws.versionNumber,
  };
  const reference = referenceOf(member);
  if (member.feeJournal) {
    answer({
      ...charged,
      state: 'POSTED',
      payment_reference_recorded: reference !== null,
      journal: member.feeJournal,
    });
    return;
  }
  if (Number(amount) === 0) {
    answer(charged);
    return;
  }
  const others = (state.members ?? []).filter(
    (each) =>
      each.id !== member.id &&
      each.organisationId === member.organisationId &&
      reference !== null &&
      referenceOf(each) === reference,
  ).length;
  answer({
    ...charged,
    state: 'DUE',
    payment_reference_recorded: reference !== null,
    problems: feeProblems(access, member, Number(amount)),
    warnings: others > 0 ? ['PAYMENT_REFERENCE_ALREADY_USED'] : [],
    other_members_with_reference: others,
  });
}

/** `MemberAdmissionService.admit`: what can have changed since approval, then the number. */
const admit = (context: RouteContext) =>
  decide(
    context,
    { keys: ['row_version'], states: ['APPROVED'], code: 'member.not_approved' },
    (member, access) => {
      const organisationId = access.organisation.id;
      const today = businessDateOf(context.state, organisationId);
      if (today === null) throw problem(409, BUSINESS_DATE_MISSING, 'No business date.');
      const consent = (member.consents ?? []).findLast(({ purpose }) => purpose === 'PROCESSING');
      if (!consent?.granted) throw refusal(422, 'member.consent_required', null);
      const bylaws = bylawsInForce(context.state, organisationId, today);
      if (!bylaws) throw problem(409, BYLAWS_MISSING, 'No by-laws in force.');
      if (!bylaws.parameters.allowed_member_types.includes(member.memberType)) {
        throw refusal(422, 'member.member_type_not_allowed', null);
      }
      const [signatories] = signatoryProblems(context.state, member);
      if (signatories) throw refusal(422, signatories.code, signatories.item);
      const fee = (feeBylaws(context.state, member) ?? bylaws).parameters.entrance_fee;
      const charges = Number(fee.amount) > 0;
      const [unpaid] = charges ? feeProblems(access, member, Number(fee.amount)) : [];
      if (unpaid !== undefined) throw problem(409, unpaid, 'The fee is not payable.');
      if (context.state.entranceFeeRefusal !== undefined && charges) {
        throw problem(409, context.state.entranceFeeRefusal, 'The fee is not posted.');
      }
      const numbers = (context.state.members ?? [])
        .filter((each) => each.organisationId === organisationId)
        .map(({ memberNumber }) => Number(/(\d+)$/.exec(memberNumber ?? '')?.[1] ?? 0));
      member.memberNumber = `GF-${String(Math.max(0, ...numbers) + 1).padStart(6, '0')}`;
      member.admittedOn = today.split('-').reverse().join('-');
      if (charges) {
        if (receiptsOnly(context.state, organisationId)) {
          settleFee(access, member, Number(fee.amount), today);
        }
        member.feeJournal = {
          id: randomUUID(),
          reference: `JE-${member.memberNumber.slice(3)}`,
        };
      }
      return { transition: 'ADMIT', to: 'ACTIVE', action: 'member.admit' };
    },
  );

/** Gives up a draft or an approved application: its author with `member.capture`, anyone else, or an
 * author who no longer holds it, with `member.approve`. */
async function withdraw(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE, APPROVE]);
  if (!UUID_PATTERN.test(context.params.member_id ?? '')) throw invalidParameter('member_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['row_version', 'reason']);
  const rowVersion = versionOf(body);
  const reason = required(body.reason, 500).trim();
  requireTenantContext(access);
  sendIdempotent(context, raw, () => {
    const { member } = visibleMember(context);
    const own =
      member.createdBy === access.membership.userId &&
      canSee(branchVisibility(access, CAPTURE), member.homeBranchId);
    requireBranchPermission(access, own ? CAPTURE : APPROVE, member.homeBranchId);
    requireState(member, rowVersion, ['DRAFT', 'APPROVED'], 'member.not_withdrawable');
    closeApplication(context, access, member);
    move(context, access, member, {
      transition: member.status === 'DRAFT' ? 'WITHDRAW' : 'WITHDRAW_APPROVED',
      to: 'WITHDRAWN',
      action: 'member.withdraw',
      reason,
    });
    return mutationAnswer(member);
  });
}

/** Before `memberRoutes`, whose `/members/:member_id` would take `capture-options` for an id. */
export const memberApplicationRoutes: Route[] = [
  route('GET', `${PATH}/capture-options`, captureOptions),
  route('GET', `${PATH}/:member_id/readiness`, readiness),
  route('GET', `${PATH}/:member_id/transitions`, transitions),
  route('POST', `${PATH}/:member_id/submit`, submit),
  route('POST', `${PATH}/:member_id/withdraw`, withdraw),
  route('POST', `${PATH}/:member_id/complete-verification`, completeVerification),
  route('POST', `${PATH}/:member_id/return`, returnToDraft),
  route('POST', `${PATH}/:member_id/reject`, reject),
  route('POST', `${PATH}/:member_id/approve`, approve),
  route('POST', `${PATH}/:member_id/admit`, admit),
  route('GET', `${PATH}/:member_id/admission-fee`, admissionFee),
  route('POST', `${PATH}/:member_id/identifiers/:identifier_id/verifications`, verifyIdentifier),
  route('GET', `${PATH}/:member_id/identifiers/:identifier_id/verifications`, verifications),
];
