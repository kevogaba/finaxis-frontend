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
import type { AccessContext, BranchVisibility } from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import { objectBody, pageOf, problem, readBody, readRawBody } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type {
  FakeEmployment,
  FakeMember,
  FakeMemberAddress,
  FakeConsent,
  FakeMemberDocument,
  FakeMemberIdentifier,
  FakeMemberPerson,
  FakeRelatedParty,
  FakeSignatory,
  RunState,
} from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import { supportedLanguages } from './regulatory-profile.mts';

/**
 * The society's members (platform #532, V76, `MemberController`). Mirrors the platform's answers and
 * check order: the query's shape, the tenant context, where `member.view` is held, then the page.
 */

const VIEW = 'member.view';
const PATH = '/api/v1/members';
const STATUSES: readonly FakeMember['status'][] = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'ACTIVE',
  'DORMANT',
  'SUSPENDED',
  'EXITING',
  'EXITED',
  'REJECTED',
  'WITHDRAWN',
];

const TYPES: readonly FakeMember['memberType'][] = ['INDIVIDUAL', 'JOINT', 'GROUP', 'CORPORATE'];

export function requireView(access: AccessContext): BranchVisibility {
  requireTenantContext(access);
  const visibility = branchVisibility(access, VIEW);
  if (visibility !== 'all' && visibility.size === 0) {
    throw problem(403, 'forbidden', `Missing permission: ${VIEW}.`);
  }
  return visibility;
}

const STARTED = '2026-01-05T09:00:00Z';

/** The details of `[erased]` went at the last write. */
const erasedAt = (member: FakeMember) =>
  member.displayName === '[erased]' ? (member.updatedAt ?? STARTED) : null;

/** `MemberSummaryResponse`: no identifier and no date of birth, ever. */
function wireSummary({ branches }: RunState, member: FakeMember) {
  const branch = branches.find(({ id }) => id === member.homeBranchId);
  return {
    id: member.id,
    member_number: member.memberNumber,
    member_type: member.memberType,
    status: member.status,
    home_branch_id: member.homeBranchId,
    home_branch_code: branch?.code,
    home_branch_name: branch?.name,
    display_name: member.displayName,
    submitted_at: member.submittedAt ?? null,
    created_at: member.createdAt ?? STARTED,
    erased_at: erasedAt(member),
    row_version: member.rowVersion,
  };
}

/** By name, case ignored, then id: the platform's one order. */
const byName = (a: FakeMember, b: FakeMember) =>
  a.displayName.toLowerCase().localeCompare(b.displayName.toLowerCase()) ||
  a.id.localeCompare(b.id);

/** The lists somebody works through: the longest waiting first (`JooqMemberStore`). */
const WAITING = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED'];
const bySubmission = (a: FakeMember, b: FakeMember) =>
  (a.submittedAt ?? '').localeCompare(b.submittedAt ?? '') || a.id.localeCompare(b.id);

export const invalidParameter = (name: string) =>
  problem(400, 'invalid_parameter', `Invalid value for parameter '${name}'.`);

function list(context: RouteContext): void {
  const access = requireContext(context);
  const query = context.query;
  const status = query.get('status');
  const branchId = query.get('branch_id');
  const type = query.get('member_type');
  const mine = query.get('captured_by_me') ?? 'false';
  if (branchId !== null && !UUID_PATTERN.test(branchId)) throw invalidParameter('branch_id');
  if (status !== null && !STATUSES.some((known) => known === status)) {
    throw invalidParameter('status');
  }
  if (type !== null && !TYPES.some((known) => known === type)) {
    throw invalidParameter('member_type');
  }
  if (mine !== 'true' && mine !== 'false') throw invalidParameter('captured_by_me');
  const erased = query.get('include_erased') ?? 'false';
  if (erased !== 'true' && erased !== 'false') throw invalidParameter('include_erased');
  const visibility = requireView(access);
  // A branch the caller may not see is refused, an unknown one included, never an empty page.
  if (branchId !== null && !canSee(visibility, branchId)) {
    throw problem(403, 'forbidden', 'You are not permitted to perform this action.');
  }
  const rows = (context.state.members ?? [])
    .filter(
      (member) =>
        member.organisationId === access.organisation.id &&
        canSee(visibility, member.homeBranchId) &&
        (erased === 'true' || erasedAt(member) === null) &&
        (branchId === null || member.homeBranchId === branchId) &&
        (status === null || member.status === status) &&
        (type === null || member.memberType === type) &&
        (mine === 'false' || member.createdBy === access.membership.userId),
    )
    .sort(status !== null && WAITING.includes(status) ? bySubmission : byName);
  const page = pageOf(rows, query);
  sendNamed(context, {
    ...page,
    items: page.items.map((member) => wireSummary(context.state, member)),
  });
}

const IDENTIFIER_TYPES: readonly FakeMemberIdentifier['type'][] = [
  'NATIONAL_ID',
  'PASSPORT',
  'TAX_ID',
  'REGISTRATION_NUMBER',
  'PHONE',
  'EMAIL',
];

/**
 * The platform's canonical form of an identifier (`IdentifierNormalisation`), or `null` for text that
 * cannot be one. A phone number without a `+` is read as a Kenyan one, the tenant's country, with or
 * without its 254, so another country's number written without the `+` is refused.
 */
export function canonicalIdentifier(
  type: FakeMemberIdentifier['type'],
  raw: string,
): string | null {
  const shaped = (value: string, shape: RegExp) => (shape.test(value) ? value : null);
  const upper = raw.normalize('NFKC').toUpperCase();
  switch (type) {
    case 'EMAIL':
      return shaped(raw.trim().toLowerCase(), /^[^@\s]+@[^@\s]+$/);
    case 'PHONE': {
      const text = raw.normalize('NFKC').trim();
      if (!/^\+?[0-9 ().-]{3,30}$/.test(text)) return null;
      const digits = text.replace(/\D/g, '');
      if (text.startsWith('+')) return shaped(`+${digits}`, /^\+\d{9,15}$/);
      return shaped(`+254${digits.replace(/^(254(?=\d{9}$)|0)/, '')}`, /^\+254\d{7,10}$/);
    }
    case 'REGISTRATION_NUMBER':
      return shaped(upper.replace(/\s/g, ''), /^(?=.*[A-Z0-9])[A-Z0-9/.-]{4,30}$/);
    default:
      return shaped(upper.replace(/[\s-]/g, ''), /^[A-Z0-9]{4,30}$/);
  }
}

export const invalidBody = () => problem(400, 'validation_failed', 'Validation failed.');

/** The `member-search` policy, 30 a minute for one person. Counts this one. */
function countSearch(state: RunState): void {
  const now = Date.now();
  const recent = (state.memberSearchTimes ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= (state.memberSearchesPerMinute ?? 30)) {
    throw problem(429, 'rate_limit_exceeded', 'Too many requests.');
  }
  state.memberSearchTimes = [...recent, now];
}

/** An optional text of the body: absent or `null`, or 1 to `max` characters that are not blank. */
function boundedText(value: unknown, max: number): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.trim() === '' || value.length > max) throw invalidBody();
  return value;
}

/** `POST /members/search`, a `@BodyCarriedRead`: one criterion, every status, nothing kept. */
async function search(context: RouteContext): Promise<void> {
  countSearch(context.state);
  const access = requireContext(context);
  const body = objectBody(await readBody(context.req), [
    'member_number',
    'name',
    'identifier',
    'member_type',
    'page',
    'size',
  ]);
  const number = boundedText(body.member_number, 100)?.trim() ?? null;
  // Unlike the other two, a blank name passes the body's own validation and is refused as too short.
  const blankName = typeof body.name === 'string' && body.name.trim() === '';
  const name = blankName ? '' : (boundedText(body.name, 200)?.trim().toLowerCase() ?? null);
  const sought =
    body.identifier === undefined || body.identifier === null
      ? null
      : objectBody(body.identifier, ['identifier_type', 'value']);
  const type = IDENTIFIER_TYPES.find((known) => known === sought?.identifier_type);
  const value = boundedText(sought?.value, 254);
  if (sought && (type === undefined || value === null)) throw invalidBody();
  // Narrows the matches; not a criterion of its own.
  const memberType = oneOf(body.member_type, TYPES);

  const visibility = requireView(access);
  if ([number, name, sought].filter((criterion) => criterion !== null).length !== 1) {
    throw invalidParameter('criterion');
  }
  if (name !== null && Array.from(name).length < 3) throw invalidParameter('name');
  const canonical = type && value !== null ? canonicalIdentifier(type, value) : null;
  if (sought && canonical === null) {
    throw problem(422, 'member.identifier_invalid', 'The value is not a valid identifier.');
  }
  // The institution's index key is sealed by the same data key as the values.
  if (sought && context.state.memberKeysUnavailable) {
    throw problem(409, 'data_keys.unavailable', 'No usable data key.');
  }

  const rows = (context.state.members ?? [])
    .filter(
      (member) =>
        member.organisationId === access.organisation.id &&
        canSee(visibility, member.homeBranchId) &&
        (memberType === undefined || member.memberType === memberType) &&
        (number === null || member.memberNumber === number) &&
        (name === null || member.displayName.toLowerCase().includes(name)) &&
        (canonical === null ||
          (member.identifiers ?? []).some(
            (identifier) => identifier.type === type && identifier.value === canonical,
          )),
    )
    .sort(byName);
  const paging = new URLSearchParams();
  for (const key of ['page', 'size'] as const) {
    const given = body[key];
    if (typeof given === 'number') paging.set(key, String(given));
  }
  const page = pageOf(rows, paging);
  if (type) {
    recordAuditEvent(context.state, access, {
      entityType: 'MEMBER',
      entityId: null,
      action: 'member.identifier_search',
      reason: null,
      metadata: { identifierType: type, hitCount: String(rows.length) },
    });
  }
  sendNamed(context, {
    ...page,
    items: page.items.map((member) => wireSummary(context.state, member)),
  });
}

/** The member a record read names, after the platform's checks (`unseenMember`): only a tenant-wide
 * reader learns that an id is unknown. */
export function visibleMember(context: RouteContext): {
  access: AccessContext;
  member: FakeMember;
} {
  const access = requireContext(context);
  const memberId = context.params.member_id ?? '';
  if (!UUID_PATTERN.test(memberId)) throw invalidParameter('member_id');
  const visibility = requireView(access);
  const member = (context.state.members ?? []).find(
    (candidate) =>
      candidate.id === memberId &&
      candidate.organisationId === access.organisation.id &&
      canSee(visibility, candidate.homeBranchId),
  );
  if (!member) {
    throw visibility === 'all'
      ? problem(404, 'resource_not_found', 'The requested resource was not found.')
      : problem(403, 'forbidden', 'You are not permitted to perform this action.');
  }
  if (context.state.memberKeysUnavailable) {
    throw problem(409, 'data_keys.unavailable', 'No usable data key.');
  }
  return { access, member };
}

/** The platform's `maskTail`: at most the last four characters, never more than half. */
export function maskTail(value: string): string {
  const shown = Math.min(4, Math.floor(value.length / 2));
  return '*'.repeat(value.length - shown) + value.slice(value.length - shown);
}

export function maskIdentifier(identifier: Pick<FakeMemberIdentifier, 'type' | 'value'>): string {
  if (identifier.type !== 'EMAIL') return maskTail(identifier.value);
  const [name = '', domain = ''] = identifier.value.split('@');
  return `${name.length > 1 ? name.charAt(0) : ''}***@${domain}`;
}

/** Whole values are the author's, and only while the application is a draft. */
const seesWhole = (access: AccessContext, member: FakeMember) =>
  member.status === 'DRAFT' && member.createdBy === access.membership.userId;

export const wirePerson = (person: FakeMemberPerson) => ({
  first_name: person.firstName,
  middle_name: person.middleName ?? null,
  last_name: person.lastName,
  date_of_birth: person.dateOfBirth ?? null,
  place_of_birth: person.placeOfBirth ?? null,
  occupation: person.occupation ?? null,
  gender: person.gender ?? null,
  marital_status: person.maritalStatus ?? null,
  nationality: person.nationality ?? null,
});

export const wireAddress = (address: FakeMemberAddress) => ({
  address_type: address.type,
  line1: address.line1,
  line2: address.line2 ?? null,
  locality: address.locality ?? null,
  region: address.region ?? null,
  postal_code: address.postalCode ?? null,
  country_code: address.countryCode,
});

/** A related party but for their id, with what `whole` says about contacts and numbers. */
export function wireParty(party: Omit<FakeRelatedParty, 'id'>, whole: boolean) {
  const shown = (value: string | undefined) =>
    value === undefined ? null : whole ? value : maskTail(value);
  return {
    relation_kind: party.kind,
    full_name: party.fullName,
    relationship: party.relationship,
    contact: shown(party.contact),
    allocation_percent: party.allocationPercent ?? null,
    date_of_birth: party.dateOfBirth ?? null,
    guardian_name: party.guardianName ?? null,
    guardian_contact: shown(party.guardianContact),
    identification_type: party.identificationType ?? null,
    identification_number: shown(party.identificationNumber),
  };
}

function detail(context: RouteContext): void {
  const { member } = visibleMember(context);
  const [firstName = '', ...rest] = member.displayName.split(' ');
  // Only an individual has a person.
  const person: FakeMemberPerson | null =
    member.memberType === 'INDIVIDUAL'
      ? (member.person ?? { firstName, lastName: rest.join(' ') })
      : null;
  const summary = wireSummary(context.state, member);
  sendNamed(context, {
    ...summary,
    preferred_language: member.preferredLanguage ?? 'en',
    person: person && wirePerson(person),
    addresses: (member.addresses ?? []).map(wireAddress),
    updated_at: member.updatedAt ?? summary.created_at,
    created_by: member.createdBy,
    submitted_by: member.submittedBy ?? null,
    decided_by: null,
    status_reason: member.statusReason ?? null,
    pending_change_id:
      context.state.memberChanges?.find(
        ({ memberId, status }) => memberId === member.id && status === 'PENDING',
      )?.id ?? null,
    pending_status_request_id:
      context.state.statusRequests?.find(
        ({ memberId, status }) => memberId === member.id && status === 'PENDING',
      )?.id ?? null,
    open_exit_id:
      context.state.memberExits?.find(
        ({ memberId, status }) => memberId === member.id && status === 'REQUESTED',
      )?.id ?? null,
    import_batch_id: member.importBatchId ?? null,
    // Set exactly for a member who was admitted.
    admitted_on: member.memberNumber === null ? null : (member.admittedOn ?? '14-01-2026'),
  });
}

function identifiers(context: RouteContext): void {
  const { access, member } = visibleMember(context);
  const whole = seesWhole(access, member);
  sendNamed(context, {
    member_id: member.id,
    row_version: member.rowVersion,
    masked: !whole,
    identifiers: [...(member.identifiers ?? [])]
      .sort((a, b) => a.type.localeCompare(b.type))
      .map((identifier) => ({
        id: identifier.id,
        identifier_type: identifier.type,
        value: whole ? identifier.value : maskIdentifier(identifier),
        verification_status: identifier.verificationStatus,
        expires_on: identifier.expiresOn ?? null,
      })),
  });
}

function relatedParties(context: RouteContext): void {
  const { access, member } = visibleMember(context);
  const whole = seesWhole(access, member);
  sendNamed(context, {
    member_id: member.id,
    row_version: member.rowVersion,
    masked: !whole,
    related_parties: (member.relatedParties ?? []).map((party) => ({
      id: party.id,
      ...wireParty(party, whole),
    })),
  });
}

function employments(context: RouteContext): void {
  const { access, member } = visibleMember(context);
  const whole = seesWhole(access, member);
  sendNamed(context, {
    member_id: member.id,
    row_version: member.rowVersion,
    masked: !whole,
    employments: [...(member.employments ?? [])]
      .sort(
        (a, b) =>
          isoOfWire(a.fromDate).localeCompare(isoOfWire(b.fromDate)) || a.id.localeCompare(b.id),
      )
      .map((employment) => {
        const employer = context.state.employers?.find(({ id }) => id === employment.employerId);
        const number = employment.payrollNumber;
        return {
          id: employment.id,
          employer_id: employment.employerId,
          employer_code: employer?.code,
          employer_name: employer?.name,
          payroll_number: number === undefined ? null : whole ? number : maskTail(number),
          from_date: employment.fromDate,
          to_date: employment.toDate ?? null,
        };
      }),
  });
}

/** `MandateRule.requiredSignatories`: a joint member never needs fewer than two. */
export function requiredSignatories({ memberType, mandateRule }: FakeMember): number | undefined {
  if (memberType === 'INDIVIDUAL' || mandateRule === undefined) return undefined;
  const minimum = mandateRule === 'ANY_TWO' ? 2 : 1;
  return memberType === 'JOINT' ? Math.max(minimum, 2) : minimum;
}

export const countsForMandate = (member: FakeMember | undefined) =>
  member?.status === 'ACTIVE' || member?.status === 'DORMANT';

/** `MemberSignatoryQueryService`: by the signatory's id; no name or number of a branch the reader
 * may not view. */
function signatories(context: RouteContext): void {
  const { access, member } = visibleMember(context);
  const visibility = requireView(access);
  const rule = member.memberType === 'INDIVIDUAL' ? undefined : member.mandateRule;
  const needed = requiredSignatories(member);
  const listed = [...(member.signatories ?? [])]
    .sort((a, b) => a.memberId.localeCompare(b.memberId))
    .map(({ memberId, role }) => {
      const person = context.state.members?.find(({ id }) => id === memberId);
      const shown = person && canSee(visibility, person.homeBranchId) ? person : undefined;
      return {
        member_id: memberId,
        role,
        status: person?.status,
        counts_towards_mandate: countsForMandate(person),
        member_number: shown?.memberNumber ?? null,
        display_name: shown?.displayName ?? null,
      };
    });
  const counted = listed.filter((each) => each.counts_towards_mandate).length;
  sendNamed(context, {
    member_id: member.id,
    row_version: member.rowVersion,
    mandate_rule: rule ?? null,
    required_signatories: needed ?? null,
    counted_signatories: counted,
    mandate_satisfied: needed !== undefined && counted >= needed,
    signatories: listed,
  });
}

/** `GET /members/{id}/mandates`: the members this one signs for, in branches the reader may view. */
function mandates(context: RouteContext): void {
  const { access, member } = visibleMember(context);
  const visibility = requireView(access);
  const signsFor = (context.state.members ?? [])
    .filter(
      (other) =>
        other.organisationId === access.organisation.id &&
        canSee(visibility, other.homeBranchId) &&
        other.signatories?.some(({ memberId }) => memberId === member.id),
    )
    .sort(byName);
  const page = pageOf(signsFor, context.query);
  sendNamed(context, {
    ...page,
    items: page.items.map((other) => ({
      member_id: other.id,
      member_type: other.memberType,
      status: other.status,
      member_number: other.memberNumber,
      display_name: other.displayName,
      mandate_rule: other.mandateRule ?? null,
      role: other.signatories?.find(({ memberId }) => memberId === member.id)?.role,
    })),
  });
}

export const CAPTURE = 'member.capture';
const PERSON_KEYS = [
  'first_name',
  'middle_name',
  'last_name',
  'date_of_birth',
  'place_of_birth',
  'occupation',
  'gender',
  'marital_status',
  'nationality',
] as const;
const ADDRESS_KEYS = [
  'address_type',
  'line1',
  'line2',
  'locality',
  'region',
  'postal_code',
  'country_code',
] as const;
const GENDERS = ['FEMALE', 'MALE', 'OTHER', 'UNDISCLOSED'];
const MARITAL = ['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED', 'SEPARATED', 'UNDISCLOSED'];

/** An optional value of a closed set or a pattern (`null` and absent are the same). */
function matching(value: unknown, accepts: (text: string) => boolean): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || !accepts(value)) throw invalidBody();
  return value;
}
const oneOf = (value: unknown, known: readonly string[]) =>
  matching(value, (text) => known.includes(text));

export function required(value: unknown, max: number): string {
  const text = boundedText(value, max);
  if (text === null) throw invalidBody();
  return text;
}

/** A wire `dd-MM-yyyy` date that exists. */
export function isWireDate(text: string): boolean {
  const [day, month, year] = text.split('-');
  const iso = `${year ?? ''}-${month ?? ''}-${day ?? ''}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso;
}
const wireDate = (value: unknown) => matching(value, isWireDate);

export const isoOfWire = (wire: string) => wire.split('-').reverse().join('-');

export interface DraftBody {
  homeBranchId: string;
  preferredLanguage: string | undefined;
  person: FakeMemberPerson | undefined;
  /** What a joint, group or corporate member is called. */
  name: string | undefined;
  addresses: FakeMemberAddress[];
}

const alpha2 = (text: string) => /^[A-Z]{2}$/.test(text);

export function statedPerson(value: unknown): FakeMemberPerson {
  const person = objectBody(value, PERSON_KEYS);
  const dateOfBirth = wireDate(person.date_of_birth);
  if (dateOfBirth && isoOfWire(dateOfBirth) > new Date().toISOString().slice(0, 10)) {
    throw invalidBody();
  }
  return {
    firstName: required(person.first_name, 100),
    middleName: boundedText(person.middle_name, 100) ?? undefined,
    lastName: required(person.last_name, 100),
    dateOfBirth,
    placeOfBirth: boundedText(person.place_of_birth, 100) ?? undefined,
    occupation: boundedText(person.occupation, 100) ?? undefined,
    gender: oneOf(person.gender, GENDERS),
    maritalStatus: oneOf(person.marital_status, MARITAL),
    nationality: matching(person.nationality, alpha2),
  };
}

export function statedAddresses(listed: unknown): FakeMemberAddress[] {
  if (!Array.isArray(listed) || listed.length > 2) throw invalidBody();
  return listed.map((item: unknown) => {
    const address = objectBody(item, ADDRESS_KEYS);
    const type = address.address_type;
    const countryCode = matching(address.country_code, alpha2);
    if ((type !== 'PHYSICAL' && type !== 'POSTAL') || countryCode === undefined) {
      throw invalidBody();
    }
    return {
      type,
      line1: required(address.line1, 200),
      line2: boundedText(address.line2, 200) ?? undefined,
      locality: boundedText(address.locality, 100) ?? undefined,
      region: boundedText(address.region, 100) ?? undefined,
      postalCode: boundedText(address.postal_code, 20) ?? undefined,
      countryCode,
    };
  });
}

export const statedLanguage = (value: unknown) =>
  matching(value, (text) => /^[a-z]{2}$/.test(text));

export const statedName = (value: unknown) => boundedText(value, 200) ?? undefined;

/** The request's own validation (`MemberApiDtos`): every failure is one 400 that names nothing. */
function draftBody(body: Record<string, unknown>): DraftBody {
  const homeBranchId = body.home_branch_id;
  if (typeof homeBranchId !== 'string' || !UUID_PATTERN.test(homeBranchId)) throw invalidBody();
  return {
    homeBranchId,
    preferredLanguage: statedLanguage(body.preferred_language),
    name: statedName(body.name),
    person: (body.person ?? undefined) === undefined ? undefined : statedPerson(body.person),
    addresses: statedAddresses(body.addresses ?? []),
  };
}

export function requireActiveBranch(
  context: RouteContext,
  access: AccessContext,
  branchId: string,
): void {
  const active = context.state.branches.some(
    (branch) =>
      branch.id === branchId &&
      branch.organisationId === access.organisation.id &&
      branch.status === 'ACTIVE',
  );
  if (!active) {
    throw problem(422, 'member.home_branch_not_active', 'The home branch must be active.');
  }
}

/** `MemberDraftRules.detailsOf`: what the register accepts beyond the request's shape. */
export function detailsOf(
  state: RunState,
  { organisation }: AccessContext,
  type: FakeMember['memberType'],
  draft: DraftBody,
): Partial<FakeMember> & { displayName: string } {
  if (new Set(draft.addresses.map(({ type }) => type)).size !== draft.addresses.length) {
    throw problem(422, 'member.duplicate_address_type', 'At most one address of each type.');
  }
  const { person, name } = draft;
  if (type === 'INDIVIDUAL' ? !person || name !== undefined : person || name === undefined) {
    throw problem(422, 'member.details_not_for_type', 'The details are not for this type.');
  }
  const displayName =
    name?.trim() ??
    [person?.firstName, person?.middleName, person?.lastName].filter(Boolean).join(' ');
  if (Array.from(displayName).length > 200) {
    throw problem(422, 'member.display_name_too_long', 'The names together are too long.');
  }
  const language = draft.preferredLanguage ?? 'en';
  if (language !== 'en') {
    if (businessDateOf(state, organisation.id) === null) {
      throw problem(409, 'member.business_date_missing', 'No business date.');
    }
    if (!organisation.regulatoryPackCode) {
      throw problem(409, 'regulatory.binding_missing', 'No regulatory pack binding in force.');
    }
    if (!supportedLanguages(state).includes(language)) {
      throw problem(422, 'member.language_not_supported', 'The language is not supported.');
    }
  }
  return {
    homeBranchId: draft.homeBranchId,
    displayName,
    preferredLanguage: language,
    person: draft.person,
    addresses: draft.addresses,
  };
}

export const mutationAnswer = (member: FakeMember) => ({
  id: member.id,
  status: member.status,
  row_version: member.rowVersion,
});

export function recordMemberEvent(
  context: RouteContext,
  access: AccessContext,
  member: FakeMember,
  action: string,
): void {
  recordAuditEvent(context.state, access, {
    entityType: 'MEMBER',
    entityId: member.id,
    action,
    reason: null,
  });
}

/** The by-law version in force on an ISO day, if there is one. */
export const bylawsInForce = (state: RunState, organisationId: string, day: string) =>
  (state.bylaws ?? []).find(
    (version) =>
      version.organisationId === organisationId &&
      (version.status === 'APPROVED' || version.status === 'SUPERSEDED') &&
      version.effectiveFrom <= day &&
      (version.effectiveTo === null || version.effectiveTo >= day),
  );

/** `MemberDraftRules.requireAdmittedType`: the by-laws in force on the business date say who may
 * apply. An institution without either still takes an individual. */
function requireAdmittedType(
  state: RunState,
  { organisation }: AccessContext,
  type: FakeMember['memberType'],
): void {
  const today = businessDateOf(state, organisation.id);
  if (today === null) {
    if (type === 'INDIVIDUAL') return;
    throw problem(409, 'member.business_date_missing', 'No business date.');
  }
  const inForce = bylawsInForce(state, organisation.id, today);
  if (!inForce) {
    if (type === 'INDIVIDUAL') return;
    throw problem(409, 'member.bylaw_version_missing', 'No by-laws in force.');
  }
  if (!inForce.parameters.allowed_member_types.includes(type)) {
    throw problem(422, 'member.member_type_not_allowed', 'The by-laws do not admit it.');
  }
}

/** `POST /members`: a DRAFT, by the person who becomes its author. */
async function capture(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  const raw = await readBody(context.req);
  const body = objectBody(raw, [
    'member_type',
    'home_branch_id',
    'preferred_language',
    'person',
    'name',
    'addresses',
  ]);
  const type = TYPES.find((known) => known === body.member_type);
  if (type === undefined) throw invalidBody();
  const draft = draftBody(body);
  requireTenantContext(access);
  sendIdempotent(
    context,
    raw,
    () => {
      requireBranchPermission(access, CAPTURE, draft.homeBranchId);
      requireAdmittedType(context.state, access, type);
      requireActiveBranch(context, access, draft.homeBranchId);
      const now = new Date().toISOString();
      const member: FakeMember = {
        id: randomUUID(),
        organisationId: access.organisation.id,
        memberNumber: null,
        memberType: type,
        status: 'DRAFT',
        homeBranchId: draft.homeBranchId,
        createdBy: access.membership.userId,
        rowVersion: 0,
        createdAt: now,
        updatedAt: now,
        ...detailsOf(context.state, access, type, draft),
      };
      (context.state.members ??= []).push(member);
      recordMemberEvent(context, access, member, 'member.capture');
      return mutationAnswer(member);
    },
    201,
  );
}

/** `MemberDraftLock.lock`: the draft a write is about to change, for its author, as they read it. */
/** The member behind a mutation of `code`, in the branches the caller holds it at. */
export function mutableMember(
  { state, params }: RouteContext,
  access: AccessContext,
  code: string,
): FakeMember {
  const visibility = mutationVisibility(access, code);
  const member = (state.members ?? []).find(
    (candidate) =>
      candidate.id === params.member_id &&
      candidate.organisationId === access.organisation.id &&
      canSee(visibility, candidate.homeBranchId),
  );
  if (!member) {
    throw visibility === 'all'
      ? problem(404, 'resource_not_found', 'The requested resource was not found.')
      : problem(403, 'forbidden', 'You are not permitted to perform this action.');
  }
  return member;
}

export function lockDraft(
  context: RouteContext,
  access: AccessContext,
  rowVersion: number,
): FakeMember {
  const member = mutableMember(context, access, CAPTURE);
  if (member.createdBy !== access.membership.userId) {
    throw problem(403, 'member.not_author', 'Only the person who captured it may amend it.');
  }
  if (member.status !== 'DRAFT') {
    throw problem(409, 'member.not_draft', 'Only a draft member can be amended.');
  }
  if (member.rowVersion !== rowVersion) {
    throw problem(409, 'member.stale', 'The member changed since it was read.');
  }
  return member;
}

export function versionOf(body: Record<string, unknown>): number {
  const version = body.row_version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) throw invalidBody();
  return version;
}

/** `PUT /members/{id}`: replaces the draft; an optional value that is left out is cleared. */
async function amend(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  if (!UUID_PATTERN.test(context.params.member_id ?? '')) throw invalidParameter('member_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, [
    'row_version',
    'home_branch_id',
    'preferred_language',
    'person',
    'name',
    'addresses',
  ]);
  const rowVersion = versionOf(body);
  const draft = draftBody(body);
  requireTenantContext(access);
  sendIdempotent(context, raw, () => {
    const member = lockDraft(context, access, rowVersion);
    if (draft.homeBranchId !== member.homeBranchId) {
      requireBranchPermission(access, CAPTURE, draft.homeBranchId);
      requireActiveBranch(context, access, draft.homeBranchId);
    }
    Object.assign(member, detailsOf(context.state, access, member.memberType, draft), {
      rowVersion: member.rowVersion + 1,
      updatedAt: new Date().toISOString(),
    });
    recordMemberEvent(context, access, member, 'member.amend');
    return mutationAnswer(member);
  });
}

const IDENTIFIER_KEYS = ['identifier_type', 'value', 'expires_on'] as const;

/** `IdentifierType.allowedFor`. */
function mayHold(member: FakeMember['memberType'], type: FakeMemberIdentifier['type']): boolean {
  if (member === 'INDIVIDUAL') return type !== 'REGISTRATION_NUMBER';
  if (member === 'JOINT') return type === 'EMAIL';
  return type !== 'NATIONAL_ID' && type !== 'PASSPORT';
}

/**
 * `PUT /members/{id}/identifiers`: the whole set a draft is to hold. An unchanged identifier keeps
 * its row. Another member's equal number is not looked for: that happens at submission.
 */
export function statedIdentifiers(listed: unknown) {
  if (!Array.isArray(listed) || listed.length > 6) throw invalidBody();
  return listed.map((item: unknown) => {
    const identifier = objectBody(item, IDENTIFIER_KEYS);
    const type = IDENTIFIER_TYPES.find((known) => known === identifier.identifier_type);
    if (type === undefined) throw invalidBody();
    return {
      type,
      value: required(identifier.value, 254),
      expiresOn: wireDate(identifier.expires_on),
    };
  });
}

/** What the set becomes, once every entry is one the platform takes. */
export function plannedIdentifiers(
  context: RouteContext,
  access: AccessContext,
  member: FakeMember,
  stated: ReturnType<typeof statedIdentifiers>,
) {
  const refuseFirst = (
    code: string,
    breaks: (each: (typeof stated)[number], at: number) => boolean,
  ) => {
    const at = stated.findIndex(breaks);
    if (at !== -1) throw entryRefusal(`member.${code}`, 'identifiers', at);
  };
  refuseFirst('identifier_type_repeated', ({ type }, at) =>
    stated.slice(0, at).some((earlier) => earlier.type === type),
  );
  refuseFirst('identifier_type_not_allowed', ({ type }) => !mayHold(member.memberType, type));
  refuseFirst(
    'identifier_expiry_not_allowed',
    ({ type, expiresOn }) =>
      expiresOn !== undefined && type !== 'NATIONAL_ID' && type !== 'PASSPORT',
  );
  const wanted = stated.map(({ type, value, expiresOn }, at) => {
    const canonical = canonicalIdentifier(type, value);
    if (canonical === null) {
      throw entryRefusal('member.identifier_invalid', 'identifiers', at);
    }
    return { type, value: canonical, expiresOn };
  });
  if (context.state.memberKeysUnavailable) {
    throw problem(409, 'data_keys.unavailable', 'No usable data key.');
  }
  return wanted;
}

async function replaceIdentifiers(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  if (!UUID_PATTERN.test(context.params.member_id ?? '')) throw invalidParameter('member_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['row_version', 'identifiers']);
  const rowVersion = versionOf(body);
  const stated = statedIdentifiers(body.identifiers);
  requireTenantContext(access);
  sendIdempotent(context, raw, () => {
    const member = lockDraft(context, access, rowVersion);
    const wanted = plannedIdentifiers(context, access, member, stated);
    member.identifiers = wanted.map(
      (next) =>
        member.identifiers?.find(
          (held) =>
            held.type === next.type &&
            held.value === next.value &&
            held.expiresOn === next.expiresOn,
        ) ?? { id: randomUUID(), verificationStatus: 'UNVERIFIED', ...next },
    );
    member.rowVersion += 1;
    member.updatedAt = new Date().toISOString();
    recordMemberEvent(context, access, member, 'member.identifiers_replace');
    return mutationAnswer(member);
  });
}

/** A refusal about one entry of the request names its place, never a value (MG-8). */
const entryRefusal = (code: string, set: string, index: number, status = 422) =>
  problem(status, code, 'An entry is not accepted.', [
    { field: `${set}[${index}]`, code, message: 'An entry is not accepted.' },
  ]);

const PARTY_KEYS = [
  'relation_kind',
  'full_name',
  'relationship',
  'contact',
  'allocation_percent',
  'date_of_birth',
  'guardian_name',
  'guardian_contact',
  'identification_type',
  'identification_number',
] as const;

/** Whether somebody born on a wire date is under eighteen on an ISO day (`LocalDate.plusYears(18)`). */
export function isMinor(born: string, day: string): boolean {
  const [year = 0, month = 1, date = 1] = isoOfWire(born).split('-').map(Number);
  const birthday = new Date(Date.UTC(year + 18, month - 1, date));
  // A leap day has no birthday in most years: the last of February stands in.
  if (birthday.getUTCMonth() !== month - 1) birthday.setUTCDate(0);
  return birthday.toISOString().slice(0, 10) > day;
}

/** `relatedPartyViolation` for one person, in the platform's order. */
function partyRefusal(
  party: FakeRelatedParty,
  share: string | undefined,
  businessDate: () => string,
): string | null {
  if (party.kind !== 'NOMINEE') {
    if (share !== undefined) return 'member.allocation_not_allowed';
  } else {
    if (share === undefined || !party.contact || !party.dateOfBirth) {
      return 'member.nominee_incomplete';
    }
    const value = Number(share);
    if (value <= 0 || value > 100 || /\.\d\d\d*[1-9]/.test(share)) {
      return 'member.allocation_invalid';
    }
  }
  if (!party.guardianName !== !party.guardianContact) return 'member.guardian_incomplete';
  if (!party.identificationType !== !party.identificationNumber) {
    return 'member.identification_incomplete';
  }
  return party.kind === 'NOMINEE' &&
    party.dateOfBirth &&
    !party.guardianName &&
    isMinor(party.dateOfBirth, isoOfWire(businessDate()))
    ? 'member.guardian_required'
    : null;
}

/** What an entry of a member's set says, but for its id. */
export const statementOf = (entry: object) =>
  JSON.stringify(
    Object.entries(entry)
      .filter(([field, value]) => field !== 'id' && value)
      .sort(),
  );

/** `PUT /members/{id}/related-parties`: everybody a draft is to have. */
export function statedParties(listed: unknown) {
  if (!Array.isArray(listed) || listed.length > 20) throw invalidBody();
  return listed.map((item: unknown) => {
    const party = objectBody(item, PARTY_KEYS);
    const kind = (['NEXT_OF_KIN', 'NOMINEE', 'BENEFICIARY'] as const).find(
      (known) => known === party.relation_kind,
    );
    const dateOfBirth = wireDate(party.date_of_birth);
    if (
      kind === undefined ||
      (dateOfBirth && isoOfWire(dateOfBirth) > new Date().toISOString().slice(0, 10))
    ) {
      throw invalidBody();
    }
    const share = matching(party.allocation_percent, (text) => /^\d{1,3}(\.\d{1,6})?$/.test(text));
    const identificationType = (['NATIONAL_ID', 'PASSPORT', 'BIRTH_CERTIFICATE'] as const).find(
      (known) => known === party.identification_type,
    );
    if (party.identification_type && identificationType === undefined) throw invalidBody();
    return {
      share,
      party: {
        id: randomUUID(),
        kind,
        fullName: required(party.full_name, 200).trim(),
        relationship: required(party.relationship, 60).trim(),
        contact: boundedText(party.contact, 200)?.trim(),
        dateOfBirth,
        guardianName: boundedText(party.guardian_name, 200)?.trim(),
        guardianContact: boundedText(party.guardian_contact, 200)?.trim(),
        identificationType,
        identificationNumber: boundedText(party.identification_number, 40) ?? undefined,
      } satisfies FakeRelatedParty,
    };
  });
}

/** What the set becomes, once every entry is one the platform takes. */
export function plannedParties(
  context: RouteContext,
  access: AccessContext,
  member: FakeMember,
  stated: readonly { party: FakeRelatedParty; share: string | undefined }[],
) {
  const parties = stated.map(({ party, share }, at) => {
    const { identificationType: type, identificationNumber: number } = party;
    if (!type || !number) return { party, share };
    const canonical = canonicalIdentifier(
      type === 'BIRTH_CERTIFICATE' ? 'REGISTRATION_NUMBER' : type,
      number,
    );
    if (canonical === null) {
      throw entryRefusal('member.identification_invalid', 'related_parties', at);
    }
    return { party: { ...party, identificationNumber: canonical }, share };
  });
  const businessDate = () => {
    const current = context.state.businessDates.find(
      (candidate) => candidate.organisationId === access.organisation.id,
    );
    if (!current) throw problem(409, 'member.business_date_missing', 'No business date.');
    return current.date;
  };
  for (const [at, { party, share }] of parties.entries()) {
    const code = partyRefusal(party, share, businessDate);
    if (code) throw entryRefusal(code, 'related_parties', at);
  }
  const hundredths = parties.reduce(
    (total, { share }) => total + Math.round(Number(share ?? 0) * 100),
    0,
  );
  if (hundredths > 10_000) {
    throw problem(422, 'member.allocation_exceeded', 'The shares total more than 100.00.');
  }
  if (context.state.memberKeysUnavailable) {
    throw problem(409, 'data_keys.unavailable', 'No usable data key.');
  }
  return parties.map(({ party, share }) => ({
    ...party,
    ...(share === undefined ? {} : { allocationPercent: Number(share).toFixed(2) }),
  }));
}

async function replaceRelatedParties(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  if (!UUID_PATTERN.test(context.params.member_id ?? '')) throw invalidParameter('member_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['row_version', 'related_parties']);
  const rowVersion = versionOf(body);
  const stated = statedParties(body.related_parties);
  requireTenantContext(access);
  sendIdempotent(context, raw, () => {
    const member = lockDraft(context, access, rowVersion);
    const wanted = plannedParties(context, access, member, stated);
    // Somebody stated as they are recorded keeps their row; a change is a new person, read last.
    const ended = [...(member.relatedParties ?? [])];
    const added = wanted.filter((party) => {
      const index = ended.findIndex((stored) => statementOf(stored) === statementOf(party));
      if (index !== -1) ended.splice(index, 1);
      return index === -1;
    });
    member.relatedParties = [
      ...(member.relatedParties ?? []).filter((stored) => !ended.includes(stored)),
      ...added,
    ];
    member.rowVersion += 1;
    member.updatedAt = new Date().toISOString();
    recordMemberEvent(context, access, member, 'member.related_parties_replace');
    return mutationAnswer(member);
  });
}

const EMPLOYMENT_KEYS = ['employer_id', 'payroll_number', 'from_date', 'to_date'] as const;
const PAYROLL_NUMBER = /^(?=.*[A-Z0-9])[A-Z0-9/.-]{1,40}$/;

const lastDay = (employment: Pick<FakeEmployment, 'toDate'>) =>
  employment.toDate ? isoOfWire(employment.toDate) : '9999-12-31';
const shareADay = (
  a: Pick<FakeEmployment, 'fromDate' | 'toDate'>,
  b: Pick<FakeEmployment, 'fromDate' | 'toDate'>,
) => isoOfWire(a.fromDate) <= lastDay(b) && isoOfWire(b.fromDate) <= lastDay(a);

/** `PUT /members/{id}/employments`: every employment a draft is to have (`MemberEmploymentRules`). */
export function statedEmployments(listed: unknown) {
  if (!Array.isArray(listed) || listed.length > 20) throw invalidBody();
  return listed.map((item: unknown) => {
    const employment = objectBody(item, EMPLOYMENT_KEYS);
    const employerId = matching(employment.employer_id, (text) => UUID_PATTERN.test(text));
    const fromDate = wireDate(employment.from_date);
    if (employerId === undefined || fromDate === undefined) throw invalidBody();
    return {
      employerId,
      payrollNumber: boundedText(employment.payroll_number, 60) ?? undefined,
      fromDate,
      toDate: wireDate(employment.to_date),
    };
  });
}

/** What the set becomes, once every entry is one the platform takes. */
export function plannedEmployments(
  context: RouteContext,
  access: AccessContext,
  member: FakeMember,
  stated: ReturnType<typeof statedEmployments>,
) {
  if (member.memberType !== 'INDIVIDUAL' && stated.length > 0) {
    throw problem(422, 'member.employment_not_allowed', 'Only an individual has employments.');
  }
  const refuseAt = (code: string, at: number, status = 422) => {
    if (at !== -1) throw entryRefusal(`member.${code}`, 'employments', at, status);
  };
  refuseAt(
    'employment_period_invalid',
    stated.findIndex((each) => lastDay(each) < isoOfWire(each.fromDate)),
  );
  // The later of the two periods is the one named.
  refuseAt(
    'employment_periods_overlap',
    stated.findIndex((each, index) =>
      stated.some(
        (other, at) =>
          at !== index &&
          other.employerId === each.employerId &&
          shareADay(each, other) &&
          isoOfWire(other.fromDate) <= isoOfWire(each.fromDate) &&
          (other.fromDate !== each.fromDate || at < index),
      ),
    ),
  );
  const wanted = stated.map((each) => ({
    ...each,
    payrollNumber: each.payrollNumber?.replace(/\s+/g, '').toUpperCase(),
  }));
  refuseAt(
    'payroll_number_invalid',
    wanted.findIndex(({ payrollNumber: n }) => n !== undefined && !PAYROLL_NUMBER.test(n)),
  );
  if (context.state.memberKeysUnavailable) {
    throw problem(409, 'data_keys.unavailable', 'No usable data key.');
  }
  const held = member.employments ?? [];
  for (const [at, each] of wanted.entries()) {
    const employer = context.state.employers?.find(
      ({ id, organisationId }) =>
        id === each.employerId && organisationId === access.organisation.id,
    );
    if (employer?.status === 'ACTIVE') continue;
    // One recorded before its employer closed may be kept, corrected or ended sooner.
    const kept =
      employer?.status === 'INACTIVE' &&
      held.some(
        (stored) =>
          stored.employerId === each.employerId &&
          stored.fromDate === each.fromDate &&
          lastDay(each) <= lastDay(stored),
      );
    if (!kept) refuseAt('employment_employer_unavailable', at);
  }
  const elsewhere = (context.state.members ?? [])
    .filter((other) => other.id !== member.id && other.organisationId === member.organisationId)
    .flatMap((other) => other.employments ?? []);
  const taken = wanted.findIndex(
    (each) =>
      each.payrollNumber !== undefined &&
      elsewhere.some(
        (other) =>
          other.employerId === each.employerId &&
          other.payrollNumber === each.payrollNumber &&
          shareADay(each, other),
      ),
  );
  refuseAt('payroll_number_duplicate', taken, 409);
  return wanted;
}

async function replaceEmployments(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  if (!UUID_PATTERN.test(context.params.member_id ?? '')) throw invalidParameter('member_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['row_version', 'employments']);
  const rowVersion = versionOf(body);
  const stated = statedEmployments(body.employments);
  requireTenantContext(access);
  sendIdempotent(context, raw, () => {
    const member = lockDraft(context, access, rowVersion);
    const wanted = plannedEmployments(context, access, member, stated);
    const held = member.employments ?? [];
    member.employments = wanted.map(
      (each) =>
        held.find(
          (stored) =>
            stored.employerId === each.employerId &&
            stored.payrollNumber === each.payrollNumber &&
            stored.fromDate === each.fromDate &&
            stored.toDate === each.toDate,
        ) ?? { id: randomUUID(), ...each },
    );
    member.rowVersion += 1;
    member.updatedAt = new Date().toISOString();
    recordMemberEvent(context, access, member, 'member.employments_replace');
    return mutationAnswer(member);
  });
}

/** `PUT /members/{id}/signatories`: the rule and everybody who signs (`MemberSignatoryService`). */
export type FakeMandate = Required<Pick<FakeMember, 'mandateRule' | 'signatories'>>;

export function statedMandate(body: Record<string, unknown>): FakeMandate {
  const rule = (['ANY_ONE', 'ANY_TWO', 'ALL'] as const).find(
    (known) => known === body.mandate_rule,
  );
  const listed = body.signatories;
  if (rule === undefined || !Array.isArray(listed) || listed.length > 50) throw invalidBody();
  const stated = listed.map((item: unknown): FakeSignatory => {
    const signatory = objectBody(item, ['member_id', 'role']);
    const memberId = matching(signatory.member_id, (text) => UUID_PATTERN.test(text));
    if (memberId === undefined) throw invalidBody();
    return { memberId, role: required(signatory.role, 60).trim() };
  });
  return { mandateRule: rule, signatories: stated };
}

/** `set`: where a refusal names a signatory, one level down inside a change. */
export function requireSignatories(
  { state }: RouteContext,
  access: AccessContext,
  member: FakeMember,
  stated: readonly FakeSignatory[],
  set = 'signatories',
): void {
  if (member.memberType === 'INDIVIDUAL') {
    throw problem(422, 'member.signatories_not_allowed', 'An individual has no signatories.');
  }
  const repeated = stated.findIndex(({ memberId }, at) =>
    stated.slice(0, at).some((earlier) => earlier.memberId === memberId),
  );
  if (repeated !== -1) throw entryRefusal('member.signatory_repeated', set, repeated);
  const ineligible = stated.findIndex(
    ({ memberId }) =>
      !state.members?.some(
        (person) =>
          person.id === memberId &&
          person.organisationId === access.organisation.id &&
          person.memberType === 'INDIVIDUAL',
      ),
  );
  if (ineligible !== -1) throw entryRefusal('member.signatory_not_eligible', set, ineligible);
}

async function replaceSignatories(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  if (!UUID_PATTERN.test(context.params.member_id ?? '')) throw invalidParameter('member_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['row_version', 'mandate_rule', 'signatories']);
  const rowVersion = versionOf(body);
  const mandate = statedMandate(body);
  requireTenantContext(access);
  sendIdempotent(context, raw, () => {
    const member = lockDraft(context, access, rowVersion);
    requireSignatories(context, access, member, mandate.signatories);
    Object.assign(member, mandate);
    member.rowVersion += 1;
    member.updatedAt = new Date().toISOString();
    recordMemberEvent(context, access, member, 'member.signatories_replace');
    return mutationAnswer(member);
  });
}

const DOCUMENT_VIEW = 'member_document.view';
/** `DocumentType`: how many of each a member holds at once; the last two only in later steps. */
export const DOCUMENT_LIMITS: Record<string, number> = {
  PHOTO: 1,
  SIGNATURE: 1,
  ID_SCAN: 5,
  PROOF_OF_PAYMENT: 5,
  REGISTRATION_CERTIFICATE: 5,
  MANDATE: 5,
  ADMISSION_PERMISSION: 5,
  DEATH_RECORD: 0,
  SIGNED_FORM: 0,
};
/** The first bytes each kind of file starts with. */
export const FILE_STARTS: Record<string, readonly number[]> = {
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/png': [0x89, 0x50, 0x4e, 0x47],
  'application/pdf': [0x25, 0x50, 0x44, 0x46],
};
const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;

export const mayOpen = (access: AccessContext, member: FakeMember, type: string) =>
  DOCUMENT_LIMITS[type] === 1 ||
  (member.status === 'DRAFT' && member.createdBy === access.membership.userId) ||
  canSee(branchVisibility(access, DOCUMENT_VIEW), member.homeBranchId);

/** `MemberDocumentQueryService.list`: a reference only for the author or a holder of the code. */
function documents(context: RouteContext): void {
  const { access, member } = visibleMember(context);
  const types = Object.keys(DOCUMENT_LIMITS);
  const seesReference =
    member.createdBy === access.membership.userId ||
    canSee(branchVisibility(access, DOCUMENT_VIEW), member.homeBranchId);
  const listed = [...(member.documents ?? [])].sort(
    (a, b) =>
      types.indexOf(a.type) - types.indexOf(b.type) || a.uploadedAt.localeCompare(b.uploadedAt),
  );
  sendNamed(context, {
    member_id: member.id,
    row_version: member.rowVersion,
    documents: listed.map((document) => ({
      id: document.id,
      document_type: document.type,
      payment_reference: seesReference ? document.paymentReference : null,
      payment_reference_withheld: !seesReference && document.paymentReference !== null,
      expires_on: document.expiresOn,
      uploaded_at: document.uploadedAt,
      uploaded_by: document.uploadedBy ?? member.createdBy,
      content_type: document.contentType,
      size_bytes: Buffer.from(document.content, 'base64').length,
      may_open: mayOpen(access, member, document.type),
    })),
  });
}

const documentAnswer = (member: FakeMember, documentId: string) => ({
  ...mutationAnswer(member),
  document_id: documentId,
});

export function touch(
  context: RouteContext,
  access: AccessContext,
  member: FakeMember,
  action: string,
) {
  member.rowVersion += 1;
  member.updatedAt = new Date().toISOString();
  recordMemberEvent(context, access, member, action);
}

/** An upload's request: the body is the file, and the rest is in the query. */
export async function readUpload(context: RouteContext, access: AccessContext) {
  const file = await readRawBody(context.req);
  const refuse = (status: number, code: string) => problem(status, code, 'Not accepted.');
  if (file.length > MAX_DOCUMENT_BYTES) throw refuse(413, 'request_body_too_large');
  const version = context.query.get('row_version');
  if (version === null) throw refuse(400, 'missing_parameter');
  const type = context.params.document_type ?? '';
  const limit = DOCUMENT_LIMITS[type];
  if (limit === undefined) throw invalidParameter('document_type');
  const expiresOn = context.query.get('expires_on');
  if (expiresOn !== null && !isWireDate(expiresOn)) throw invalidParameter('expires_on');
  if (!/^\d+$/.test(version)) throw invalidBody();
  requireTenantContext(access);
  const contentType = context.req.headers['content-type'] ?? '';
  const content = file.toString('base64');
  return {
    type,
    limit,
    rowVersion: Number(version),
    fingerprint: [version, expiresOn, contentType, content],
    /** The stored file, once its first bytes are what its type says. */
    store: (): FakeMemberDocument => {
      if (file.length === 0) throw refuse(422, 'document_store.empty');
      const start = FILE_STARTS[contentType];
      if (!start) throw refuse(422, 'document_store.type_not_allowed');
      if (start.some((byte, index) => file[index] !== byte)) {
        throw refuse(422, 'document_store.content_mismatch');
      }
      return {
        id: randomUUID(),
        type,
        paymentReference: null,
        expiresOn,
        uploadedAt: new Date().toISOString(),
        uploadedBy: access.membership.userId,
        contentType,
        content,
      };
    },
  };
}

/** `POST /members/{id}/documents/{type}`. */
async function uploadDocument(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  const { type, limit, rowVersion, fingerprint, store } = await readUpload(context, access);
  const refuse = (status: number, code: string) => problem(status, code, 'Not accepted.');
  sendIdempotent(
    context,
    fingerprint,
    () => {
      const member = lockDraft(context, access, rowVersion);
      if (limit === 0) throw refuse(422, 'member.document_type_not_allowed');
      const held = member.documents ?? [];
      if (limit > 1 && held.filter((document) => document.type === type).length >= limit) {
        throw refuse(409, 'member.document_limit_reached');
      }
      const document = store();
      member.documents = [...held.filter((each) => limit > 1 || each.type !== type), document];
      touch(context, access, member, 'member.document_upload');
      return documentAnswer(member, document.id);
    },
    201,
  );
}

/** One current document of a draft, locked for its author. */
function lockDocument(context: RouteContext, access: AccessContext, rowVersion: number) {
  const member = lockDraft(context, access, rowVersion);
  const document = member.documents?.find(({ id }) => id === context.params.document_id);
  if (!document) {
    throw problem(404, 'resource_not_found', 'The requested resource was not found.');
  }
  return { member, document };
}

/** `PATCH`: both details are set, so one that is left out is cleared. */
async function updateDocument(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['row_version', 'expires_on', 'payment_reference']);
  const rowVersion = versionOf(body);
  const expiresOn = wireDate(body.expires_on) ?? null;
  const reference = boundedText(body.payment_reference, 100)?.trim() ?? null;
  requireTenantContext(access);
  sendIdempotent(context, raw, () => {
    const { member, document } = lockDocument(context, access, rowVersion);
    if (reference !== null && document.type !== 'PROOF_OF_PAYMENT') {
      throw problem(422, 'member.payment_reference_not_allowed', 'Not accepted.');
    }
    Object.assign(document, { expiresOn, paymentReference: reference });
    touch(context, access, member, 'member.document_update');
    return documentAnswer(member, document.id);
  });
}

async function removeDocument(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  const raw = await readBody(context.req);
  const rowVersion = versionOf(objectBody(raw, ['row_version']));
  requireTenantContext(access);
  sendIdempotent(context, raw, () => {
    const { member, document } = lockDocument(context, access, rowVersion);
    member.documents = member.documents?.filter(({ id }) => id !== document.id);
    touch(context, access, member, 'member.document_remove');
    return documentAnswer(member, document.id);
  });
}

/** `GET .../content`: the file, as an attachment without a name. The
 * author may open their own while it is a draft. */
function documentContent(context: RouteContext): void {
  const { access, member } = visibleMember(context);
  const document = member.documents?.find(({ id }) => id === context.params.document_id);
  if (!document) {
    throw problem(404, 'resource_not_found', 'The requested resource was not found.');
  }
  if (!mayOpen(access, member, document.type)) {
    throw problem(403, 'forbidden', `Missing permission: ${DOCUMENT_VIEW}.`);
  }
  if (DOCUMENT_LIMITS[document.type] !== 1) {
    recordMemberEvent(context, access, member, 'member.document_view');
  }
  sendFile(context, document);
}

export function sendFile(
  context: RouteContext,
  document: Pick<FakeMemberDocument, 'contentType' | 'content'>,
): void {
  context.res.writeHead(200, {
    'Content-Type': document.contentType,
    'Content-Disposition': 'attachment',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Request-Id': randomUUID(),
  });
  context.res.end(Buffer.from(document.content, 'base64'));
}

const wireConsent = (entry: FakeConsent) => ({
  id: entry.id,
  purpose: entry.purpose,
  channel: entry.channel,
  granted: entry.granted,
  method: entry.method,
  wording_version: entry.wordingVersion,
  recorded_at: entry.recordedAt,
  recorded_by: entry.recordedBy,
  given_on: entry.givenOn ?? null,
});

/** The three settings, for the purposes the society stored one for. */
const currentWordings = ({ state, organisation }: AccessContext) =>
  Object.fromEntries(
    ['PROCESSING', 'MARKETING', 'CREDIT_BUREAU'].flatMap((purpose) => {
      const row = state.tenantSettings.find(
        ({ organisationId, key }) =>
          organisationId === organisation.id &&
          key === `member_consent_wording_${purpose.toLowerCase()}`,
      );
      return row ? [[purpose, row.value]] : [];
    }),
  );

/** `MemberConsentQueryService`: the newest per purpose and channel, and every entry, newest first. */
function consents(context: RouteContext): void {
  const { access, member } = visibleMember(context);
  const newestFirst = [...(member.consents ?? [])].reverse();
  const purposes = ['PROCESSING', 'MARKETING', 'CREDIT_BUREAU'];
  const current = newestFirst
    .filter(
      (entry, index) =>
        newestFirst.findIndex(
          (other) => other.purpose === entry.purpose && other.channel === entry.channel,
        ) === index,
    )
    .sort(
      (a, b) =>
        purposes.indexOf(a.purpose) - purposes.indexOf(b.purpose) ||
        Number(a.channel === null) - Number(b.channel === null) ||
        (a.channel ?? '').localeCompare(b.channel ?? ''),
    );
  const page = pageOf(newestFirst, context.query);
  sendNamed(context, {
    member_id: member.id,
    current: current.map(wireConsent),
    current_wordings: currentWordings(access),
    history: { ...page, items: page.items.map(wireConsent) },
  });
}

const CONSENT_RECORD = 'member_consent.record';

/** Whether a "no" ends a consent in force: the later of a channel's own entry and one for every
 * channel decides. */
function withdraws(entries: readonly FakeConsent[], { purpose, channel }: FakeConsent): boolean {
  const channels = purpose === 'MARKETING' ? (channel ? [channel] : ['SMS', 'EMAIL']) : [null];
  return channels.some(
    (each) =>
      entries
        .filter((entry) => entry.purpose === purpose && [null, each].includes(entry.channel))
        .at(-1)?.granted === true,
  );
}

/** A withdrawal opens a request of its own, with no due date: the pack states no period. */
function openWithdrawal(state: RunState, access: AccessContext, member: FakeMember): void {
  (state.dataRequests ??= []).push({
    id: randomUUID(),
    organisationId: member.organisationId,
    memberId: member.id,
    kind: 'CONSENT_WITHDRAWAL',
    status: 'OPEN',
    receivedOn: businessDateOf(state, member.organisationId) ?? '2026-09-08',
    dueOn: null,
    outcomeCode: null,
    refusalReason: null,
    recordedBy: access.membership.userId,
    completedBy: null,
    completedAt: null,
    rowVersion: 0,
  });
}

/** `POST /members/{id}/consents`: adds an entry, for a member of any status. */
async function recordConsent(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CONSENT_RECORD]);
  if (!UUID_PATTERN.test(context.params.member_id ?? '')) throw invalidParameter('member_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['purpose', 'channel', 'granted', 'method', 'wording_version']);
  const pick = <T extends string>(value: unknown, known: readonly T[]) =>
    known.find((each) => each === value);
  const purpose = pick(body.purpose, ['PROCESSING', 'MARKETING', 'CREDIT_BUREAU'] as const);
  const method = pick(body.method, ['SIGNED_FORM', 'IN_PERSON', 'SMS'] as const);
  const channel = pick(body.channel, ['SMS', 'EMAIL'] as const) ?? null;
  const { granted } = body;
  const wordingVersion = required(body.wording_version, 40);
  if (!purpose || !method || typeof granted !== 'boolean') throw invalidBody();
  if (body.channel !== undefined && body.channel !== null && channel === null) throw invalidBody();
  requireTenantContext(access);
  sendIdempotent(
    context,
    raw,
    () => {
      const visibility = mutationVisibility(access, CONSENT_RECORD);
      const member = (context.state.members ?? []).find(
        (candidate) =>
          candidate.id === context.params.member_id &&
          candidate.organisationId === access.organisation.id &&
          canSee(visibility, candidate.homeBranchId),
      );
      if (!member) {
        throw visibility === 'all'
          ? problem(404, 'resource_not_found', 'The requested resource was not found.')
          : problem(403, 'forbidden', 'You are not permitted to perform this action.');
      }
      if (channel !== null && purpose !== 'MARKETING') {
        throw problem(422, 'member.consent_channel_not_allowed', 'Not accepted.');
      }
      if (!/^[A-Za-z0-9._-]+$/.test(wordingVersion)) {
        throw problem(422, 'member.consent_wording_invalid', 'Not accepted.');
      }
      const entry: FakeConsent = {
        id: randomUUID(),
        purpose,
        channel,
        granted,
        method,
        wordingVersion,
        recordedAt: new Date().toISOString(),
        recordedBy: access.membership.userId,
      };
      const before = [...(member.consents ?? [])];
      member.consents = [...before, entry];
      if (!granted && withdraws(before, entry)) openWithdrawal(context.state, access, member);
      recordMemberEvent(context, access, member, 'member.consent_record');
      return { id: entry.id };
    },
    201,
  );
}

export const memberRoutes: Route[] = [
  route('POST', PATH, capture),
  route('GET', PATH, list),
  route('POST', `${PATH}/search`, search),
  route('GET', `${PATH}/:member_id`, detail),
  route('PUT', `${PATH}/:member_id`, amend),
  route('GET', `${PATH}/:member_id/identifiers`, identifiers),
  route('PUT', `${PATH}/:member_id/identifiers`, replaceIdentifiers),
  route('GET', `${PATH}/:member_id/related-parties`, relatedParties),
  route('PUT', `${PATH}/:member_id/related-parties`, replaceRelatedParties),
  route('GET', `${PATH}/:member_id/employments`, employments),
  route('PUT', `${PATH}/:member_id/employments`, replaceEmployments),
  route('GET', `${PATH}/:member_id/signatories`, signatories),
  route('PUT', `${PATH}/:member_id/signatories`, replaceSignatories),
  route('GET', `${PATH}/:member_id/mandates`, mandates),
  route('GET', `${PATH}/:member_id/consents`, consents),
  route('POST', `${PATH}/:member_id/consents`, recordConsent),
  route('GET', `${PATH}/:member_id/documents`, documents),
  route('POST', `${PATH}/:member_id/documents/:document_type`, uploadDocument),
  route('PATCH', `${PATH}/:member_id/documents/:document_id`, updateDocument),
  route('POST', `${PATH}/:member_id/documents/:document_id/remove`, removeDocument),
  route('GET', `${PATH}/:member_id/documents/:document_id/content`, documentContent),
];
