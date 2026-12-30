import { randomUUID } from 'node:crypto';
import { canSee, mutationVisibility } from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeSuspenseClaim, FakeSuspenseItem } from '../state.mts';
import { isoOfWire } from './members.mts';
import { paid, payingMember, receiptReader, receiptsOf } from './receipts.mts';
import { makerCheckerRequired } from './settings.mts';
import { audit, money, notValid, openDay, pathId, refuse, unseen, writer } from './tills.mts';

/**
 * Money whose owner nobody knows (platform #577, V119, `SuspenseItemController` and
 * `SuspenseResolutionController`): somebody says whose it is or that it was sent back, and a second
 * person approves. Mirrors the platform's status codes and check order.
 *
 * Not modelled: the daily escalation, a stated split, an undo request that waits, and the ledger.
 */

const ITEMS = '/api/v1/suspense-items';
const CLAIMS = '/api/v1/suspense-resolutions';
const RESOLVE = 'suspense.resolve';
const APPROVE = 'suspense.approve';
const STATUSES = ['OPEN', 'IDENTIFIED', 'REFUNDED', 'REVERSED'];

/** The seeded items, and one for each receipt that has gone to suspense since. */
function itemsOf(access: AccessContext): FakeSuspenseItem[] {
  const items = (access.state.suspenseItems ??= []);
  for (const receipt of receiptsOf(access)) {
    if (receipt.status !== 'IN_SUSPENSE') continue;
    if (items.some(({ receiptId }) => receiptId === receipt.id)) continue;
    items.push({
      ...{ id: randomUUID(), receiptId: receipt.id, status: 'OPEN', closedOn: null },
      ...{ openedOn: receipt.businessDate, settleBy: null, escalatedOn: null, claims: [] },
    });
  }
  const mine = new Set(receiptsOf(access).map(({ id }) => id));
  return items.filter(({ receiptId }) => mine.has(receiptId));
}

function receiptOf(access: AccessContext, item: FakeSuspenseItem) {
  const receipt = receiptsOf(access).find(({ id }) => id === item.receiptId);
  if (!receipt) throw new Error('An item has its receipt.');
  return receipt;
}

const itemWire = (access: AccessContext, item: FakeSuspenseItem) => {
  const receipt = receiptOf(access, item);
  return {
    id: item.id,
    receipt_id: item.receiptId,
    branch_id: receipt.branchId,
    amount: money(receipt.amount),
    currency_code: 'KES',
    status: item.status,
    opened_on: wireOfIso(item.openedOn),
    resolve_by: item.settleBy === null ? null : wireOfIso(item.settleBy),
    escalate_on: item.settleBy === null ? null : wireOfIso(item.settleBy),
    escalated_on: item.escalatedOn === null ? null : wireOfIso(item.escalatedOn),
    closed_on: item.closedOn === null ? null : wireOfIso(item.closedOn),
    opening_journal_id: item.receiptId,
    release_journal_id: item.status === 'OPEN' ? null : item.id,
    row_version: 0,
  };
};

const claimWire = (item: FakeSuspenseItem, claim: FakeSuspenseClaim) => ({
  id: claim.id,
  suspense_item_id: item.id,
  kind: claim.kind,
  member_id: claim.memberId,
  employer_id: claim.employerId,
  parts: null,
  refund_reference: claim.refundReference,
  request_reason: claim.reason,
  status: claim.status,
  requested_by: claim.requestedBy,
  requested_at: claim.requestedAt,
  decided_by: claim.decidedBy,
  decided_at: claim.decidedAt,
  decision_reason: claim.decisionReason,
  self_approved: claim.status === 'APPROVED' && claim.requestedBy === claim.decidedBy,
  row_version: 0,
});
/** A change answers without what was typed. */
const changed = (item: FakeSuspenseItem, claim: FakeSuspenseClaim) => ({
  ...claimWire(item, claim),
  ...{ request_reason: null, decision_reason: null },
});

const reasonOf = (body: Record<string, unknown>): string => {
  const reason = (stringField(body, 'reason', { required: false }) ?? '').trim();
  if (reason === '') throw refuse(422, 'reason_required', 'A reason is required.');
  return reason;
};

function itemAt(
  access: AccessContext,
  item: FakeSuspenseItem | undefined,
  visibility: BranchVisibility,
): FakeSuspenseItem {
  if (!item || !canSee(visibility, receiptOf(access, item).branchId)) throw unseen(visibility);
  return item;
}

function requireOpen({ status }: FakeSuspenseItem): void {
  if (status !== 'OPEN') {
    throw refuse(409, 'suspense_wrong_status', 'This money was settled already.');
  }
}

async function say(context: RouteContext): Promise<void> {
  const id = pathId(context, 'item_id');
  const raw = await readBody(context.req);
  const body = objectBody(raw, [
    ...['kind', 'member_id', 'employer_id', 'parts', 'refund_reference', 'reason'],
  ]);
  const access = writer(context, RESOLVE);
  const kind = stringField(body, 'kind', { required: true }) ?? '';
  const memberId = stringField(body, 'member_id', { required: false });
  const employerId = stringField(body, 'employer_id', { required: false });
  const refundReference = stringField(body, 'refund_reference', { required: false });
  if (!['IDENTIFY', 'EMPLOYER', 'REFUND'].includes(kind)) throw notValid();
  if ([memberId, employerId].some((one) => one !== null && !UUID.test(one))) throw notValid();
  sendIdempotent(
    context,
    raw,
    () => {
      const item = itemAt(
        access,
        itemsOf(access).find((one) => one.id === id),
        mutationVisibility(access, RESOLVE),
      );
      const reason = reasonOf(body);
      requireOpen(item);
      if (item.claims.some(({ status }) => status === 'PENDING')) {
        throw refuse(409, 'suspense_resolution_already_requested', 'Settling this already waits.');
      }
      const stated = [
        memberId !== null && 'IDENTIFY',
        employerId !== null && 'EMPLOYER',
        refundReference !== null && 'REFUND',
      ].filter(Boolean);
      if (stated.length !== 1 || stated[0] !== kind) {
        throw refuse(422, 'suspense_resolution_invalid', 'The kind lacks what it needs.');
      }
      openDay(access);
      if (memberId !== null) payingMember(access, memberId);
      const claim: FakeSuspenseClaim = {
        ...{ id: randomUUID(), kind: kind as FakeSuspenseClaim['kind'], memberId, employerId },
        ...{ refundReference, reason, status: 'PENDING', requestedBy: access.claims.userId },
        ...{ requestedAt: new Date().toISOString(), decidedBy: null, decidedAt: null },
        decisionReason: null,
      };
      item.claims.push(claim);
      audit(access, 'SUSPENSE_RESOLUTION', claim.id, 'suspense.request');
      return changed(item, claim);
    },
    201,
  );
}

/** Gives the money to whom the claim names, or records that it went back. */
function settle(access: AccessContext, item: FakeSuspenseItem, claim: FakeSuspenseClaim): void {
  const receipt = receiptOf(access, item);
  const closedOn = openDay(access);
  if (claim.memberId !== null) {
    const member = payingMember(access, claim.memberId);
    const pays = paid(access, member, receipt.branchId, Number(receipt.amount), null);
    Object.assign(receipt, { status: 'ALLOCATED', memberId: member.id, ...pays });
  } else if (claim.employerId !== null) {
    Object.assign(receipt, { status: 'SPLIT', employerId: claim.employerId });
  } else {
    Object.assign(receipt, { status: 'REVERSED', reversedAt: new Date().toISOString() });
  }
  Object.assign(item, { closedOn, status: claim.kind === 'REFUND' ? 'REFUNDED' : 'IDENTIFIED' });
}

const decide =
  (act: 'approve' | 'reject' | 'withdraw') =>
  async (context: RouteContext): Promise<void> => {
    const id = pathId(context, 'claim_id');
    const body = objectBody(await readBody(context.req), act === 'reject' ? ['reason'] : []);
    const code = act === 'withdraw' ? RESOLVE : APPROVE;
    const access = writer(context, code);
    sendIdempotent(context, body, () => {
      const about = (one: FakeSuspenseClaim) => one.id === id;
      const item = itemAt(
        access,
        itemsOf(access).find(({ claims }) => claims.some(about)),
        mutationVisibility(access, code),
      );
      const claim = item.claims.find(about);
      if (claim?.status !== 'PENDING') {
        throw refuse(409, 'suspense_resolution_not_pending', 'The request is not pending.');
      }
      const { userId } = access.claims;
      const own = claim.requestedBy === userId;
      const selfDecision = () =>
        refuse(403, 'suspense_resolution_self_decision', 'The person who asked may not decide.');
      if (act === 'approve') {
        const key = 'require_maker_checker_for_suspense_resolutions';
        if (own && makerCheckerRequired(access.state, access.organisation.id, key)) {
          throw selfDecision();
        }
        requireOpen(item);
        settle(access, item, claim);
        claim.status = 'APPROVED';
      } else if (act === 'reject') {
        const reason = reasonOf(body);
        if (own) throw selfDecision();
        Object.assign(claim, { status: 'REJECTED', decisionReason: reason });
      } else {
        if (!own) {
          throw refuse(403, 'suspense_resolution_not_requester', 'Only who asked may withdraw it.');
        }
        claim.status = 'WITHDRAWN';
      }
      Object.assign(claim, { decidedBy: userId, decidedAt: new Date().toISOString() });
      audit(access, 'SUSPENSE_RESOLUTION', id, `suspense.${act}`);
      return changed(item, claim);
    });
  };

function list(context: RouteContext): void {
  const { access, visibility } = receiptReader(context);
  const { query } = context;
  const status = query.get('status');
  const overdue = query.get('overdue_on');
  const branchId = query.get('branch_id');
  if (status !== null && !STATUSES.includes(status)) {
    throw problem(400, 'invalid_parameter', 'Invalid status.');
  }
  if (overdue !== null && !/^\d{2}-\d{2}-\d{4}$/.test(overdue)) {
    throw problem(400, 'invalid_parameter', 'Invalid overdue_on.');
  }
  if (branchId !== null && !canSee(visibility, branchId)) throw unseen(visibility);
  const rows = itemsOf(access)
    .filter((item) => canSee(visibility, receiptOf(access, item).branchId))
    .filter((item) => branchId === null || receiptOf(access, item).branchId === branchId)
    .filter((item) => status === null || item.status === status)
    .filter(
      ({ settleBy, status: now }) =>
        overdue === null || (now === 'OPEN' && settleBy !== null && settleBy < isoOfWire(overdue)),
    )
    .sort((a, b) => a.openedOn.localeCompare(b.openedOn) || a.id.localeCompare(b.id));
  sendJson(
    context.res,
    200,
    pageOf(
      rows.map((item) => itemWire(access, item)),
      query,
    ),
  );
}

export const suspenseRoutes: Route[] = [
  route('GET', ITEMS, list),
  route('GET', `${ITEMS}/:item_id`, (context) => {
    const id = pathId(context, 'item_id');
    const { access, visibility } = receiptReader(context);
    const item = itemAt(
      access,
      itemsOf(access).find((one) => one.id === id),
      visibility,
    );
    sendJson(context.res, 200, {
      item: itemWire(access, item),
      resolutions: item.claims.map((claim) => claimWire(item, claim)).reverse(),
    });
  }),
  route('POST', `${ITEMS}/:item_id/resolutions`, say),
  ...(['approve', 'reject', 'withdraw'] as const).map((act) =>
    route('POST', `${CLAIMS}/:claim_id/${act}`, decide(act)),
  ),
];
