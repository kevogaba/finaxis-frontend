import { randomUUID } from 'node:crypto';
import { canSee, mutationVisibility } from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeCashTransfer, FakeTill, FakeTillSession } from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';
import { makerCheckerRequired } from './settings.mts';
import {
  AMOUNT,
  audit,
  money,
  moveCash,
  notValid,
  openDay,
  pathId,
  reader,
  refuse,
  tillsOf,
  unseen,
  writer,
} from './tills.mts';

/**
 * Cash between tills (platform #570, V114, `CashTransferController`): asked for by who holds the
 * source, decided by a second person, and moved once, when who holds the destination counts it in.
 * Mirrors the platform's status codes and check order.
 *
 * Not modelled: the approver's authority limit, and the journal is an id alone.
 */

const TRANSFERS = '/api/v1/cash-transfers';
const REQUEST = 'cash_transfer.request';
const APPROVE = 'cash_transfer.approve';
const OPERATE = 'till_session.operate';
const STATUSES = ['PENDING', 'APPROVED', 'RECEIVED', 'REJECTED', 'WITHDRAWN', 'CANCELLED'];

const transferWire = (transfer: FakeCashTransfer) => ({
  id: transfer.id,
  from_till_id: transfer.fromTillId,
  to_till_id: transfer.toTillId,
  amount: money(transfer.amount),
  currency_code: 'KES',
  status: transfer.status,
  request_reason: transfer.requestReason,
  requested_by: transfer.requestedBy,
  requested_at: transfer.requestedAt,
  decided_by: transfer.decidedBy,
  decided_at: transfer.decidedAt,
  decision_reason: transfer.decisionReason,
  self_approved: transfer.selfApproved,
  received_by: transfer.receivedBy,
  received_at: transfer.receivedAt,
  journal_entry_id: transfer.journalEntryId,
  cancelled_by: transfer.cancelledBy,
  cancelled_at: transfer.cancelledAt,
  cancel_reason: transfer.cancelReason,
});

const transfersOf = ({ state, organisation }: AccessContext) =>
  (state.cashTransfers ??= []).filter(({ organisationId }) => organisationId === organisation.id);

function tillOf(access: AccessContext, id: string): FakeTill {
  const till = tillsOf(access).find((candidate) => candidate.id === id);
  if (!till) throw refuse(422, 'cash_transfer_invalid', 'Cash moves between two tills.');
  return till;
}

const visible = (access: AccessContext, visibility: BranchVisibility) => (row: FakeCashTransfer) =>
  [row.fromTillId, row.toTillId].some((id) => canSee(visibility, tillOf(access, id).branchId));

const now = () => new Date().toISOString();

interface Ends {
  from: FakeTill;
  to: FakeTill;
  sender: FakeTillSession;
  receiver: FakeTillSession | undefined;
}

/** Both tills in use, and somebody who may send holding the source. */
function endsOf(access: AccessContext, fromTillId: string, toTillId: string): Ends {
  if (fromTillId === toTillId) {
    throw refuse(422, 'cash_transfer_invalid', 'Cash moves between two tills.');
  }
  const from = tillOf(access, fromTillId);
  const to = tillOf(access, toTillId);
  if (from.status !== 'ACTIVE' || to.status !== 'ACTIVE') {
    throw refuse(409, 'till_closed', 'The till is closed.');
  }
  const live = (id: string) =>
    access.state.tillSessions?.find(({ tillId, status }) => tillId === id && status !== 'CLOSED');
  const sender = live(fromTillId);
  if (
    !sender ||
    (sender.status !== 'OPEN' && (from.kind === 'VAULT' || sender.varianceStatus === 'PENDING'))
  ) {
    throw refuse(409, 'till_session_not_open', 'Nobody holds the till the cash leaves.');
  }
  return { from, to, sender, receiver: live(toTillId) };
}

function requireRoom({ from, to }: Ends, amount: number): void {
  if (amount <= 0) throw refuse(422, 'cash_transfer_invalid', 'The amount is above zero.');
  if (Number(from.cashBalance) < amount) {
    throw refuse(409, 'till_cash_insufficient', 'The till holds less than the transfer.');
  }
  if (to.cashLimit !== null && Number(to.cashBalance) + amount > Number(to.cashLimit)) {
    throw refuse(409, 'till_limit_exceeded', 'The till would hold more than its limit.');
  }
}

async function request(context: RouteContext): Promise<void> {
  const body = objectBody(await readBody(context.req), [
    ...['from_till_id', 'to_till_id', 'amount', 'reason'],
  ]);
  const fromTillId = stringField(body, 'from_till_id', { required: true }) ?? '';
  const toTillId = stringField(body, 'to_till_id', { required: true }) ?? '';
  const amount = stringField(body, 'amount', { required: true }) ?? '';
  const reason = stringField(body, 'reason', { required: false });
  if (!AMOUNT.test(amount)) throw notValid();
  const access = writer(context, REQUEST);
  sendIdempotent(
    context,
    body,
    () => {
      const visibility = mutationVisibility(access, REQUEST);
      const source = tillsOf(access).find(({ id }) => id === fromTillId);
      if (!source || !canSee(visibility, source.branchId)) throw unseen(visibility);
      const ends = endsOf(access, fromTillId, toTillId);
      requireRoom(ends, Number(amount));
      if (ends.sender.tellerId !== access.claims.userId) {
        throw refuse(403, 'till_session_not_teller', 'Only the person who holds it sends cash.');
      }
      openDay(access);
      const transfer: FakeCashTransfer = {
        ...{ id: randomUUID(), organisationId: access.organisation.id, fromTillId, toTillId },
        ...{ amount, status: 'PENDING', requestReason: reason },
        ...{ requestedBy: access.claims.userId, requestedAt: now() },
        ...{ decidedBy: null, decidedAt: null, decisionReason: null, selfApproved: false },
        ...{ receivedBy: null, receivedAt: null, journalEntryId: null },
        ...{ cancelledBy: null, cancelledAt: null, cancelReason: null },
      };
      (access.state.cashTransfers ??= []).push(transfer);
      audit(access, 'CASH_TRANSFER', transfer.id, 'cash_transfer.request');
      return transferWire(transfer);
    },
    201,
  );
}

/** A transfer the caller may act on, by the branch the cash leaves. */
function actedOn(access: AccessContext, id: string, code: string): FakeCashTransfer {
  const visibility = mutationVisibility(access, code);
  const transfer = transfersOf(access).find((candidate) => candidate.id === id);
  if (!transfer || !canSee(visibility, tillOf(access, transfer.fromTillId).branchId)) {
    throw unseen(visibility);
  }
  return transfer;
}

const requirePending = ({ status }: FakeCashTransfer) => {
  if (status !== 'PENDING') {
    throw refuse(409, 'cash_transfer_not_pending', 'The transfer is not pending.');
  }
};
const selfDecision = () =>
  refuse(403, 'cash_transfer_self_decision', 'The person who asked may not decide it.');

type Decision = 'approve' | 'reject' | 'withdraw' | 'cancel';

const decide =
  (act: Decision) =>
  async (context: RouteContext): Promise<void> => {
    const id = pathId(context, 'cash_transfer_id');
    const reasoned = act === 'reject' || act === 'cancel';
    const body = objectBody(await readBody(context.req), reasoned ? ['reason'] : []);
    const reason = reasoned ? stringField(body, 'reason', { required: false }) : null;
    const code = act === 'withdraw' ? REQUEST : APPROVE;
    const access = writer(context, code);
    sendIdempotent(context, body, () => {
      const transfer = actedOn(access, id, code);
      const { userId } = access.claims;
      const own = transfer.requestedBy === userId;
      if (act !== 'cancel') requirePending(transfer);
      if (reasoned && (reason === null || reason.trim() === '')) {
        throw refuse(422, 'reason_required', 'A reason is required.');
      }
      const decided = { decidedBy: userId, decidedAt: now() };
      if (act === 'approve') {
        if (
          own &&
          makerCheckerRequired(
            access.state,
            access.organisation.id,
            'require_maker_checker_for_cash_transfers',
          )
        ) {
          throw selfDecision();
        }
        requireRoom(
          endsOf(access, transfer.fromTillId, transfer.toTillId),
          Number(transfer.amount),
        );
        Object.assign(transfer, { status: 'APPROVED', ...decided, selfApproved: own });
      } else if (act === 'reject') {
        if (own) throw selfDecision();
        Object.assign(transfer, { status: 'REJECTED', ...decided, decisionReason: reason });
      } else if (act === 'withdraw') {
        if (!own) {
          throw refuse(403, 'cash_transfer_not_requester', 'Only who asked may withdraw it.');
        }
        Object.assign(transfer, { status: 'WITHDRAWN', ...decided });
      } else {
        if (transfer.status !== 'APPROVED') {
          throw refuse(409, 'cash_transfer_not_approved', 'The transfer is not approved.');
        }
        Object.assign(transfer, {
          ...{ status: 'CANCELLED', cancelledBy: userId, cancelledAt: now(), cancelReason: reason },
        });
      }
      audit(access, 'CASH_TRANSFER', transfer.id, `cash_transfer.${act}`);
      return transferWire(transfer);
    });
  };

async function receive(context: RouteContext): Promise<void> {
  const id = pathId(context, 'cash_transfer_id');
  const body = objectBody(await readBody(context.req), ['counted_amount']);
  const counted = stringField(body, 'counted_amount', { required: true }) ?? '';
  if (!AMOUNT.test(counted)) throw notValid();
  const access = writer(context, OPERATE);
  sendIdempotent(context, body, () => {
    const visibility = mutationVisibility(access, OPERATE);
    const transfer = transfersOf(access).find((candidate) => candidate.id === id);
    if (!transfer || !canSee(visibility, tillOf(access, transfer.toTillId).branchId)) {
      throw unseen(visibility);
    }
    if (transfer.status !== 'APPROVED') {
      throw refuse(409, 'cash_transfer_not_approved', 'The transfer is not approved.');
    }
    const { from, to, sender, receiver } = endsOf(access, transfer.fromTillId, transfer.toTillId);
    const today = openDay(access);
    if (receiver?.status !== 'OPEN' || receiver.businessDate !== today) {
      throw refuse(409, 'till_session_not_open', 'The till has no open session today.');
    }
    const { userId } = access.claims;
    if (receiver.tellerId !== userId) {
      throw refuse(403, 'till_session_not_teller', 'Only the person who holds it takes cash in.');
    }
    if (sender.tellerId === userId) {
      throw refuse(403, 'cash_transfer_same_holder', 'Cash goes from one person to another.');
    }
    const amount = Number(transfer.amount);
    if (Number(counted) !== amount) {
      throw refuse(409, 'cash_transfer_miscounted', 'What was counted is not what was sent.');
    }
    requireRoom({ from, to, sender, receiver }, amount);
    if (access.claims.branchId !== to.branchId) {
      throw problem(403, 'accounting.context_mismatch', 'The branch is not the active one.');
    }
    const origin = { type: 'CASH_TRANSFER', id, number: null, memberId: null } as const;
    moveCash(access, from, sender, -amount, 'TRANSFER_OUT', origin);
    moveCash(access, to, receiver, amount, 'TRANSFER_IN', origin);
    Object.assign(transfer, {
      ...{ status: 'RECEIVED', receivedBy: userId, receivedAt: now() },
      journalEntryId: randomUUID(),
    });
    audit(access, 'CASH_TRANSFER', id, 'cash_transfer.receive');
    return transferWire(transfer);
  });
}

export const cashTransferRoutes: Route[] = [
  route('GET', TRANSFERS, (context) => {
    const status = context.query.get('status');
    const tillId = context.query.get('till_id');
    if (status !== null && !STATUSES.includes(status)) {
      throw problem(400, 'invalid_parameter', 'Invalid status.');
    }
    if (tillId !== null && !UUID_PATTERN.test(tillId)) {
      throw problem(400, 'invalid_parameter', 'Invalid till_id.');
    }
    const { access, visibility } = reader(context);
    const rows = transfersOf(access)
      .filter(visible(access, visibility))
      .filter((transfer) => status === null || transfer.status === status)
      .filter(({ fromTillId, toTillId }) => !tillId || [fromTillId, toTillId].includes(tillId))
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
    sendJson(context.res, 200, pageOf(rows.map(transferWire), context.query));
  }),
  route('POST', TRANSFERS, request),
  route('GET', `${TRANSFERS}/:cash_transfer_id`, (context) => {
    const id = pathId(context, 'cash_transfer_id');
    const { access, visibility } = reader(context);
    const transfer = transfersOf(access).find((candidate) => candidate.id === id);
    if (!transfer || !visible(access, visibility)(transfer)) throw unseen(visibility);
    sendJson(context.res, 200, transferWire(transfer));
  }),
  ...(['approve', 'reject', 'withdraw', 'cancel'] as const).map((act) =>
    route('POST', `${TRANSFERS}/:cash_transfer_id/${act}`, decide(act)),
  ),
  route('POST', `${TRANSFERS}/:cash_transfer_id/receive`, receive),
];
