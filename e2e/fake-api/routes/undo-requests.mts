import { randomUUID } from 'node:crypto';
import { canSee, mutationVisibility, requirePermission } from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeReceipt, FakeUndoRequest } from '../state.mts';
import { undoRepayment } from './loan-offsets.mts';
import { receiptReader, receiptsOf } from './receipts.mts';
import { makerCheckerRequired } from './settings.mts';
import { audit, openDay, pathId, refuse, tillsOf, unseen, writer } from './tills.mts';

/**
 * Undoing a receipt (platform #573, V117, `ReceiptReversalController`): asked for with a reason and
 * decided by a second person. Mirrors the platform's status codes and check order.
 *
 * Not modelled: a statement or a remittance that already names the receipt, held money used since,
 * and the ledger.
 */

const REQUESTS = '/api/v1/receipt-reversals';
const ASK = 'receipt.request_reversal';
const APPROVE = 'receipt.approve_reversal';
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'];

const wire = (request: FakeUndoRequest) => ({
  id: request.id,
  receipt_id: request.receiptId,
  request_reason: request.requestReason,
  status: request.status,
  outcome: request.outcome,
  requested_by: request.requestedBy,
  requested_at: request.requestedAt,
  decided_by: request.decidedBy,
  decided_at: request.decidedAt,
  decision_reason: request.decisionReason,
  self_approved: request.selfApproved,
  row_version: 0,
});

const requestsOf = ({ state, organisation }: AccessContext) =>
  (state.undoRequests ??= []).filter(({ organisationId }) => organisationId === organisation.id);

function receiptAt(
  access: AccessContext,
  receiptId: string | undefined,
  visibility: BranchVisibility,
): FakeReceipt {
  const receipt = receiptsOf(access).find(({ id }) => id === receiptId);
  if (!receipt || !canSee(visibility, receipt.branchId)) throw unseen(visibility);
  return receipt;
}

function requireUndoable(access: AccessContext, receipt: FakeReceipt): void {
  if (!['ALLOCATED', 'IN_SUSPENSE', 'SPLIT'].includes(receipt.status)) {
    throw refuse(409, 'receipt_wrong_status', 'This receipt cannot be undone.');
  }
  if (receipt.sessionId === null) return;
  const session = access.state.tillSessions?.find(({ id }) => id === receipt.sessionId);
  if (session?.status !== 'OPEN') {
    throw refuse(409, 'receipt_cash_session_over', 'The session that took the cash is over.');
  }
}

const reasonOf = (body: Record<string, unknown>): string => {
  const reason = stringField(body, 'reason', { required: false });
  if (reason === null || reason.trim() === '') {
    throw refuse(422, 'reason_required', 'A reason is required.');
  }
  return reason;
};

const now = () => new Date().toISOString();

async function ask(context: RouteContext): Promise<void> {
  const receiptId = pathId(context, 'receipt_id');
  const body = objectBody(await readBody(context.req), ['reason']);
  const access = writer(context, ASK);
  sendIdempotent(
    context,
    body,
    () => {
      const receipt = receiptAt(access, receiptId, mutationVisibility(access, ASK));
      const requestReason = reasonOf(body);
      requireUndoable(access, receipt);
      const waits = ({ receiptId: about, status }: FakeUndoRequest) =>
        about === receiptId && status === 'PENDING';
      if (requestsOf(access).some(waits)) {
        throw refuse(409, 'receipt_reversal_already_requested', 'Undoing this already waits.');
      }
      const request: FakeUndoRequest = {
        ...{ id: randomUUID(), organisationId: access.organisation.id, receiptId, requestReason },
        ...{ status: 'PENDING', outcome: null, requestedBy: access.claims.userId },
        ...{ requestedAt: now(), decidedBy: null, decidedAt: null, decisionReason: null },
        selfApproved: false,
      };
      (access.state.undoRequests ??= []).push(request);
      audit(access, 'RECEIPT_REVERSAL', request.id, 'receipt_reversal.request');
      return { ...wire(request), request_reason: null };
    },
    201,
  );
}

function undo(access: AccessContext, receipt: FakeReceipt): void {
  const on = openDay(access);
  requirePermission(access, 'journal.reverse');
  if (receipt.recordedBy === access.claims.userId) {
    throw problem(403, 'accounting.journal_self_reversal', 'Whoever posted it never reverses it.');
  }
  Object.assign(receipt, { status: 'REVERSED', reversedAt: now() });
  for (const { reference, repaid } of receipt.parts) {
    if (repaid) undoRepayment(access.state, reference, on, repaid);
  }
  const session = access.state.tillSessions?.find(({ id }) => id === receipt.sessionId);
  const till = tillsOf(access).find(({ id }) => id === session?.tillId);
  if (till) till.cashBalance = String(Number(till.cashBalance) - Number(receipt.amount));
}

const decide =
  (act: 'approve' | 'reject' | 'withdraw') =>
  async (context: RouteContext): Promise<void> => {
    const id = pathId(context, 'reversal_id');
    const body = objectBody(await readBody(context.req), act === 'reject' ? ['reason'] : []);
    const code = act === 'withdraw' ? ASK : APPROVE;
    const access = writer(context, code);
    sendIdempotent(context, body, () => {
      const request = requestsOf(access).find((candidate) => candidate.id === id);
      const receipt = receiptAt(access, request?.receiptId, mutationVisibility(access, code));
      if (request?.status !== 'PENDING') {
        throw refuse(409, 'receipt_reversal_not_pending', 'The request is not pending.');
      }
      const { userId } = access.claims;
      const own = request.requestedBy === userId;
      const selfDecision = () =>
        refuse(403, 'receipt_reversal_self_decision', 'The person who asked may not decide.');
      if (act === 'approve') {
        const key = 'require_maker_checker_for_receipt_reversals';
        if (own && makerCheckerRequired(access.state, access.organisation.id, key)) {
          throw selfDecision();
        }
        requireUndoable(access, receipt);
        undo(access, receipt);
        Object.assign(request, { status: 'APPROVED', outcome: 'REVERSED', selfApproved: own });
      } else if (act === 'reject') {
        const reason = reasonOf(body);
        if (own) throw selfDecision();
        Object.assign(request, { status: 'REJECTED', decisionReason: reason });
      } else {
        if (!own) {
          throw refuse(403, 'receipt_reversal_not_requester', 'Only who asked may withdraw it.');
        }
        request.status = 'WITHDRAWN';
      }
      Object.assign(request, { decidedBy: userId, decidedAt: now() });
      audit(access, 'RECEIPT_REVERSAL', id, `receipt_reversal.${act}`);
      return { ...wire(request), request_reason: null, decision_reason: null };
    });
  };

export const undoRequestRoutes: Route[] = [
  route('GET', REQUESTS, (context) => {
    const status = context.query.get('status');
    if (status !== null && !STATUSES.includes(status)) {
      throw problem(400, 'invalid_parameter', 'Invalid status.');
    }
    const receiptId = context.query.get('receipt_id');
    const { access, visibility } = receiptReader(context);
    const branches = new Map(receiptsOf(access).map(({ id, branchId }) => [id, branchId]));
    const rows = requestsOf(access)
      .filter((request) => canSee(visibility, branches.get(request.receiptId) ?? ''))
      .filter((request) => status === null || request.status === status)
      .filter((request) => receiptId === null || request.receiptId === receiptId)
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
    sendJson(context.res, 200, pageOf(rows.map(wire), context.query));
  }),
  route('POST', '/api/v1/receipts/:receipt_id/reversals', ask),
  ...(['approve', 'reject', 'withdraw'] as const).map((act) =>
    route('POST', `${REQUESTS}/:reversal_id/${act}`, decide(act)),
  ),
];
