import { randomUUID } from 'node:crypto';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeLoanInsider } from '../state.mts';
import {
  decideLending,
  decisionWire,
  lendingReader,
  lendingWriter,
  notFound,
  proposedBy,
  refuse,
  statedReason,
  today,
} from './loan-products.mts';
import type { LendingVerb } from './loan-products.mts';
import { makerCheckerRequired } from './settings.mts';

/**
 * The insider register (platform #606, V138, `LoanInsiderController`). Check order of a proposal: who
 * they are related to, the members, the start, the staff login, whose login it is, and last a second
 * entry for the same reason. An approval checks them again.
 */

const INSIDERS = '/api/v1/loan-insiders';
const INSIDER = `${INSIDERS}/:insider_id`;

const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED'];
const CAPACITIES = ['BOARD', 'COMMITTEE', 'MANAGER', 'EMPLOYEE', 'RELATED'];
const RELATIONSHIPS = ['SPOUSE', 'CHILD', 'PARENT', 'SIBLING', 'BUSINESS', 'OTHER'];
const ADMITTED = ['ACTIVE', 'DORMANT', 'SUSPENDED', 'EXITING'];
const DATE = /^\d{2}-\d{2}-\d{4}$/;
const SWITCH = 'require_maker_checker_for_loan_insiders' as const;

const malformed = () => problem(400, 'malformed_request', 'The request body is malformed.');
const isoOf = (wire: string) => wire.split('-').reverse().join('-');

const insidersOf = ({ state, organisation }: AccessContext) =>
  (state.loanInsiders ?? []).filter((insider) => insider.organisationId === organisation.id);

function findInsider(access: AccessContext, id: string | undefined): FakeLoanInsider {
  const insider = insidersOf(access).find((row) => row.id === id);
  if (!insider) throw notFound();
  return insider;
}

const insiderWire = (insider: FakeLoanInsider) => ({
  id: insider.id,
  member_id: insider.memberId,
  capacity: insider.capacity,
  related_to_member_id: insider.relatedToMemberId,
  relationship: insider.relationship,
  user_account_id: insider.userId,
  effective_from: wireOfIso(insider.effectiveFrom),
  decision: decisionWire(insider.decision),
  end:
    insider.end === null
      ? null
      : {
          ends_on: wireOfIso(insider.end.endsOn),
          proposed_by: insider.end.proposedBy,
          proposed_at: insider.end.proposedAt,
          agreed_by: insider.end.agreedBy,
          agreed_at: insider.end.agreedAt,
          self_approved: insider.end.agreedBy === insider.end.proposedBy,
        },
  row_version: insider.rowVersion,
});

const changeWire = ({ id, decision, rowVersion }: FakeLoanInsider) => ({
  id,
  status: decision.status,
  row_version: rowVersion,
});

const aYearAfter = (iso: string) => {
  const [year = '', ...rest] = iso.split('-');
  return [String(Number(year) + 1), ...rest].join('-');
};

/** At the proposal, and again at the approval. */
function requireAdmissible(access: AccessContext, insider: FakeLoanInsider): void {
  const { memberId, capacity, relatedToMemberId, relationship, userId } = insider;
  const related = relatedToMemberId !== null && relationship !== null;
  const unrelated = relatedToMemberId === null && relationship === null;
  if (!(capacity === 'RELATED' ? related : unrelated) || relatedToMemberId === memberId) {
    throw refuse(
      'insider_relation_invalid',
      'The relation does not fit.',
      422,
      'related_to_member_id',
    );
  }
  for (const id of [memberId, relatedToMemberId].filter((one) => one !== null)) {
    const member = (access.state.members ?? []).find(
      (row) => row.id === id && row.organisationId === access.organisation.id,
    );
    if (!member || !ADMITTED.includes(member.status)) {
      throw refuse('member_not_found', 'The member is not on the register.');
    }
  }
  if (insider.effectiveFrom > aYearAfter(today(access))) {
    throw refuse('effective_from_too_far', 'The start is more than a year away.');
  }
  // An entry counts through its last day, once somebody agreed to it.
  const counting = insidersOf(access).filter(
    (row) =>
      row.id !== insider.id &&
      (row.decision.status === 'APPROVED' || row.decision.status === 'PENDING'),
  );
  const agreedEnd = ({ end: last }: FakeLoanInsider) =>
    last !== null && last.agreedBy !== null ? last.endsOn : null;
  const others = counting.filter((row) => agreedEnd(row) === null);
  if (userId !== null) {
    const isStaff = access.state.memberships.some(
      (row) =>
        row.userId === userId &&
        row.organisationId === access.organisation.id &&
        row.status === 'ACTIVE',
    );
    if (!isStaff) {
      throw refuse('login_not_staff', 'The login is not staff.', 422, 'user_account_id');
    }
    const taken = counting.some(
      (row) =>
        row.userId === userId &&
        row.memberId !== memberId &&
        (agreedEnd(row) ?? '9999-12-31') >= today(access),
    );
    if (taken) {
      throw refuse('login_taken', 'The login belongs to another member.', 409);
    }
  }
  const same = others.some(
    (row) =>
      row.memberId === memberId &&
      row.capacity === capacity &&
      row.userId === userId &&
      row.relatedToMemberId === relatedToMemberId,
  );
  if (same) throw refuse('insider_exists', 'The member is on the register already.', 409);
}

const propose = async (context: RouteContext): Promise<void> => {
  const raw = await readBody(context.req);
  const body = objectBody(raw, [
    ...['member_id', 'capacity', 'related_to_member_id', 'relationship'],
    ...['user_account_id', 'effective_from'],
  ]);
  const text = (name: string, required = false) => stringField(body, name, { required }) ?? null;
  const capacity = text('capacity', true) ?? '';
  const relationship = text('relationship');
  const from = text('effective_from', true) ?? '';
  const memberId = text('member_id', true) ?? '';
  const relatedToMemberId = text('related_to_member_id');
  const userId = text('user_account_id');
  if (
    !CAPACITIES.includes(capacity) ||
    (relationship !== null && !RELATIONSHIPS.includes(relationship)) ||
    !DATE.test(from)
  ) {
    throw malformed();
  }
  const access = lendingWriter(context, 'loan_insider.propose');
  sendIdempotentWith(context, raw, () => {
    const insider: FakeLoanInsider = {
      id: randomUUID(),
      organisationId: access.organisation.id,
      memberId,
      capacity: capacity as FakeLoanInsider['capacity'],
      relatedToMemberId,
      relationship,
      userId,
      effectiveFrom: isoOf(from),
      end: null,
      decision: proposedBy(access.claims.userId),
      rowVersion: 0,
    };
    requireAdmissible(access, insider);
    access.state.loanInsiders = [...(access.state.loanInsiders ?? []), insider];
    return { status: 201, body: changeWire(insider) };
  });
};

/** What each act on one entry does, answered with the entry's state. */
const act =
  (
    permission: string,
    change: (access: AccessContext, insider: FakeLoanInsider, raw: unknown) => void,
  ) =>
  async (context: RouteContext) => {
    const raw = await readBody(context.req);
    const access = lendingWriter(context, permission);
    sendIdempotentWith(context, raw ?? {}, () => {
      const insider = findInsider(access, context.params.insider_id);
      change(access, insider, raw);
      insider.rowVersion += 1;
      return { status: 200, body: changeWire(insider) };
    });
  };

const decision = (verb: LendingVerb) =>
  act(
    verb === 'withdraw' ? 'loan_insider.propose' : 'loan_insider.approve',
    (access, insider, raw) => {
      decideLending(access, insider.decision, verb, {
        reason: statedReason(raw, verb),
        switchKey: SWITCH,
        before: () => {
          requireAdmissible(access, insider);
        },
      });
    },
  );

const end = act('loan_insider.propose', (access, insider, raw) => {
  const stated = stringField(objectBody(raw, ['ends_on']), 'ends_on', { required: true }) ?? '';
  if (!DATE.test(stated)) throw malformed();
  const endsOn = isoOf(stated);
  if (insider.decision.status !== 'APPROVED' || insider.end !== null) {
    throw refuse('insider_not_current', 'The entry is not one that can end.', 409);
  }
  if (endsOn < today(access) || endsOn < insider.effectiveFrom) {
    throw refuse('insider_end_invalid', 'The end is before today or the start.', 422, 'ends_on');
  }
  if (endsOn > aYearAfter(today(access))) {
    throw refuse('effective_from_too_far', 'The end is more than a year away.');
  }
  insider.end = {
    endsOn,
    proposedBy: access.claims.userId,
    proposedAt: new Date().toISOString(),
    agreedBy: null,
    agreedAt: null,
  };
});

function askedEnd(insider: FakeLoanInsider) {
  if (insider.end?.agreedBy !== null) {
    throw refuse('insider_end_not_asked', 'No end is waiting.', 409);
  }
  return insider.end;
}

const agreeToEnd = act('loan_insider.approve', (access, insider) => {
  const asked = askedEnd(insider);
  if (
    asked.proposedBy === access.claims.userId &&
    makerCheckerRequired(access.state, access.organisation.id, SWITCH)
  ) {
    throw refuse('self_decision', 'The proposer may not decide it.', 403);
  }
  asked.agreedBy = access.claims.userId;
  asked.agreedAt = new Date().toISOString();
});

const cancelEnd = act('loan_insider.propose', (_access, insider) => {
  askedEnd(insider);
  insider.end = null;
});

export const loanInsiderRoutes: Route[] = [
  route('GET', INSIDERS, (context) => {
    const access = lendingReader(context, 'loan_insider.view');
    const status = context.query.get('status');
    const memberId = context.query.get('member_id');
    if (status !== null && !STATUSES.includes(status)) {
      throw problem(400, 'invalid_parameter', 'A request parameter is invalid.');
    }
    const rows = insidersOf(access)
      .filter((insider) => status === null || insider.decision.status === status)
      .filter((insider) => memberId === null || insider.memberId === memberId)
      .reverse()
      .map(insiderWire);
    sendJson(context.res, 200, pageOf(rows, context.query));
  }),
  route('POST', INSIDERS, propose),
  route('GET', INSIDER, (context) => {
    const access = lendingReader(context, 'loan_insider.view');
    sendJson(context.res, 200, insiderWire(findInsider(access, context.params.insider_id)));
  }),
  route('POST', `${INSIDER}/approve`, decision('approve')),
  route('POST', `${INSIDER}/reject`, decision('reject')),
  route('POST', `${INSIDER}/withdraw`, decision('withdraw')),
  route('POST', `${INSIDER}/end`, end),
  route('POST', `${INSIDER}/end/approve`, agreeToEnd),
  route('POST', `${INSIDER}/end/cancel`, cancelEnd),
];
