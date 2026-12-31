import { mutationVisibility, requireContext, requireTenantContext } from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import {
  objectBody,
  pageOf,
  problem,
  readBody,
  readRawBody,
  reasonField,
  sendJson,
  stringField,
  UUID,
} from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { isoOfWire, wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeUnclaimedCase, RunState } from '../state.mts';
import { businessDay, movementsOf, reader, refuse, SAVINGS, seen } from './deposit-accounts.mts';
import { FILE_STARTS, invalidParameter, isWireDate, sendFile } from './members.mts';
import { moveSavings } from './savings-transfers.mts';
import { unseen } from './savings-withdrawals.mts';
import { makerCheckerRequired } from './settings.mts';
import { cents, sumOf, wireAmount } from './share-accounts.mts';

/**
 * Savings nobody used for as long as the law allows (platform #599, `UnclaimedSavingsController`): the
 * notice, the general meeting's minute, the proposal and its decision, which empties and closes the
 * account. The platform opens the cases by itself in a daily job, so a scenario holds them already.
 */

const BASE = '/api/v1/deposits/unclaimed-savings';
const ONE = `${BASE}/:case_id`;
const MANAGE = 'unclaimed_asset.manage';
const APPROVE = 'unclaimed_asset.approve';
const STATUSES = [
  ...['OPEN', 'NOTIFIED', 'PENDING', 'REMITTED'],
  ...['RESERVED', 'RETURNED', 'RESTORED', 'RECLAIMED'],
];
const MAX_FILE = 5 * 1024 * 1024;

const refused = (status: number, code: string) =>
  refuse(status, `unclaimed_${code}`, 'Not possible now.');

function accountOf(state: RunState, { accountId }: Pick<FakeUnclaimedCase, 'accountId'>) {
  const account = state.depositAccounts?.find(({ id }) => id === accountId);
  if (!account) throw new Error('A case is about an account.');
  return account;
}

function noticeEnds({ memberToldOn, kinToldOn, noticeDays }: FakeUnclaimedCase): string | null {
  const last = [memberToldOn, kinToldOn]
    .filter((day) => day !== null)
    .sort()
    .at(-1);
  if (last === undefined) return null;
  const end = new Date(`${last}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + noticeDays);
  return end.toISOString().slice(0, 10);
}

function wire(state: RunState, one: FakeUnclaimedCase) {
  const account = accountOf(state, one);
  const day = (iso: string | null) => (iso === null ? null : wireOfIso(iso));
  return {
    id: one.id,
    savings_account_id: account.id,
    account_number: account.accountNumber,
    member_id: account.memberId,
    branch_id: account.branchId,
    asset_class: 'SAVINGS',
    presumed_on: wireOfIso(one.presumedOn),
    destination: one.destination,
    notice_days: one.noticeDays,
    needs_general_meeting: one.needsMeeting,
    status: one.status,
    member_told_on: day(one.memberToldOn),
    kin_told_on: day(one.kinToldOn),
    notice_ends_on: day(noticeEnds(one)),
    has_meeting_minute: one.minute !== null,
    proposed_by: one.proposedBy,
    proposed_at: one.proposedAt,
    return_reason: one.returnReason,
    decided_by: one.decidedBy,
    decided_at: one.decidedAt,
    self_approved: one.decidedBy !== null && one.decidedBy === one.proposedBy,
    amount: one.amount,
    movement_id: one.amount === null ? null : one.id,
    restored_movement_id: one.status === 'RESTORED' ? one.id : null,
    external_reference: one.externalReference,
    row_version: 0,
  };
}

/** The cases of the savings accounts at the branches of `visibility`, the newest first. */
export function casesAt(
  context: RouteContext,
  access: AccessContext,
  visibility: BranchVisibility,
): FakeUnclaimedCase[] {
  const accounts = seen(context, SAVINGS, access.organisation.id, visibility);
  return (context.state.unclaimedCases ?? [])
    .filter(({ accountId }) => accounts.some(({ id }) => id === accountId))
    .sort((a, b) => b.id.localeCompare(a.id));
}

function found(context: RouteContext, access: AccessContext, visibility: BranchVisibility) {
  const id = context.params.case_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('case_id');
  const one = casesAt(context, access, visibility).find((each) => each.id === id);
  if (!one) throw unseen(visibility);
  return one;
}

function list(context: RouteContext): void {
  const { access, visibility } = reader(context, SAVINGS);
  const status = context.query.get('status');
  if (status !== null && !STATUSES.includes(status)) throw invalidParameter('status');
  const rows = casesAt(context, access, visibility).filter(
    (one) => status === null || one.status === status,
  );
  const page = pageOf(rows, context.query);
  sendJson(context.res, 200, {
    ...page,
    items: page.items.map((one) => wire(context.state, one)),
  });
}

function detail(context: RouteContext): void {
  const { access, visibility } = reader(context, SAVINGS);
  sendJson(context.res, 200, wire(context.state, found(context, access, visibility)));
}

function download(context: RouteContext): void {
  const { access, visibility } = reader(context, SAVINGS);
  const { minute } = found(context, access, visibility);
  if (minute === null) {
    throw problem(404, 'resource_not_found', 'The requested resource was not found.');
  }
  sendFile(context, minute);
}

const answer = ({ id, status }: FakeUnclaimedCase) => ({ id, status, row_version: 0 });
const undecided = ({ status }: FakeUnclaimedCase) => status === 'OPEN' || status === 'NOTIFIED';

function writer(context: RouteContext, code: string) {
  const access = requireContext(context);
  requireTenantContext(access);
  return { access, visibility: mutationVisibility(access, code) };
}

async function attach(context: RouteContext): Promise<void> {
  const { access, visibility } = writer(context, MANAGE);
  const file = await readRawBody(context.req);
  const one = found(context, access, visibility);
  const contentType = context.req.headers['content-type'] ?? '';
  const stop = (status: number, code: string) => problem(status, code, 'Not accepted.');
  if (file.length > MAX_FILE) throw stop(413, 'request_body_too_large');
  const content = file.toString('base64');
  sendIdempotent(context, [contentType, content], () => {
    if (!undecided(one)) throw refused(409, 'state_invalid');
    if (file.length === 0) throw stop(422, 'document_store.empty');
    const start = FILE_STARTS[contentType];
    if (!start) throw stop(422, 'document_store.type_not_allowed');
    if (start.some((byte, index) => file[index] !== byte)) {
      throw stop(422, 'document_store.content_mismatch');
    }
    one.minute = { contentType, content };
    return answer(one);
  });
}

interface Act {
  one: FakeUnclaimedCase;
  access: AccessContext;
  state: RunState;
  body: Record<string, unknown>;
}

const mutation = (
  verb: string,
  code: string,
  fields: readonly string[],
  perform: (act: Act) => void,
): Route =>
  route('POST', `${ONE}/${verb}`, async (context) => {
    const { access, visibility } = writer(context, code);
    const raw = await readBody(context.req);
    const body = objectBody(raw ?? {}, [...fields]);
    sendIdempotent(context, raw ?? {}, () => {
      const one = found(context, access, visibility);
      perform({ one, access, state: context.state, body });
      return answer(one);
    });
  });

/** `UnclaimedCaseRules`: nobody came back, and the account may be emptied. */
function requireLeaving(state: RunState, one: FakeUnclaimedCase) {
  const account = accountOf(state, one);
  if (account.lastMemberActivityOn !== null && account.lastMemberActivityOn >= one.presumedOn) {
    throw refused(409, 'member_returned');
  }
  const balance = sumOf(movementsOf(state, account.id));
  if (account.status === 'FROZEN' || cents(account.heldAmount) > 0 || balance <= 0) {
    throw refused(409, 'account_not_ready');
  }
  return { account, balance };
}

function told(value: unknown, one: FakeUnclaimedCase, today: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !isWireDate(value)) throw refused(422, 'notice_invalid');
  const day = isoOfWire(value);
  if (day === null || day < one.presumedOn || day > today) throw refused(422, 'notice_invalid');
  return day;
}

export const unclaimedSavingsRoutes: readonly Route[] = [
  route('GET', BASE, list),
  route('GET', ONE, detail),
  route('GET', `${ONE}/meeting-minute`, download),
  route('POST', `${ONE}/meeting-minute`, attach),
  mutation('notices', MANAGE, ['member_told_on', 'kin_told_on'], ({ one, access, state, body }) => {
    if (!undecided(one)) throw refused(409, 'state_invalid');
    const today = businessDay(state, access);
    const member = told(body.member_told_on, one, today);
    const kin = told(body.kin_told_on, one, today);
    if (member === null && kin === null) throw refused(422, 'notice_invalid');
    Object.assign(one, {
      memberToldOn: member ?? one.memberToldOn,
      kinToldOn: kin ?? one.kinToldOn,
      status: 'NOTIFIED',
    });
  }),
  mutation('propose', MANAGE, [], ({ one, access, state }) => {
    if (one.status !== 'NOTIFIED') throw refused(409, 'state_invalid');
    if ((noticeEnds(one) ?? '9') >= businessDay(state, access)) {
      throw refused(409, 'notice_running');
    }
    if (one.needsMeeting && one.minute === null) throw refused(409, 'minute_required');
    requireLeaving(state, one);
    Object.assign(one, {
      ...{ status: 'PENDING', proposedBy: access.claims.userId, returnReason: null },
      proposedAt: new Date().toISOString(),
    });
  }),
  mutation('withdraw', MANAGE, [], ({ one, access }) => {
    if (one.status !== 'PENDING') throw refused(409, 'state_invalid');
    if (one.proposedBy !== access.claims.userId) throw refused(403, 'not_proposer');
    Object.assign(one, { status: 'NOTIFIED', proposedBy: null, proposedAt: null });
  }),
  mutation('reject', APPROVE, ['reason'], ({ one, access, body }) => {
    const reason = reasonField(body, true);
    if (one.status !== 'PENDING') throw refused(409, 'state_invalid');
    if (one.proposedBy === access.claims.userId) throw refused(403, 'self_decision');
    Object.assign(one, {
      ...{ status: 'NOTIFIED', proposedBy: null, proposedAt: null, returnReason: reason },
    });
  }),
  mutation('approve', APPROVE, [], ({ one, access, state }) => {
    if (one.status !== 'PENDING') throw refused(409, 'state_invalid');
    const secondPerson = makerCheckerRequired(
      state,
      access.organisation.id,
      'require_maker_checker_for_unclaimed_assets',
    );
    if (one.proposedBy === access.claims.userId && secondPerson) {
      throw refused(403, 'self_decision');
    }
    const { account, balance } = requireLeaving(state, one);
    if (access.claims.branchId !== account.branchId) {
      throw problem(403, 'accounting.context_mismatch', 'The branch is not the active one.');
    }
    moveSavings(access, account, 'UNCLAIMED', -balance, one.id);
    Object.assign(account, { status: 'CLOSED', closedOn: businessDay(state, access) });
    Object.assign(one, {
      status: one.destination === 'AUTHORITY' ? 'REMITTED' : 'RESERVED',
      ...{ decidedBy: access.claims.userId, decidedAt: new Date().toISOString() },
      amount: wireAmount(balance),
    });
  }),
  mutation('reclaim', MANAGE, ['external_reference'], ({ one, body }) => {
    const reference = stringField(body, 'external_reference', { required: true })?.trim() ?? '';
    if (reference === '' || reference.length > 200) throw refused(422, 'reference_invalid');
    if (one.status !== 'REMITTED') throw refused(409, 'state_invalid');
    Object.assign(one, { status: 'RECLAIMED', externalReference: reference });
  }),
];
