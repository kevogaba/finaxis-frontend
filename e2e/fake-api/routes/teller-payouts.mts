import { randomUUID } from 'node:crypto';
import { canSee, mutationVisibility, requirePermission } from '../access.mts';
import { objectBody, readBody, stringField, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { payoutsOf, payoutWire } from './payouts.mts';
import { approvalFor } from './teller-approvals.mts';
import {
  audit,
  findTill,
  notValid,
  openDay,
  pathId,
  refuse,
  SESSIONS,
  unseen,
  writer,
} from './tills.mts';

/**
 * Paying a payout in cash at the caller's own session (platform #578, `TellerController`). Mirrors
 * the platform's status codes and check order.
 */

const OPERATE = 'till_session.operate';

async function payCash(context: RouteContext): Promise<void> {
  const id = pathId(context, 'till_session_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['payout_id', 'teller_approval_id']);
  const payoutId = stringField(body, 'payout_id', { required: true }) ?? '';
  const approvalId = stringField(body, 'teller_approval_id', { required: false });
  if (!UUID.test(payoutId)) throw notValid();
  const access = writer(context, OPERATE);
  sendIdempotent(context, raw, () => {
    const { state } = access;
    const visibility = mutationVisibility(access, OPERATE);
    const session = state.tillSessions?.find((candidate) => candidate.id === id);
    if (!session) throw unseen(visibility);
    const till = findTill(access, session.tillId, visibility);
    const reads = mutationVisibility(access, 'payout.view');
    const payout = payoutsOf(access).find((one) => one.id === payoutId);
    if (!payout || !canSee(reads, payout.branchId)) throw unseen(reads);
    if (session.tellerId !== access.claims.userId) {
      throw refuse(403, 'till_session_not_teller', 'Only the person who holds the till.');
    }
    if (payout.sessionId === id) return payoutWire(payout);
    if (payout.channel !== 'CASH' || payout.status !== 'APPROVED') {
      throw refuse(409, 'payout_wrong_status', 'The payout is not approved to be paid in cash.');
    }
    if (till.kind === 'VAULT') throw refuse(409, 'till_not_for_members', 'This is a vault.');
    if (session.status !== 'OPEN' || session.businessDate !== openDay(access)) {
      throw refuse(409, 'till_session_not_open', 'The session is not open today.');
    }
    const amount = Number(payout.amount);
    if (Number(till.cashBalance) < amount) {
      throw refuse(409, 'till_cash_insufficient', 'The till holds less than the payout.');
    }
    const cash = { sessionId: id, memberId: payout.memberId, amount, payoutId };
    const approval = approvalFor(access, approvalId, cash);
    if (payout.branchId !== till.branchId) requirePermission(access, 'journal.post_inter_branch');
    if (approval) approval.status = 'USED';
    till.cashBalance = String(Number(till.cashBalance) - amount);
    Object.assign(payout, {
      ...{ status: 'CONFIRMED', sessionId: id, rowVersion: payout.rowVersion + 2 },
    });
    (state.tillMovements ??= []).push({
      ...{ id: randomUUID(), sessionId: id, type: 'PAYOUT', amount: `-${payout.amount}` },
      at: new Date().toISOString(),
      origin: { type: 'PAYOUT', id: payoutId, number: payout.number, memberId: payout.memberId },
    });
    audit(access, 'PAYOUT', payoutId, 'payout.pay_cash');
    return { ...payoutWire(payout), decision_reason: null };
  });
}

export const tellerPayoutRoutes: Route[] = [
  route('POST', `${SESSIONS}/:till_session_id/payouts`, payCash),
];
