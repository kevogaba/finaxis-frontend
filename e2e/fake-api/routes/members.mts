import { branchVisibility, canSee, requireContext, requireTenantContext } from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import { objectBody, pageOf, problem, readBody, sendJson } from '../http.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeMember, FakeMemberIdentifier, FakeMemberPerson, RunState } from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';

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

function requireView(access: AccessContext): BranchVisibility {
  requireTenantContext(access);
  const visibility = branchVisibility(access, VIEW);
  if (visibility !== 'all' && visibility.size === 0) {
    throw problem(403, 'forbidden', `Missing permission: ${VIEW}.`);
  }
  return visibility;
}

/** `MemberSummaryResponse`: no identifier and no date of birth, ever. */
function wireSummary(member: FakeMember) {
  return {
    id: member.id,
    member_number: member.memberNumber,
    member_type: member.memberType,
    status: member.status,
    home_branch_id: member.homeBranchId,
    display_name: member.displayName,
    row_version: member.rowVersion,
  };
}

/** By name, case ignored, then id: the platform's one order. */
const byName = (a: FakeMember, b: FakeMember) =>
  a.displayName.toLowerCase().localeCompare(b.displayName.toLowerCase()) ||
  a.id.localeCompare(b.id);

const invalidParameter = (name: string) =>
  problem(400, 'invalid_parameter', `Invalid value for parameter '${name}'.`);

function list(context: RouteContext): void {
  const access = requireContext(context);
  const query = context.query;
  const status = query.get('status');
  const branchId = query.get('branch_id');
  if (branchId !== null && !UUID_PATTERN.test(branchId)) throw invalidParameter('branch_id');
  if (status !== null && !STATUSES.some((known) => known === status)) {
    throw invalidParameter('status');
  }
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
        (branchId === null || member.homeBranchId === branchId) &&
        (status === null || member.status === status),
    )
    .sort(byName);
  const page = pageOf(rows, query);
  sendJson(context.res, 200, { ...page, items: page.items.map(wireSummary) });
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
function canonicalIdentifier(type: FakeMemberIdentifier['type'], raw: string): string | null {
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

const invalidBody = () => problem(400, 'validation_failed', 'Validation failed.');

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
  sendJson(context.res, 200, { ...page, items: page.items.map(wireSummary) });
}

/** The member a record read names, after the platform's checks (`unseenMember`): only a tenant-wide
 * reader learns that an id is unknown. */
function visibleMember(context: RouteContext): { access: AccessContext; member: FakeMember } {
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
function maskTail(value: string): string {
  const shown = Math.min(4, Math.floor(value.length / 2));
  return '*'.repeat(value.length - shown) + value.slice(value.length - shown);
}

function maskIdentifier(identifier: FakeMemberIdentifier): string {
  if (identifier.type !== 'EMAIL') return maskTail(identifier.value);
  const [name = '', domain = ''] = identifier.value.split('@');
  return `${name.length > 1 ? name.charAt(0) : ''}***@${domain}`;
}

/** Whole values are the author's, and only while the application is a draft. */
const seesWhole = (access: AccessContext, member: FakeMember) =>
  member.status === 'DRAFT' && member.createdBy === access.membership.userId;

function detail(context: RouteContext): void {
  const { member } = visibleMember(context);
  const [firstName = '', ...rest] = member.displayName.split(' ');
  // Only an individual has a person.
  const person: FakeMemberPerson | null =
    member.memberType === 'INDIVIDUAL'
      ? (member.person ?? { firstName, lastName: rest.join(' ') })
      : null;
  const createdAt = member.createdAt ?? '2026-01-05T09:00:00Z';
  sendJson(context.res, 200, {
    id: member.id,
    member_number: member.memberNumber,
    member_type: member.memberType,
    status: member.status,
    home_branch_id: member.homeBranchId,
    display_name: member.displayName,
    preferred_language: member.preferredLanguage ?? 'en',
    person: person && {
      first_name: person.firstName,
      middle_name: person.middleName ?? null,
      last_name: person.lastName,
      date_of_birth: person.dateOfBirth ?? null,
      place_of_birth: person.placeOfBirth ?? null,
      occupation: person.occupation ?? null,
      gender: person.gender ?? null,
      marital_status: person.maritalStatus ?? null,
      nationality: person.nationality ?? null,
    },
    addresses: (member.addresses ?? []).map((address) => ({
      address_type: address.type,
      line1: address.line1,
      line2: address.line2 ?? null,
      locality: address.locality ?? null,
      region: address.region ?? null,
      postal_code: address.postalCode ?? null,
      country_code: address.countryCode,
    })),
    created_at: createdAt,
    updated_at: member.updatedAt ?? createdAt,
    row_version: member.rowVersion,
  });
}

function identifiers(context: RouteContext): void {
  const { access, member } = visibleMember(context);
  const whole = seesWhole(access, member);
  sendJson(context.res, 200, {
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
  const shown = (value: string | undefined) =>
    value === undefined ? null : whole ? value : maskTail(value);
  sendJson(context.res, 200, {
    member_id: member.id,
    row_version: member.rowVersion,
    masked: !whole,
    related_parties: (member.relatedParties ?? []).map((party) => ({
      id: party.id,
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
    })),
  });
}

export const memberRoutes: Route[] = [
  route('GET', PATH, list),
  route('POST', `${PATH}/search`, search),
  route('GET', `${PATH}/:member_id`, detail),
  route('GET', `${PATH}/:member_id/identifiers`, identifiers),
  route('GET', `${PATH}/:member_id/related-parties`, relatedParties),
];
