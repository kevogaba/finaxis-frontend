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
import { objectBody, pageOf, problem, readBody, sendJson } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeChangeSide, FakeMember, FakeMemberChange, RunState } from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import {
  canonicalIdentifier,
  CAPTURE,
  DOCUMENT_LIMITS,
  invalidParameter,
  isoOfWire,
  maskIdentifier,
  maskTail,
  mayOpen,
  mutableMember,
  recordMemberEvent,
  required,
  requireView,
  sendFile,
  statementOf,
  touch,
  versionOf,
  visibleMember,
  wireAddress,
  wireParty,
  wirePerson,
} from './members.mts';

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
          value: own ? entry.value : maskIdentifier(entry),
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
      entries(side, other).map(({ entry, changed }) => ({ ...wireParty(entry, own), changed })),
    ),
    employments: both(before.employments, after.employments, (side, own, other) =>
      entries(side, other).map(({ entry, changed }) => {
        const employer = employers?.find(({ id }) => id === entry.employerId);
        const number = entry.payrollNumber;
        return {
          employer_id: entry.employerId,
          employer_code: employer?.code ?? null,
          employer_name: employer?.name ?? null,
          payroll_number: number === undefined ? null : own ? number : maskTail(number),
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
  sendJson(context.res, 200, { ...page, items: page.items.map(wireSummary) });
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
  sendJson(context.res, 200, {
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
  sendJson(context.res, 200, {
    ...wireSummary(change),
    decision_reason: change.decisionReason ?? null,
    values: wireValues(context.state, change, own, requireView(access)),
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
    if (code === APPROVE && own) throw refuse(403, 'member.change_checker_is_proposer');
    if (code === CAPTURE && !own) throw refuse(403, 'member.change_not_proposer');
    const { status, reason } = apply({ access, member, change, body });
    Object.assign(change, {
      status,
      decidedBy: access.membership.userId,
      decidedAt: new Date().toISOString(),
      decisionReason: reason,
      rowVersion: change.rowVersion + 1,
    });
    return {
      id: change.id,
      member_id: member.id,
      status: change.status,
      row_version: change.rowVersion,
    };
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
function requireEvidence(change: FakeMemberChange, today: string): void {
  const expired = change.documents.find(
    ({ expiresOn }) => expiresOn !== null && isoOfWire(expiresOn) < today,
  );
  if (expired) throw refuse(422, 'member.document_expired', expired.type);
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
  const missing = (
    [
      ['ID_SCAN', written.includes('NATIONAL_ID') || written.includes('PASSPORT')],
      ['REGISTRATION_CERTIFICATE', written.includes('REGISTRATION_NUMBER')],
      ['MANDATE', change.after.mandate !== undefined],
      ['SIGNED_FORM', phone || payee],
    ] as const
  ).find(([type, needed]) => needed && !change.documents.some((file) => file.type === type));
  if (missing) throw refuse(422, 'member.document_required', missing[0]);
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
    if (JSON.stringify(sideOf(member, change.after)) !== JSON.stringify(change.before)) {
      throw refuse(409, 'member.change_stale');
    }
    if (SECTIONS.every(([, of]) => of(change.after) === undefined) && !change.documents.length) {
      throw refuse(422, 'member.change_empty');
    }
    requireConfirmations(change, body.confirmations);
    requireEvidence(change, today);
    applyTo(member, change);
    touch(context, access, member, 'member.change_approve');
    return { status: 'APPROVED' };
  });

export const memberChangeRoutes: Route[] = [
  route('GET', '/api/v1/member-changes', queue),
  route('GET', PATH, list),
  route('GET', `${PATH}/:change_id`, detail),
  route('POST', `${PATH}/:change_id/withdraw`, withdraw),
  route('POST', `${PATH}/:change_id/reject`, reject),
  route('POST', `${PATH}/:change_id/approve`, approve),
  route('GET', `${PATH}/:change_id/documents/:document_id/content`, fileContent),
];
