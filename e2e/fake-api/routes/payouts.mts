import { randomUUID } from 'node:crypto';
import {
  branchVisibility,
  canSee,
  mutationVisibility,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakePayout } from '../state.mts';
import { heldFor } from './receipts.mts';
import { makerCheckerRequired } from './settings.mts';
import { audit, openDay, pathId, refuse, unseen, writer } from './tills.mts';

/**
 * Money owed to members (platform #572, V116, `PayoutController` and
 * `MemberHeldMoneyController`). Mirrors the platform's status codes and check order.
 *
 * Not modelled: the ledger, so whoever released the money stands for who posted its journal.
 */

const ALL = '/api/v1/payouts';
const ONE = `${ALL}/:payout_id`;
const HELD = '/api/v1/members/:member_id/held-money/payouts';
const VIEW = 'payout.view';
const PREPARE = 'payout.prepare';
const APPROVE = 'payout.approve';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CHANNELS = ['BANK', 'MOBILE_MONEY', 'CASH', 'CHEQUE'] as const;
const STATUSES = ['PENDING', 'APPROVED', 'ISSUED', 'CONFIRMED', 'FAILED', 'CANCELLED'];
const FAILURES = [
  ...['ACCOUNT_INVALID', 'NAME_MISMATCH', 'LIMIT_EXCEEDED', 'REJECTED', 'RETURNED'],
  ...['NOT_SENT', 'OTHER'],
];

const notValid = () => problem(400, 'validation_failed', 'Request validation failed.');
const byFile = ({ channel }: FakePayout) => channel === 'BANK' || channel === 'MOBILE_MONEY';

/** Cash a teller may pay: approved, or savings, which nobody approves (platform #595). */
export const payableInCash = ({ channel, status, tellerDecides }: FakePayout) =>
  channel === 'CASH' && (status === 'APPROVED' || (tellerDecides === true && status === 'PENDING'));

export const payoutWire = (payout: FakePayout) => ({
  id: payout.id,
  payout_number: payout.number,
  source_module: payout.sourceModule,
  source_journal_id: payout.id,
  member_id: payout.memberId,
  branch_id: payout.branchId,
  amount: payout.amount,
  currency_code: 'KES',
  channel: payout.channel,
  teller_decides: payout.tellerDecides ?? false,
  status: payout.status,
  payout_batch_id: payout.batchId,
  settlement_account_id: payout.accountId,
  till_session_id: payout.sessionId,
  issue_journal_id: payout.accountId ?? payout.sessionId,
  external_reference: payout.externalReference,
  failure_code: payout.failureCode,
  requested_by: payout.requestedBy,
  requested_at: payout.requestedAt,
  decided_by: payout.decidedBy,
  decided_at: payout.decidedAt,
  decision_reason: payout.decisionReason,
  row_version: payout.rowVersion,
});

export const payoutsOf = ({ state, organisation }: AccessContext) =>
  (state.payouts ??= []).filter(({ organisationId }) => organisationId === organisation.id);

export function payoutReader(context: RouteContext) {
  const access = requireContext(context);
  requireTenantContext(access);
  const visibility = branchVisibility(access, VIEW);
  if (visibility !== 'all' && visibility.size === 0) {
    throw problem(403, 'forbidden', `Missing permission: ${VIEW}.`);
  }
  return { access, visibility };
}

function list(context: RouteContext): void {
  const { access, visibility } = payoutReader(context);
  const { query, res } = context;
  const branchId = query.get('branch_id');
  const status = query.get('status');
  const channel = query.get('channel');
  if (
    (status !== null && !STATUSES.includes(status)) ||
    (channel !== null && !CHANNELS.some((value) => value === channel))
  ) {
    throw problem(400, 'invalid_parameter', 'Invalid filter.');
  }
  if (branchId !== null && !canSee(visibility, branchId)) throw unseen(visibility);
  const is = (name: string, value: string) => (query.get(name) ?? value) === value;
  const rows = payoutsOf(access)
    .filter((one) => canSee(visibility, one.branchId) && is('branch_id', one.branchId))
    .filter((one) => is('status', one.status) && is('channel', one.channel))
    .filter((one) => is('member_id', one.memberId) && is('payout_number', one.number))
    .filter((one) => is('payout_batch_id', one.batchId ?? ''))
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  sendJson(res, 200, pageOf(rows.map(payoutWire), query));
}

const requireStatus = (payout: FakePayout, ...statuses: FakePayout['status'][]) => {
  if (!statuses.includes(payout.status)) {
    throw refuse(409, 'payout_wrong_status', `The payout is ${payout.status}.`);
  }
};
const requireNoFile = (payout: FakePayout) => {
  if (payout.batchId !== null) {
    throw refuse(409, 'payout_batch_wrong_status', 'The payout is in a payment file.');
  }
};
/** Whoever released the money posted its journal, so somebody else takes it back. */
const requireNotOwnJournal = (access: AccessContext, payout: FakePayout) => {
  requirePermission(access, 'journal.reverse');
  if (payout.requestedBy === access.claims.userId) {
    throw problem(403, 'accounting.journal_self_reversal', 'Whoever posted it never reverses it.');
  }
};

type Change = (access: AccessContext, payout: FakePayout, body: Record<string, unknown>) => object;

/** One act on one payout: its body's fields, its permission, and what it changes. */
const act =
  (code: string, fields: string[], change: Change) =>
  async (context: RouteContext): Promise<void> => {
    const id = pathId(context, 'payout_id');
    const raw = await readBody(context.req);
    const body = objectBody(raw, fields);
    const access = writer(context, code);
    sendIdempotent(context, raw, () => {
      const visibility = mutationVisibility(access, code);
      const payout = payoutsOf(access).find((one) => one.id === id);
      if (!payout || !canSee(visibility, payout.branchId)) throw unseen(visibility);
      Object.assign(payout, change(access, payout, body), { rowVersion: payout.rowVersion + 1 });
      audit(access, 'PAYOUT', id, code);
      return { ...payoutWire(payout), decision_reason: null };
    });
  };

const decided = (access: AccessContext) => ({
  decidedBy: access.claims.userId,
  decidedAt: new Date().toISOString(),
});

const approve: Change = (access, payout) => {
  requireStatus(payout, 'PENDING');
  requireNoFile(payout);
  if (byFile(payout)) throw refuse(409, 'payout_wrong_status', 'A payment file pays it.');
  if (payableInCash(payout)) throw refuse(409, 'payout_wrong_status', 'A teller pays it.');
  const key = 'require_maker_checker_for_payout_batches';
  const own = payout.requestedBy === access.claims.userId;
  if (own && makerCheckerRequired(access.state, access.organisation.id, key)) {
    throw refuse(403, 'payout_self_decision', 'Whoever released the money may not approve it.');
  }
  return { status: 'APPROVED', ...decided(access) };
};

const choose: Change = (_access, payout, body) => {
  const channel = CHANNELS.find((value) => value === body.channel);
  if (!channel || typeof body.row_version !== 'number') throw notValid();
  requireStatus(payout, 'PENDING');
  requireNoFile(payout);
  if (body.row_version !== payout.rowVersion) {
    throw refuse(409, 'payout_stale', 'The payout changed.');
  }
  return { channel };
};

const cancel: Change = (access, payout, body) => {
  const reason = (stringField(body, 'reason', { required: false }) ?? '').trim();
  if (reason === '') throw refuse(422, 'reason_required', 'A reason is required.');
  requireStatus(payout, 'PENDING', 'APPROVED');
  requireNoFile(payout);
  requireNotOwnJournal(access, payout);
  return { status: 'CANCELLED', decisionReason: reason, ...decided(access) };
};

const confirm: Change = (_access, payout, body) => {
  requireStatus(payout, 'ISSUED');
  if (payout.channel === 'CHEQUE') throw refuse(409, 'payout_wrong_status', 'It is a cheque.');
  const reference = stringField(body, 'external_reference', { required: false });
  return { status: 'CONFIRMED', externalReference: reference };
};

const fail: Change = (access, payout, body) => {
  if (!FAILURES.some((code) => code === body.failure_code)) throw notValid();
  requireStatus(payout, 'ISSUED');
  if (payout.channel === 'CHEQUE') throw refuse(409, 'payout_wrong_status', 'It is a cheque.');
  requireNotOwnJournal(access, payout);
  return { status: 'FAILED', failureCode: body.failure_code };
};

/** The way asked for, else the member's preferred account's, else cash. */
export function channelFor(access: AccessContext, memberId: string, asked: unknown) {
  const stated = CHANNELS.find((value) => value === asked);
  const preferred = access.state.payoutAccounts?.find(
    (one) => one.memberId === memberId && one.status === 'APPROVED' && one.preferred,
  );
  return stated ?? preferred?.channel ?? 'CASH';
}

async function payHeldBack(context: RouteContext): Promise<void> {
  const memberId = pathId(context, 'member_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['branch_id', 'amount', 'reference', 'channel']);
  const branchId = stringField(body, 'branch_id', { required: true }) ?? '';
  const amount = stringField(body, 'amount', { required: true }) ?? '';
  const reference = stringField(body, 'reference', { required: true }) ?? '';
  if (!UUID.test(branchId) || !(Number(amount) > 0) || reference === '') throw notValid();
  const access = writer(context, PREPARE);
  sendIdempotent(
    context,
    raw,
    () => {
      const visibility = mutationVisibility(access, PREPARE);
      if (!canSee(visibility, branchId)) throw unseen(visibility);
      openDay(access);
      if ((heldFor(access, memberId).get(branchId) ?? 0) < Number(amount)) {
        throw refuse(409, 'held_money_insufficient', 'The society holds less than this.');
      }
      const payouts = (access.state.payouts ??= []);
      const payout: FakePayout = {
        ...{ id: randomUUID(), organisationId: access.organisation.id, memberId, branchId },
        ...{
          number: `P${String(300 + payouts.length).padStart(8, '0')}`,
          sourceModule: 'payments',
        },
        ...{
          amount: Number(amount).toFixed(2),
          channel: channelFor(access, memberId, body.channel),
        },
        ...{ status: 'PENDING', batchId: null, accountId: null, sessionId: null },
        ...{ externalReference: null, failureCode: null, rowVersion: 0 },
        ...{ requestedBy: access.claims.userId, requestedAt: new Date().toISOString() },
        ...{ decidedBy: null, decidedAt: null, decisionReason: null },
      };
      payouts.push(payout);
      audit(access, 'PAYOUT', payout.id, 'payout.request');
      return payoutWire(payout);
    },
    201,
  );
}

export const payoutRoutes: Route[] = [
  route('GET', ALL, list),
  route('GET', ONE, (context) => {
    const id = pathId(context, 'payout_id');
    const { access, visibility } = payoutReader(context);
    const payout = payoutsOf(access).find((one) => one.id === id);
    if (!payout || !canSee(visibility, payout.branchId)) throw unseen(visibility);
    sendJson(context.res, 200, payoutWire(payout));
  }),
  route('POST', `${ONE}/approve`, act(APPROVE, [], approve)),
  route('POST', `${ONE}/channel`, act(PREPARE, ['channel', 'row_version'], choose)),
  route('POST', `${ONE}/cancel`, act(APPROVE, ['reason'], cancel)),
  route('POST', `${ONE}/confirm`, act(PREPARE, ['external_reference'], confirm)),
  route('POST', `${ONE}/fail`, act(PREPARE, ['failure_code'], fail)),
  route('POST', HELD, payHeldBack),
];
