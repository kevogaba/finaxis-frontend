import { randomUUID } from 'node:crypto';
import {
  canSee,
  requireAuthority,
  requireBranchPermission,
  requireContext,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { sideOf } from '../member-change-side.mts';
import { objectBody, pageOf, problem, readBody } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeChangeSide, FakeMember, FakeMemberChange, RunState } from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import { requireNotImporter, setProblems, unmet } from './member-applications.mts';
import type { FakeRequirement } from './member-applications.mts';
import {
  canonicalIdentifier,
  CAPTURE,
  detailsOf,
  DOCUMENT_LIMITS,
  invalidBody,
  invalidParameter,
  isoOfWire,
  maskIdentifier,
  maskTail,
  mayOpen,
  mutableMember,
  plannedEmployments,
  plannedIdentifiers,
  plannedParties,
  readUpload,
  recordMemberEvent,
  required,
  requireActiveBranch,
  requireSignatories,
  requireView,
  sendFile,
  statedAddresses,
  statedEmployments,
  statedIdentifiers,
  statedLanguage,
  statedMandate,
  statedName,
  statedParties,
  statedPerson,
  statementOf,
  touch,
  versionOf,
  visibleMember,
  wireAddress,
  wireParty,
  wirePerson,
} from './members.mts';
import { makerCheckerRequired } from './settings.mts';
import type { GuardedSwitch } from './settings.mts';

/**
 * Changes to an admitted member (platform #545, #808, `MemberChangeController`): what is proposed,
 * and what a second person decides, in the platform's order of checks.
 */

const PATH = '/api/v1/members/:member_id/changes';
const APPROVE = 'member_change.approve';
const STATUSES: readonly FakeMemberChange['status'][] = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
];
const notFound = () => problem(404, 'resource_not_found', 'The requested resource was not found.');
const refuse = (status: number, code: string, field?: string) =>
  problem(
    status,
    code,
    'Not accepted.',
    field === undefined ? undefined : [{ field, code, message: 'Not accepted.' }],
  );

const SECTIONS: readonly (readonly [string, (side: FakeChangeSide) => unknown])[] = [
  ['HOME_BRANCH', (side) => side.homeBranchId],
  ['IDENTITY', (side) => side.person ?? side.name],
  ['ADDRESSES', (side) => side.addresses],
  ['LANGUAGE', (side) => side.preferredLanguage],
  ['IDENTIFIERS', (side) => side.identifiers],
  ['RELATED_PARTIES', (side) => side.relatedParties],
  ['EMPLOYMENT', (side) => side.employments],
  ['SIGNATORIES', (side) => side.mandate],
];

function wireSummary(change: FakeMemberChange) {
  return {
    id: change.id,
    member_id: change.memberId,
    sections: [
      ...SECTIONS.filter(([, of]) => of(change.after) !== undefined).map(([name]) => name),
      ...(change.declaresDocuments ? ['DOCUMENTS'] : []),
    ],
    status: change.status,
    proposed_by: change.proposedBy,
    proposed_at: change.proposedAt,
    decided_by: change.decidedBy ?? null,
    decided_at: change.decidedAt ?? null,
    row_version: change.rowVersion,
  };
}

/** Each entry of one side with whether the other lacks it, matched one for one. */
function entries<T extends object>(side: readonly T[] = [], other: readonly T[] = []) {
  const unmatched = other.map((entry) => statementOf(entry));
  return side.map((entry) => {
    const place = unmatched.indexOf(statementOf(entry));
    if (place !== -1) unmatched.splice(place, 1);
    return { entry, changed: place === -1 };
  });
}

function differing<T extends object>(before: T, after: T): string[] {
  const old = new Map<string, unknown>(Object.entries(before));
  return Object.entries(after).flatMap(([field, value]) =>
    old.get(field) === value ? [] : [field],
  );
}

/** `keyed`: `key.field` for an entry on both sides, `key` for one on one side alone. */
function keyedFields<T extends object>(
  before: readonly T[] = [],
  after: readonly T[] = [],
  keyOf: (entry: T) => string,
  fieldsOf: (entry: T) => object,
): string[] {
  const at = (side: readonly T[], key: string) => side.find((entry) => keyOf(entry) === key);
  const keys = [...new Set([...before, ...after].map(keyOf))].sort();
  return keys.flatMap((key) => {
    const [old, next] = [at(before, key), at(after, key)];
    return old && next
      ? differing(fieldsOf(old), fieldsOf(next)).map((field) => `${key}.${field}`)
      : [key];
  });
}

/** What a hidden value shows on the new side: whole to its proposer, but for one the record already
 * has, which they may not have typed. */
const shownTo = (whole: boolean, heldBefore: readonly (string | undefined)[], value?: string) =>
  whole && !heldBefore.includes(value);

/** `MemberChangeDiff`: the old side always masked, the new one whole for its proposer alone. */
function wireValues(
  { branches, employers, members }: RunState,
  { before, after }: FakeMemberChange,
  whole: boolean,
  visibility: BranchVisibility,
) {
  const branch = (id: string | undefined) =>
    id !== undefined && canSee(visibility, id)
      ? branches.find((each) => each.id === id)
      : undefined;
  const both = <T, R>(
    old: T | undefined,
    next: T | undefined,
    show: (side: T, own: boolean, other: T) => R,
    changedFields: string[] = [],
  ) =>
    old === undefined || next === undefined
      ? null
      : {
          old: show(old, false, next),
          new: show(next, whole, old),
          changed_fields: changedFields,
        };
  const identity = (side: FakeChangeSide) =>
    side.person || side.name !== undefined
      ? { name: side.name ?? null, person: side.person ? wirePerson(side.person) : null }
      : undefined;
  const [oldIdentity, newIdentity] = [identity(before), identity(after)];
  return {
    home_branch:
      after.homeBranchId === undefined
        ? null
        : {
            old: before.homeBranchId,
            new: after.homeBranchId,
            changed_fields: ['home_branch_id'],
            old_branch_code: branch(before.homeBranchId)?.code ?? null,
            old_branch_name: branch(before.homeBranchId)?.name ?? null,
            new_branch_code: branch(after.homeBranchId)?.code ?? null,
            new_branch_name: branch(after.homeBranchId)?.name ?? null,
          },
    identity: both(
      oldIdentity,
      newIdentity,
      (side) => side,
      oldIdentity && newIdentity
        ? [
            ...(oldIdentity.name === newIdentity.name ? [] : ['name']),
            ...(oldIdentity.person && newIdentity.person
              ? differing(oldIdentity.person, newIdentity.person)
              : []),
          ]
        : [],
    ),
    addresses: both(
      before.addresses,
      after.addresses,
      (side, _own, other) =>
        entries(side, other).map(({ entry, changed }) => ({
          address: wireAddress(entry),
          changed,
        })),
      keyedFields(
        before.addresses,
        after.addresses,
        ({ type }) => type.toLowerCase(),
        (address) => {
          const { address_type: _type, ...fields } = wireAddress(address);
          return fields;
        },
      ),
    ),
    language: both(before.preferredLanguage, after.preferredLanguage, (side) => side, [
      'preferred_language',
    ]),
    identifiers: both(
      before.identifiers,
      after.identifiers,
      (side, own, other) =>
        entries(side, other).map(({ entry, changed }) => ({
          identifier_type: entry.type,
          value: shownTo(
            own,
            other.map(({ value }) => value),
            entry.value,
          )
            ? entry.value
            : maskIdentifier(entry),
          expires_on: entry.expiresOn ?? null,
          changed,
        })),
      keyedFields(
        before.identifiers,
        after.identifiers,
        ({ type }) => type.toLowerCase(),
        ({ value, expiresOn }) => ({ value, expires_on: expiresOn }),
      ),
    ),
    related_parties: both(before.relatedParties, after.relatedParties, (side, own, other) =>
      entries(side, other).map(({ entry, changed }) => {
        const [typed, masked] = [wireParty(entry, true), wireParty(entry, false)];
        const shown = (
          field: 'contact' | 'guardianContact' | 'identificationNumber',
          name: 'contact' | 'guardian_contact' | 'identification_number',
        ) =>
          shownTo(
            own,
            other.map((held) => held[field]),
            entry[field],
          )
            ? typed[name]
            : masked[name];
        return {
          ...masked,
          contact: shown('contact', 'contact'),
          guardian_contact: shown('guardianContact', 'guardian_contact'),
          identification_number: shown('identificationNumber', 'identification_number'),
          changed,
        };
      }),
    ),
    employments: both(before.employments, after.employments, (side, own, other) =>
      entries(side, other).map(({ entry, changed }) => {
        const employer = employers?.find(({ id }) => id === entry.employerId);
        const number = entry.payrollNumber;
        return {
          employer_id: entry.employerId,
          employer_code: employer?.code ?? null,
          employer_name: employer?.name ?? null,
          payroll_number:
            number === undefined
              ? null
              : shownTo(
                    own,
                    other.map(({ payrollNumber }) => payrollNumber),
                    number,
                  )
                ? number
                : maskTail(number),
          from_date: entry.fromDate,
          to_date: entry.toDate ?? null,
          changed,
        };
      }),
    ),
    signatories: both(
      before.mandate,
      after.mandate,
      (side, _own, other) => ({
        mandate_rule: side.mandateRule ?? null,
        signatories: entries(side.signatories, other.signatories).map(({ entry, changed }) => {
          const person = members?.find(({ id }) => id === entry.memberId);
          const named = person && canSee(visibility, person.homeBranchId) ? person : undefined;
          return {
            member_id: entry.memberId,
            role: entry.role,
            changed,
            member_number: named?.memberNumber ?? null,
            display_name: named?.displayName ?? null,
          };
        }),
      }),
      before.mandate?.mandateRule === after.mandate?.mandateRule ? [] : ['mandate_rule'],
    ),
  };
}

const changesOf = ({ memberChanges }: RunState, member: FakeMember) =>
  (memberChanges ?? []).filter(({ memberId }) => memberId === member.id);

function changeOf(context: RouteContext, member: FakeMember): FakeMemberChange {
  const id = context.params.change_id ?? '';
  if (!UUID_PATTERN.test(id)) throw invalidParameter('change_id');
  const change = changesOf(context.state, member).find((each) => each.id === id);
  if (!change) throw notFound();
  return change;
}

function list(context: RouteContext): void {
  const { member } = visibleMember(context);
  const page = pageOf(changesOf(context.state, member).reverse(), context.query);
  sendNamed(context, { ...page, items: page.items.map(wireSummary) });
}

/** `GET /member-changes`: the oldest first, of the members the reader may see. */
function queue(context: RouteContext): void {
  const access = requireContext(context);
  const asked = context.query.get('status') ?? '';
  const status = STATUSES.find((known) => known === (asked === '' ? 'PENDING' : asked));
  if (status === undefined) throw invalidParameter('status');
  const visibility = requireView(access);
  const rows = (context.state.memberChanges ?? []).flatMap((change) => {
    const member = context.state.members?.find(({ id }) => id === change.memberId);
    return change.status === status &&
      member?.organisationId === access.organisation.id &&
      canSee(visibility, member.homeBranchId)
      ? [{ change, member }]
      : [];
  });
  rows.sort((a, b) => a.change.proposedAt.localeCompare(b.change.proposedAt));
  const page = pageOf(rows, context.query);
  sendNamed(context, {
    ...page,
    items: page.items.map(({ change, member }) => {
      const { decided_by: _by, decided_at: _at, ...summary } = wireSummary(change);
      return {
        ...summary,
        member_number: member.memberNumber,
        display_name: member.displayName,
      };
    }),
  });
}

/** What an approval would supersede for a file: what it names, and the one photo or signature. */
const replacedBy = (member: FakeMember, file: FakeMemberChange['documents'][number]) =>
  (member.documents ?? []).filter(
    ({ id, type }) =>
      file.replaces.includes(id) || (DOCUMENT_LIMITS[file.type] === 1 && type === file.type),
  );

function detail(context: RouteContext): void {
  const { access, member } = visibleMember(context);
  const change = changeOf(context, member);
  const own = change.status === 'PENDING' && change.proposedBy === access.membership.userId;
  const wireFile = (file: FakeMemberChange['documents'][number] | undefined) =>
    file && {
      id: file.id,
      document_type: file.type,
      expires_on: file.expiresOn,
      uploaded_at: file.uploadedAt,
    };
  sendNamed(context, {
    ...wireSummary(change),
    decision_reason: change.decisionReason ?? null,
    values: wireValues(context.state, change, own, requireView(access)),
    readiness: change.status === 'PENDING' ? readinessOf(context.state, member, change) : null,
    documents: change.documents.map((file) => ({
      ...wireFile(file),
      replaces: replacedBy(member, file).map((old) => wireFile({ ...old, replaces: [] })),
    })),
  });
}

function fileContent(context: RouteContext): void {
  const { access, member } = visibleMember(context);
  const file = changeOf(context, member).documents.find(
    ({ id }) => id === context.params.document_id,
  );
  if (!file) throw notFound();
  if (!mayOpen(access, member, file.type)) {
    throw problem(403, 'forbidden', 'Missing permission: member_document.view.');
  }
  if (DOCUMENT_LIMITS[file.type] !== 1) {
    recordMemberEvent(context, access, member, 'member.document_view');
  }
  sendFile(context, file);
}

const answer = (change: FakeMemberChange) => ({
  id: change.id,
  member_id: change.memberId,
  status: change.status,
  row_version: change.rowVersion,
});

/** One act on a pending change (`MemberChangeLock`): the member, then the change. */
async function act(
  context: RouteContext,
  { code, keys }: { code: string; keys: string[] },
  apply: (hand: {
    access: AccessContext;
    member: FakeMember;
    change: FakeMemberChange;
    body: Record<string, unknown>;
  }) => { status: FakeMemberChange['status']; reason?: string },
): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [code]);
  if (!UUID_PATTERN.test(context.params.member_id ?? '')) throw invalidParameter('member_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['row_version', ...keys]);
  const rowVersion = versionOf(body);
  if (keys.includes('reason')) required(body.reason, 500);
  requireTenantContext(access);
  sendIdempotent(context, raw, () => {
    const member = mutableMember(context, access, code);
    const change = changeOf(context, member);
    const target = change.after.homeBranchId;
    if (code === APPROVE && target !== undefined) requireBranchPermission(access, code, target);
    if (change.status !== 'PENDING') throw refuse(409, 'member.change_not_pending');
    if (change.rowVersion !== rowVersion) throw refuse(409, 'member.change_stale');
    const own = change.proposedBy === access.membership.userId;
    const needs = (key: GuardedSwitch) =>
      own && makerCheckerRequired(context.state, access.organisation.id, key);
    if (code === APPROVE && needs('require_maker_checker_for_member_changes')) {
      throw refuse(403, 'member.change_checker_is_proposer');
    }
    if (code === CAPTURE && !own) throw refuse(403, 'member.change_not_proposer');
    const { status, reason } = apply({ access, member, change, body });
    Object.assign(change, {
      status,
      decidedBy: access.membership.userId,
      decidedAt: new Date().toISOString(),
      decisionReason: reason,
      rowVersion: change.rowVersion + 1,
    });
    return answer(change);
  });
}

const withdraw = (context: RouteContext) =>
  act(context, { code: CAPTURE, keys: [] }, () => ({ status: 'WITHDRAWN' }));

const reject = (context: RouteContext) =>
  act(context, { code: APPROVE, keys: ['reason'] }, ({ body }) => ({
    status: 'REJECTED',
    reason: String(body.reason).trim(),
  }));

const RETYPED = ['NATIONAL_ID', 'PASSPORT', 'TAX_ID', 'REGISTRATION_NUMBER', 'PHONE'] as const;

/** `MemberChangeConfirmations`: one typed value for each number written that needs one. */
function requireConfirmations(change: FakeMemberChange, stated: unknown): void {
  const typed = (Array.isArray(stated) ? stated : []).map((item: unknown) => {
    const { identifier_type: type, value } = objectBody(item, ['identifier_type', 'value']);
    return { type, value: required(value, 254) };
  });
  const needed = entries(change.after.identifiers, change.before.identifiers).flatMap(
    ({ entry, changed }) => (changed && RETYPED.some((type) => type === entry.type) ? [entry] : []),
  );
  if (typed.some(({ type }) => !needed.some((entry) => entry.type === type))) {
    throw refuse(422, 'member.confirmation_not_expected');
  }
  for (const { type, value } of needed) {
    const given = typed.find((each) => each.type === type);
    if (!given) throw refuse(422, 'member.confirmation_required');
    if (canonicalIdentifier(type, given.value) !== value) {
      throw refuse(422, 'member.confirmation_mismatch');
    }
  }
}

/** `MemberChangeChecks.requireEvidence`: what the change's own files have to show. */
function evidenceProblems(change: FakeMemberChange, today: string): FakeRequirement[] {
  const expired = change.documents.filter(
    ({ expiresOn }) => expiresOn !== null && isoOfWire(expiresOn) < today,
  );
  const differs = <T extends object>(before?: readonly T[], after?: readonly T[]) =>
    [...entries(before, after), ...entries(after, before)].flatMap(({ entry, changed }) =>
      changed ? [entry] : [],
    );
  const written = entries(change.after.identifiers, change.before.identifiers)
    .filter(({ changed }) => changed)
    .map(({ entry }) => entry.type);
  const phone = differs(change.before.identifiers, change.after.identifiers).some(
    ({ type }) => type === 'PHONE',
  );
  const payee = differs(change.before.relatedParties, change.after.relatedParties).some(
    ({ kind }) => kind !== 'NEXT_OF_KIN',
  );
  const asked = [
    ['ID_SCAN', written.includes('NATIONAL_ID') || written.includes('PASSPORT')],
    ['REGISTRATION_CERTIFICATE', written.includes('REGISTRATION_NUMBER')],
    ['MANDATE', change.after.mandate !== undefined],
    ['SIGNED_FORM', phone || payee],
  ] as const;
  return [
    ...expired.map(({ type }) => unmet('document_expired', 'DOCUMENTS', type)),
    ...asked
      .filter(([type, needed]) => needed && !change.documents.some((file) => file.type === type))
      .map(([type]) => unmet('document_required', 'DOCUMENTS', type)),
  ];
}

/** The member as the change would leave them, for the rules on whole sets. */
const problemsOf = (
  state: RunState,
  member: FakeMember,
  change: FakeMemberChange,
  today: string,
) => [...evidenceProblems(change, today), ...setProblems(state, member, change.after, today)];

const drifted = (member: FakeMember, change: FakeMemberChange) =>
  JSON.stringify(sideOf(member, change.after)) !== JSON.stringify(change.before);
const isEmpty = (change: FakeMemberChange) =>
  SECTIONS.every(([, of]) => of(change.after) === undefined) && change.documents.length === 0;

/** `MemberChangeReadiness`: what keeps the change from being approved now. */
function readinessOf(state: RunState, member: FakeMember, change: FakeMemberChange) {
  const today = businessDateOf(state, member.organisationId);
  return {
    requirements: today === null ? [] : problemsOf(state, member, change, today),
    blocked_by: [
      ...(CHANGEABLE.includes(member.status) ? [] : ['member.change_not_allowed']),
      ...(drifted(member, change) ? ['member.change_stale'] : []),
      ...(isEmpty(change) ? ['member.change_empty'] : []),
      ...(today === null ? ['member.business_date_missing'] : []),
    ],
  };
}

function applyTo(member: FakeMember, change: FakeMemberChange): void {
  const { after } = change;
  const keep = <T extends { id: string }>(held: readonly T[] | undefined, next: Omit<T, 'id'>) =>
    held?.find((each) => statementOf(each) === statementOf(next));
  if (after.homeBranchId !== undefined) member.homeBranchId = after.homeBranchId;
  if (after.person) {
    member.person = after.person;
    member.displayName = [after.person.firstName, after.person.middleName, after.person.lastName]
      .filter(Boolean)
      .join(' ');
  }
  if (after.name !== undefined) member.displayName = after.name;
  if (after.addresses) member.addresses = after.addresses;
  if (after.preferredLanguage !== undefined) member.preferredLanguage = after.preferredLanguage;
  if (after.identifiers) {
    member.identifiers = after.identifiers.map(
      (next) =>
        member.identifiers?.find(
          (held) =>
            held.type === next.type &&
            held.value === next.value &&
            held.expiresOn === next.expiresOn,
        ) ?? {
          id: randomUUID(),
          // Who approved it read it from its document.
          verificationStatus:
            next.type === 'PHONE' || next.type === 'EMAIL' ? 'UNVERIFIED' : 'VERIFIED',
          ...next,
        },
    );
  }
  if (after.relatedParties) {
    member.relatedParties = after.relatedParties.map(
      (next) => keep(member.relatedParties, next) ?? { id: randomUUID(), ...next },
    );
  }
  if (after.employments) {
    member.employments = after.employments.map(
      (next) => keep(member.employments, next) ?? { id: randomUUID(), ...next },
    );
  }
  if (after.mandate) {
    member.mandateRule = after.mandate.mandateRule;
    member.signatories = after.mandate.signatories;
  }
  for (const file of change.documents) {
    const replaced = replacedBy(member, file);
    const { replaces: _replaces, ...document } = file;
    member.documents = [
      ...(member.documents ?? []).filter((held) => !replaced.includes(held)),
      document,
    ];
  }
}

const CHANGEABLE: readonly FakeMember['status'][] = ['ACTIVE', 'DORMANT', 'SUSPENDED', 'EXITING'];

const approve = (context: RouteContext) =>
  act(context, { code: APPROVE, keys: ['confirmations'] }, ({ access, member, change, body }) => {
    if (!CHANGEABLE.includes(member.status)) throw refuse(409, 'member.change_not_allowed');
    const today = businessDateOf(context.state, access.organisation.id);
    if (today === null) throw refuse(409, 'member.business_date_missing');
    // What it was proposed against is no longer what the member has.
    if (drifted(member, change)) {
      throw refuse(409, 'member.change_stale');
    }
    if (isEmpty(change)) {
      throw refuse(422, 'member.change_empty');
    }
    const provable = entries(change.after.identifiers, change.before.identifiers).some(
      ({ entry, changed }) => changed && entry.type !== 'PHONE' && entry.type !== 'EMAIL',
    );
    if (provable) requireNotImporter(context.state, access, member);
    // Approving verifies the number too, which is a second person's while that check is on.
    if (
      provable &&
      change.proposedBy === access.membership.userId &&
      makerCheckerRequired(
        context.state,
        access.organisation.id,
        'require_maker_checker_for_identity_verification',
      )
    ) {
      throw refuse(403, 'member.verifier_is_maker');
    }
    requireConfirmations(change, body.confirmations);
    const [first] = problemsOf(context.state, member, change, today);
    if (first) throw refuse(422, first.code, first.item ?? undefined);
    applyTo(member, change);
    touch(context, access, member, 'member.change_approve');
    return { status: 'APPROVED' };
  });

const PROPOSAL_KEYS = [
  'home_branch_id',
  'identity',
  'addresses',
  'preferred_language',
  'identifiers',
  'related_parties',
  'employments',
  'signatories',
  'kept_identifier_ids',
  'kept_related_party_ids',
  'amended_related_parties',
  'kept_employment_ids',
  'amended_employments',
];

/** The ids a section keeps as they are. */
function keptIds(listed: unknown): string[] {
  if (listed === undefined || listed === null) return [];
  if (!Array.isArray(listed) || listed.length > 20) throw invalidBody();
  return listed.map((id: unknown) => {
    if (typeof id !== 'string' || !UUID_PATTERN.test(id)) throw invalidBody();
    return id;
  });
}

function amendedParties(listed: unknown) {
  if (listed === undefined || listed === null) return [];
  if (!Array.isArray(listed) || listed.length > 20) throw invalidBody();
  const items = listed.map((item: unknown) => objectBody(item, ['related_party_id', 'party']));
  const ids = keptIds(items.map((item) => item.related_party_id));
  return statedParties(items.map((item) => item.party)).map((entry, at) => ({
    id: ids[at] ?? '',
    ...entry,
  }));
}

function amendedEmployments(listed: unknown) {
  if (listed === undefined || listed === null) return [];
  if (!Array.isArray(listed) || listed.length > 20) throw invalidBody();
  const items = listed.map((item: unknown) =>
    objectBody(item, ['employment_id', 'employment', 'remove_payroll_number']),
  );
  const ids = keptIds(items.map((item) => item.employment_id));
  return statedEmployments(items.map((item) => item.employment)).map((employment, at) => ({
    id: ids[at] ?? '',
    employment,
    removes: items[at]?.remove_payroll_number === true,
  }));
}

/** `MemberChangeKeptEntries`: each entry named by id, once, as the member holds it. */
function heldEntry<T extends { id: string }>(
  held: readonly T[] | undefined,
  ids: readonly string[],
  at: number,
  field: string,
): T {
  const entry = held?.find(({ id }) => id === ids[at]);
  if (!entry || ids.indexOf(entry.id) !== at) {
    throw refuse(422, 'member.kept_entry_unknown', `${field}[${String(at)}]`);
  }
  return entry;
}

/** What a request states of a set, then what it keeps, or `null` when it says nothing of it. */
const withKept = <T,>(stated: T[] | null, kept: T[]): T[] | null =>
  kept.length === 0 ? stated : [...(stated ?? []), ...kept];

/** The request's own validation, and the sections it states. */
function statedSide(body: Record<string, unknown>): FakeChangeSide {
  const branch = body.home_branch_id;
  if (branch !== undefined && (typeof branch !== 'string' || !UUID_PATTERN.test(branch))) {
    throw invalidBody();
  }
  const identity =
    body.identity === undefined ? undefined : objectBody(body.identity, ['person', 'name']);
  return {
    ...(branch !== undefined && { homeBranchId: branch }),
    ...(identity?.person !== undefined && { person: statedPerson(identity.person) }),
    ...(identity?.name !== undefined && { name: statedName(identity.name) }),
    ...(body.addresses !== undefined && { addresses: statedAddresses(body.addresses) }),
    ...(body.preferred_language !== undefined && {
      preferredLanguage: statedLanguage(body.preferred_language),
    }),
    ...(body.signatories !== undefined && {
      mandate: statedMandate(objectBody(body.signatories, ['mandate_rule', 'signatories'])),
    }),
  };
}

/** Whether both sides of a section say the same, whatever the order of a set. */
function same(before: unknown, after: unknown): boolean {
  if (!Array.isArray(before) || !Array.isArray(after)) {
    return statementOf([before]) === statementOf([after]);
  }
  const of = (side: object[]) => JSON.stringify(side.map(statementOf).sort());
  return of(before as object[]) === of(after as object[]);
}

/** `POST /members/{id}/changes`, in `MemberChangeService.propose`'s order of checks. */
async function propose(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  if (!UUID_PATTERN.test(context.params.member_id ?? '')) throw invalidParameter('member_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['row_version', 'documents', ...PROPOSAL_KEYS]);
  const rowVersion = versionOf(body);
  const after = statedSide(body);
  const sets = {
    identifiers: body.identifiers === undefined ? null : statedIdentifiers(body.identifiers),
    parties: body.related_parties === undefined ? null : statedParties(body.related_parties),
    employments: body.employments === undefined ? null : statedEmployments(body.employments),
  };
  const kept = {
    identifiers: keptIds(body.kept_identifier_ids),
    parties: keptIds(body.kept_related_party_ids),
    amended: amendedParties(body.amended_related_parties),
    employments: keptIds(body.kept_employment_ids),
    amendedEmployments: amendedEmployments(body.amended_employments),
  };
  requireTenantContext(access);
  sendIdempotent(
    context,
    raw,
    () => {
      const member = mutableMember(context, access, CAPTURE);
      if (!CHANGEABLE.includes(member.status)) throw refuse(409, 'member.change_not_allowed');
      if (member.rowVersion !== rowVersion) throw refuse(409, 'member.stale');
      if (changesOf(context.state, member).some(({ status }) => status === 'PENDING')) {
        throw refuse(409, 'member.change_pending');
      }
      if (after.homeBranchId !== undefined && after.homeBranchId !== member.homeBranchId) {
        requireBranchPermission(access, CAPTURE, after.homeBranchId);
        requireActiveBranch(context, access, after.homeBranchId);
      }
      // What a draft's details are held to; a section that isn't stated stays as it is.
      detailsOf(context.state, access, member.memberType, {
        homeBranchId: member.homeBranchId,
        preferredLanguage: after.preferredLanguage,
        addresses: after.addresses ?? [],
        ...(after.person || after.name !== undefined
          ? { person: after.person, name: after.name }
          : member.memberType === 'INDIVIDUAL'
            ? { person: member.person ?? { firstName: '-', lastName: '-' }, name: undefined }
            : { person: undefined, name: member.displayName }),
      });
      if (after.mandate) {
        const set = 'signatories.signatories';
        requireSignatories(context, access, member, after.mandate.signatories, set);
      }
      const bare = <T extends { id: string }>({ id: _id, ...rest }: T) => rest;
      const identifiers = withKept(
        sets.identifiers,
        kept.identifiers.map((_id, at, ids) => {
          const held = heldEntry(member.identifiers, ids, at, 'kept_identifier_ids');
          return { type: held.type, value: held.value, expiresOn: held.expiresOn };
        }),
      );
      const amendedIds = kept.amended.map(({ id }) => id);
      const parties = withKept(sets.parties, [
        ...kept.amended.map(({ party, share }, at) => {
          const held = heldEntry(member.relatedParties, amendedIds, at, 'amended_related_parties');
          return {
            share,
            party: {
              ...party,
              contact: party.contact ?? held.contact,
              guardianContact:
                party.guardianContact ?? (party.guardianName ? held.guardianContact : undefined),
              identificationNumber:
                party.identificationNumber ??
                (party.identificationType === held.identificationType
                  ? held.identificationNumber
                  : undefined),
            },
          };
        }),
        ...kept.parties.map((_id, at, ids) => {
          const others = member.relatedParties?.filter(({ id }) => !amendedIds.includes(id));
          const { allocationPercent, ...party } = heldEntry(
            others,
            ids,
            at,
            'kept_related_party_ids',
          );
          return { share: allocationPercent, party };
        }),
      ]);
      const changedIds = kept.amendedEmployments.map(({ id }) => id);
      const employments = withKept(sets.employments, [
        ...kept.amendedEmployments.map(({ employment, removes }, at) => {
          const held = heldEntry(member.employments, changedIds, at, 'amended_employments');
          const keeps = !removes && employment.employerId === held.employerId;
          return {
            ...employment,
            payrollNumber: employment.payrollNumber ?? (keeps ? held.payrollNumber : undefined),
          };
        }),
        ...kept.employments.map((_id, at, ids) => {
          const others = member.employments?.filter(({ id }) => !changedIds.includes(id));
          const held = heldEntry(others, ids, at, 'kept_employment_ids');
          return {
            employerId: held.employerId,
            payrollNumber: held.payrollNumber,
            fromDate: held.fromDate,
            toDate: held.toDate,
          };
        }),
      ]);
      Object.assign(after, {
        ...(identifiers && {
          identifiers: plannedIdentifiers(context, access, member, identifiers),
        }),
        ...(parties && {
          relatedParties: plannedParties(context, access, member, parties).map(bare),
        }),
        ...(employments && {
          employments: plannedEmployments(context, access, member, employments),
        }),
      });
      const before = sideOf(member, after);
      const stated = SECTIONS.filter(([, of]) => of(after) !== undefined);
      if (
        (stated.length === 0 && body.documents !== true) ||
        stated.some(([, of]) => same(of(before), of(after)))
      ) {
        throw refuse(422, 'member.change_empty');
      }
      const change: FakeMemberChange = {
        id: randomUUID(),
        memberId: member.id,
        status: 'PENDING',
        proposedBy: access.membership.userId,
        proposedAt: new Date().toISOString(),
        rowVersion: 1,
        before,
        after,
        declaresDocuments: body.documents === true,
        documents: [],
      };
      context.state.memberChanges = [...(context.state.memberChanges ?? []), change];
      recordMemberEvent(context, access, member, 'member.change_propose');
      return answer(change);
    },
    201,
  );
}

/** The proposer's own pending change, for its files (`MemberChangeDocumentService`). */
function ownPending(context: RouteContext, access: AccessContext, rowVersion: number) {
  const member = mutableMember(context, access, CAPTURE);
  const change = changeOf(context, member);
  if (change.status !== 'PENDING') throw refuse(409, 'member.change_not_pending');
  if (change.rowVersion !== rowVersion) throw refuse(409, 'member.change_stale');
  if (change.proposedBy !== access.membership.userId) {
    throw refuse(403, 'member.change_not_proposer');
  }
  return { member, change };
}

async function uploadFile(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  const { type, rowVersion, fingerprint, store } = await readUpload(context, access);
  const replaces = context.query.getAll('replaces');
  if (replaces.length > 5 || !replaces.every((id) => UUID_PATTERN.test(id))) throw invalidBody();
  sendIdempotent(
    context,
    [...fingerprint, ...replaces],
    () => {
      const { member, change } = ownPending(context, access, rowVersion);
      if (!change.declaresDocuments) throw refuse(409, 'member.change_documents_not_declared');
      if (!CHANGEABLE.includes(member.status)) throw refuse(409, 'member.change_not_allowed');
      if (type === 'PROOF_OF_PAYMENT' || type === 'DEATH_RECORD') {
        throw refuse(422, 'member.document_type_not_allowed');
      }
      const single = DOCUMENT_LIMITS[type] === 1;
      const current = (member.documents ?? []).filter((held) => held.type === type);
      if (!replaces.every((id) => current.some((held) => held.id === id))) {
        throw refuse(422, 'member.document_replacement_invalid');
      }
      const proposed = change.documents.filter((held) => held.type === type);
      const replaced = [...replaces, ...proposed.flatMap((held) => held.replaces)];
      const kept = current.filter(({ id }) => !replaced.includes(id));
      if (!single && kept.length + proposed.length + 1 > 5) {
        throw refuse(409, 'member.document_limit_reached');
      }
      const file = store();
      change.documents = [
        ...change.documents.filter((held) => !single || held.type !== type),
        { ...file, replaces },
      ];
      change.rowVersion += 1;
      recordMemberEvent(context, access, member, 'member.change_document_upload');
      return { ...answer(change), document_id: file.id };
    },
    201,
  );
}

async function removeFile(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  const raw = await readBody(context.req);
  const rowVersion = versionOf(objectBody(raw, ['row_version']));
  requireTenantContext(access);
  sendIdempotent(context, raw, () => {
    const { member, change } = ownPending(context, access, rowVersion);
    const file = change.documents.find(({ id }) => id === context.params.document_id);
    if (!file) throw notFound();
    change.documents = change.documents.filter((held) => held !== file);
    change.rowVersion += 1;
    recordMemberEvent(context, access, member, 'member.change_document_remove');
    return { ...answer(change), document_id: file.id };
  });
}

export const memberChangeRoutes: Route[] = [
  route('GET', '/api/v1/member-changes', queue),
  route('GET', PATH, list),
  route('POST', PATH, propose),
  route('GET', `${PATH}/:change_id`, detail),
  route('POST', `${PATH}/:change_id/withdraw`, withdraw),
  route('POST', `${PATH}/:change_id/reject`, reject),
  route('POST', `${PATH}/:change_id/approve`, approve),
  route('POST', `${PATH}/:change_id/documents/:document_type`, uploadFile),
  route('POST', `${PATH}/:change_id/documents/:document_id/remove`, removeFile),
  route('GET', `${PATH}/:change_id/documents/:document_id/content`, fileContent),
];
