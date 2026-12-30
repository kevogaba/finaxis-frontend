import { randomUUID } from 'node:crypto';
import { canSee, mutationVisibility } from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeTellerApproval, FakeTill, FakeTillSession } from '../state.mts';
import { payableInCash } from './payouts.mts';
import { makerCheckerRequired } from './settings.mts';
import {
  AMOUNT,
  audit,
  money,
  notValid,
  openDay,
  pathId,
  reader,
  refuse,
  SESSIONS,
  tillsOf,
  unseen,
  writer,
} from './tills.mts';

/**
 * Cash above a teller's own limit (platform #578, V120, `TellerApprovalController`): asked for at the
 * caller's own open session and decided by a colleague. `receipts.mts` and `teller-payouts.mts` use an
 * approval up. Mirrors the platform's status codes and check order.
 *
 * Not modelled: an approval that ends with its session, and limits of each
 * person's own: a teller's is `TELLER_LIMIT`, an approver's `APPROVER_LIMIT`.
 */

const APPROVALS = '/api/v1/teller-approvals';
const OPERATE = 'till_session.operate';
const APPROVE = 'teller_transaction.approve';
const STATUSES = ['PENDING', 'APPROVED', 'USED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'];
/** What a teller takes on their own. */
export const TELLER_LIMIT = 500_000;
/** What a colleague may approve. */
const APPROVER_LIMIT = 2_000_000;

const wire = (approval: FakeTellerApproval) => ({
  id: approval.id,
  till_session_id: approval.sessionId,
  operation: approval.operation,
  member_id: approval.memberId,
  payout_id: approval.payoutId ?? null,
  amount: money(approval.amount),
  currency_code: 'KES',
  receipt_id: approval.receiptId,
  status: approval.status,
  requested_by: approval.requestedBy,
  requested_at: approval.requestedAt,
  decided_by: approval.decidedBy,
  decided_at: approval.decidedAt,
  decision_reason: approval.decisionReason,
  self_approved: approval.selfApproved,
  row_version: 0,
});

const approvalsOf = ({ state, organisation }: AccessContext) =>
  (state.tellerApprovals ??= []).filter(({ organisationId }) => organisationId === organisation.id);

function heldAt(
  access: AccessContext,
  sessionId: string,
  visibility: BranchVisibility,
): { till: FakeTill; session: FakeTillSession } | null {
  const session = access.state.tillSessions?.find(({ id }) => id === sessionId);
  const till = tillsOf(access).find(({ id }) => id === session?.tillId);
  return session && till && canSee(visibility, till.branchId) ? { till, session } : null;
}

const now = () => new Date().toISOString();

/** What is asked for: a member's cash, or a payout with its member and amount. */
function actOf(
  access: AccessContext,
  asked: { operation: string; memberId: string; amount: string; payoutId: string },
): Pick<FakeTellerApproval, 'operation' | 'memberId' | 'amount' | 'payoutId'> {
  const invalid = refuse(422, 'teller_approval_invalid', 'The request names something else.');
  if (asked.operation === 'RECEIPT') {
    if (asked.payoutId || !UUID.test(asked.memberId) || !AMOUNT.test(asked.amount)) throw invalid;
    return { operation: 'RECEIPT', memberId: asked.memberId, amount: asked.amount };
  }
  if (asked.memberId || asked.amount || !UUID.test(asked.payoutId)) throw invalid;
  const visibility = mutationVisibility(access, 'payout.view');
  const payout = access.state.payouts?.find(({ id }) => id === asked.payoutId);
  if (!payout || !canSee(visibility, payout.branchId)) throw unseen(visibility);
  if (!payableInCash(payout)) {
    throw refuse(409, 'payout_wrong_status', 'The payout is not approved to be paid in cash.');
  }
  const { memberId, amount } = payout;
  return { operation: 'PAYOUT', memberId, amount, payoutId: payout.id };
}

async function request(context: RouteContext): Promise<void> {
  const sessionId = pathId(context, 'till_session_id');
  const body = objectBody(await readBody(context.req), [
    ...['operation', 'member_id', 'amount', 'payout_id'],
  ]);
  const operation = stringField(body, 'operation', { required: true }) ?? '';
  const payoutId = stringField(body, 'payout_id', { required: false }) ?? '';
  const memberId = stringField(body, 'member_id', { required: false }) ?? '';
  const amount = stringField(body, 'amount', { required: false }) ?? '';
  if (!['RECEIPT', 'PAYOUT'].includes(operation)) throw notValid();
  const access = writer(context, OPERATE);
  sendIdempotent(
    context,
    body,
    () => {
      const visibility = mutationVisibility(access, OPERATE);
      const held = heldAt(access, sessionId, visibility);
      if (!held) throw unseen(visibility);
      const act = actOf(access, { operation, memberId, amount, payoutId });
      const { userId } = access.claims;
      if (held.session.tellerId !== userId) {
        throw refuse(403, 'till_session_not_teller', 'Only the person who holds the till.');
      }
      if (held.session.status !== 'OPEN' || held.session.businessDate !== openDay(access)) {
        throw refuse(409, 'till_session_not_open', 'The session is not open today.');
      }
      if (Number(act.amount) <= TELLER_LIMIT) {
        throw refuse(409, 'teller_approval_not_needed', 'This is within your own limit.');
      }
      const approval: FakeTellerApproval = {
        ...{ id: randomUUID(), organisationId: access.organisation.id, sessionId },
        ...{ ...act, receiptId: null, status: 'PENDING' },
        ...{ requestedBy: userId, requestedAt: now(), decidedBy: null, decidedAt: null },
        ...{ decisionReason: null, selfApproved: false },
      };
      (access.state.tellerApprovals ??= []).push(approval);
      audit(access, 'TELLER_APPROVAL', approval.id, 'teller_approval.request');
      return wire(approval);
    },
    201,
  );
}

const decide =
  (act: 'approve' | 'reject' | 'withdraw') =>
  async (context: RouteContext): Promise<void> => {
    const id = pathId(context, 'teller_approval_id');
    const body = objectBody(await readBody(context.req), act === 'reject' ? ['reason'] : []);
    const reason = act === 'reject' ? stringField(body, 'reason', { required: false }) : null;
    const code = act === 'withdraw' ? OPERATE : APPROVE;
    const access = writer(context, code);
    sendIdempotent(context, body, () => {
      const visibility = mutationVisibility(access, code);
      const approval = approvalsOf(access).find((candidate) => candidate.id === id);
      if (!approval || !heldAt(access, approval.sessionId, visibility)) throw unseen(visibility);
      if (approval.status !== 'PENDING') {
        throw refuse(409, 'teller_approval_not_pending', 'The request is not pending.');
      }
      const { userId } = access.claims;
      const own = approval.requestedBy === userId;
      const selfDecision = () =>
        refuse(403, 'teller_approval_self_decision', 'The person who asked may not decide.');
      if (act === 'approve') {
        if (own) {
          const key = 'require_maker_checker_for_teller_limits';
          if (makerCheckerRequired(access.state, access.organisation.id, key)) throw selfDecision();
        } else if (Number(approval.amount) > APPROVER_LIMIT) {
          throw refuse(403, 'authority_limit_exceeded', 'The amount is above your limit.');
        }
        Object.assign(approval, { status: 'APPROVED', selfApproved: own });
      } else if (act === 'reject') {
        if (reason === null || reason.trim() === '') {
          throw refuse(422, 'reason_required', 'A reason is required.');
        }
        if (own) throw selfDecision();
        Object.assign(approval, { status: 'REJECTED', decisionReason: reason });
      } else {
        if (!own) {
          throw refuse(403, 'teller_approval_not_requester', 'Only who asked may withdraw it.');
        }
        approval.status = 'WITHDRAWN';
      }
      Object.assign(approval, { decidedBy: userId, decidedAt: now() });
      audit(access, 'TELLER_APPROVAL', id, `teller_approval.${act}`);
      return { ...wire(approval), decision_reason: null };
    });
  };

/** The approval that lets `cash` be taken or paid above the teller's limit, or the platform's refusal. */
export function approvalFor(
  access: AccessContext,
  approvalId: string | null,
  cash: { sessionId: string; memberId: string; amount: number; payoutId?: string },
): FakeTellerApproval | null {
  if (approvalId === null) {
    if (cash.amount <= TELLER_LIMIT) return null;
    throw refuse(403, 'authority_limit_exceeded', 'The amount is above your limit.');
  }
  const approval = approvalsOf(access).find(({ id }) => id === approvalId);
  if (!approval) throw refuse(422, 'teller_approval_unknown', 'No approval has this id.');
  if (
    approval.status !== 'APPROVED' ||
    approval.sessionId !== cash.sessionId ||
    approval.payoutId !== cash.payoutId ||
    approval.memberId !== cash.memberId ||
    Number(approval.amount) !== cash.amount
  ) {
    throw refuse(409, 'teller_approval_not_usable', 'No approval that is still good allows this.');
  }
  return approval;
}

export const tellerApprovalRoutes: Route[] = [
  route('GET', APPROVALS, (context) => {
    const status = context.query.get('status');
    if (status !== null && !STATUSES.includes(status)) {
      throw problem(400, 'invalid_parameter', 'Invalid status.');
    }
    const { access, visibility } = reader(context);
    const rows = approvalsOf(access)
      .filter(({ sessionId }) => heldAt(access, sessionId, visibility) !== null)
      .filter((approval) => status === null || approval.status === status)
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
    sendJson(context.res, 200, pageOf(rows.map(wire), context.query));
  }),
  route('GET', `${APPROVALS}/:teller_approval_id`, (context) => {
    const id = pathId(context, 'teller_approval_id');
    const { access, visibility } = reader(context);
    const approval = approvalsOf(access).find((candidate) => candidate.id === id);
    if (!approval || !heldAt(access, approval.sessionId, visibility)) throw unseen(visibility);
    sendJson(context.res, 200, wire(approval));
  }),
  route('POST', `${SESSIONS}/:till_session_id/teller-approvals`, request),
  ...(['approve', 'reject', 'withdraw'] as const).map((act) =>
    route('POST', `${APPROVALS}/:teller_approval_id/${act}`, decide(act)),
  ),
];
