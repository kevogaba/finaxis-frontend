import { randomUUID } from 'node:crypto';
import { canSee, requirePermission } from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type {
  FakeShareAccount,
  FakeShareOffset,
  FakeShareReversal,
  FakeShareTransfer,
  RunState,
} from '../state.mts';
import { invalidParameter } from './members.mts';
import { makerCheckerRequired } from './settings.mts';
import {
  cents,
  forbidden,
  movementsOf,
  reader,
  sumOf,
  wireAccount,
  wireAmount,
} from './share-accounts.mts';
import { act, post, postReversal, refuse, text, today, wireReversal } from './share-payments.mts';

/**
 * What waits for a second person about shares (platform #554, #556 and #558:
 * `ShareTransferController`, `ShareReversalController` and `ShareOffsetController`). An offset is
 * approved on its loan (loan-offsets.mts), so it has no route for it here.
 */

const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'];

type FakeRequest = FakeShareTransfer | FakeShareReversal | FakeShareOffset;
type Verb = 'reject' | 'withdraw';

interface Kind<Request extends FakeRequest> {
  path: string;
  /** Of the error codes: `shares.<name>_not_pending`. */
  name: 'transfer' | 'reversal' | 'offset';
  codes: Record<Verb, string>;
  rows: (state: RunState) => Request[];
  accountId: (request: Request) => string;
  wire: (state: RunState, account: FakeShareAccount, request: Request) => object;
}

const decision = (request: FakeRequest) => ({
  id: request.id,
  status: request.status,
  request_reason: request.reason,
  decided_by: request.decidedBy,
  decided_at: request.decidedAt,
  decision_reason: request.decisionReason,
  self_approved: request.status === 'APPROVED' && request.decidedBy === request.proposedBy,
  row_version: 0,
});

const TRANSFERS: Kind<FakeShareTransfer> = {
  path: '/api/v1/share-transfers',
  name: 'transfer',
  codes: { reject: 'share_transfer.approve', withdraw: 'share_transfer.request' },
  rows: (state) => (state.shareTransfers ??= []),
  accountId: ({ fromAccountId }) => fromAccountId,
  wire: (state, account, transfer) => ({
    ...decision(transfer),
    from_account_id: account.id,
    from_account_number: account.accountNumber,
    from_member_id: account.memberId,
    branch_id: account.branchId,
    to_member_id: transfer.toMemberId,
    to_account_id: transfer.toAccountId,
    amount: transfer.amount,
    currency_code: wireAccount(state, account).currency_code,
    committee_minute_reference: transfer.minuteReference,
    committee_met_on: transfer.committeeMetOn === null ? null : wireOfIso(transfer.committeeMetOn),
    requested_by: transfer.proposedBy,
    requested_at: transfer.proposedAt,
  }),
};

const REVERSALS: Kind<FakeShareReversal> = {
  path: '/api/v1/share-reversals',
  name: 'reversal',
  codes: { reject: 'share_movement.reverse', withdraw: 'share_movement.reverse' },
  rows: (state) => (state.shareReversals ??= []),
  accountId: ({ accountId }) => accountId,
  wire: (_, account, reversal) => wireReversal(account, reversal),
};

const OFFSETS: Kind<FakeShareOffset> = {
  path: '/api/v1/share-offsets',
  name: 'offset',
  codes: { reject: 'share_offset.approve', withdraw: 'share_offset.request' },
  rows: (state) => (state.shareOffsets ??= []),
  accountId: ({ accountId }) => accountId,
  wire: (state, account, offset) => ({
    ...decision(offset),
    share_account_id: account.id,
    share_account_number: account.accountNumber,
    member_id: account.memberId,
    branch_id: account.branchId,
    kind: offset.kind,
    loan_reference: offset.loanReference,
    amount: offset.amount,
    currency_code: wireAccount(state, account).currency_code,
    notice_given_on: wireOfIso(offset.noticeGivenOn),
    approving_officers: offset.approvingOfficers,
    requested_by: offset.proposedBy,
    requested_at: offset.proposedAt,
  }),
};

function visible<Request extends FakeRequest>(
  { state }: RouteContext,
  kind: Kind<Request>,
  access: AccessContext,
  visibility: BranchVisibility,
) {
  return kind.rows(state).flatMap((request) => {
    const account = state.shareAccounts?.find(
      ({ id, organisationId, branchId }) =>
        id === kind.accountId(request) &&
        organisationId === access.organisation.id &&
        canSee(visibility, branchId),
    );
    return account ? [{ request, account }] : [];
  });
}

const idOf = (context: RouteContext): string => {
  const id = context.params.request_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('request_id');
  return id;
};

function list<Request extends FakeRequest>(kind: Kind<Request>) {
  return (context: RouteContext): void => {
    const { access, visibility } = reader(context);
    const status = context.query.get('status');
    if (status !== null && !STATUSES.includes(status)) throw invalidParameter('status');
    const rows = visible(context, kind, access, visibility)
      .filter(({ request }) => status === null || request.status === status)
      .sort((a, b) => b.request.proposedAt.localeCompare(a.request.proposedAt));
    const page = pageOf(rows, context.query);
    sendJson(context.res, 200, {
      ...page,
      items: page.items.map(({ request, account }) => kind.wire(context.state, account, request)),
    });
  };
}

function detail<Request extends FakeRequest>(kind: Kind<Request>) {
  return (context: RouteContext): void => {
    const { access, visibility } = reader(context);
    const id = idOf(context);
    const found = visible(context, kind, access, visibility).find(
      ({ request }) => request.id === id,
    );
    if (!found) {
      throw visibility === 'all'
        ? problem(404, 'resource_not_found', 'The requested resource was not found.')
        : forbidden();
    }
    sendJson(context.res, 200, kind.wire(context.state, found.account, found.request));
  };
}

function pending<Request extends FakeRequest>(
  context: RouteContext,
  kind: Kind<Request>,
  { access, visibility, unseen }: ReturnType<typeof act>,
) {
  const id = idOf(context);
  return () => {
    const found = visible(context, kind, access, visibility).find(
      ({ request }) => request.id === id,
    );
    if (!found) throw unseen();
    if (found.request.status !== 'PENDING') {
      throw refuse(409, `${kind.name}_not_pending`, 'The request is not pending.');
    }
    return { ...found, own: found.request.proposedBy === access.claims.userId };
  };
}

function close(
  request: FakeRequest,
  access: AccessContext,
  status: FakeRequest['status'],
  reason: string | null = null,
): void {
  request.status = status;
  request.decidedBy = access.claims.userId;
  request.decidedAt = new Date().toISOString();
  request.decisionReason = reason;
}

function closing<Request extends FakeRequest>(kind: Kind<Request>, verb: Verb) {
  return async (context: RouteContext): Promise<void> => {
    const actor = act(context, kind.codes[verb]);
    const find = pending(context, kind, actor);
    const raw = await readBody(context.req);
    const reason = verb === 'reject' ? text(objectBody(raw, ['reason']).reason, 500) : null;
    sendIdempotent(context, raw, () => {
      const { request, account, own } = find();
      if (verb === 'reject' && own) {
        throw refuse(403, `${kind.name}_self_decision`, 'The requester may not decide it.');
      }
      if (verb === 'withdraw' && !own) {
        const asker = kind.name === 'reversal' ? 'proposer' : 'requester';
        throw refuse(403, `${kind.name}_not_${asker}`, 'Only the requester may withdraw it.');
      }
      close(request, actor.access, verb === 'reject' ? 'REJECTED' : 'WITHDRAWN', reason);
      return kind.wire(context.state, account, request);
    });
  };
}

const memberOf = (state: RunState, access: AccessContext, id: unknown) =>
  state.members?.find(
    (member) => member.id === id && member.organisationId === access.organisation.id,
  );
const APPLICANT = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'WITHDRAWN'];

/** `ShareTransferService`'s rules, judged when it is asked for and again when it is approved. */
function requireMovable(
  state: RunState,
  access: AccessContext,
  from: FakeShareAccount,
  toMemberId: unknown,
  amount: string,
  orApplicant: boolean,
) {
  const receiver = memberOf(state, access, toMemberId);
  if (!receiver) throw refuse(422, 'transferee_unknown', 'The transferee is unknown.');
  if (from.closedOn !== null) throw refuse(409, 'account_closed', 'The share account is closed.');
  if (receiver.status !== 'ACTIVE' && !(orApplicant && APPLICANT.includes(receiver.status))) {
    throw refuse(409, 'transferee_not_active', 'The transferee is not an active member.');
  }
  const terms = state.shareProductVersions?.find(
    ({ productId, status }) => productId === from.productId && status === 'APPROVED',
  );
  if (!terms) throw refuse(409, 'product_not_in_force', 'The product has no terms.');
  if (!terms.transferable) {
    throw refuse(409, 'product_not_transferable', 'The product is not transferable.');
  }
  if (sumOf(movementsOf(state, from.id)) < cents(amount)) {
    throw refuse(409, 'transfer_exceeds_balance', 'The account holds less.');
  }
  return receiver;
}

async function ask(context: RouteContext): Promise<void> {
  const { access, visibility, unseen } = act(context, TRANSFERS.codes.withdraw);
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['from_account_id', 'to_member_id', 'amount', 'reason']);
  const reason = text(body.reason, 500);
  const amount = Number(body.amount);
  if (!(amount > 0)) throw problem(400, 'validation_failed', 'Validation failed.');
  const { state } = context;
  sendIdempotent(
    context,
    raw,
    () => {
      const from = state.shareAccounts?.find(
        ({ id, organisationId, branchId }) =>
          id === body.from_account_id &&
          organisationId === access.organisation.id &&
          canSee(visibility, branchId),
      );
      if (!from) throw unseen();
      if (from.memberId === body.to_member_id) {
        throw refuse(422, 'transfer_to_self', 'Shares are transferred to another member.');
      }
      const receiver = requireMovable(
        state,
        access,
        from,
        body.to_member_id,
        amount.toFixed(2),
        true,
      );
      const transfer: FakeShareTransfer = {
        id: randomUUID(),
        fromAccountId: from.id,
        toMemberId: receiver.id,
        toAccountId: null,
        amount: amount.toFixed(2),
        status: 'PENDING',
        reason,
        minuteReference: null,
        committeeMetOn: null,
        proposedBy: access.claims.userId,
        proposedAt: new Date().toISOString(),
        decidedBy: null,
        decidedAt: null,
        decisionReason: null,
      };
      TRANSFERS.rows(state).push(transfer);
      return TRANSFERS.wire(state, from, transfer);
    },
    201,
  );
}

async function approveTransfer(context: RouteContext): Promise<void> {
  const actor = act(context, TRANSFERS.codes.reject);
  const find = pending(context, TRANSFERS, actor);
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['committee_minute_reference', 'committee_met_on']);
  const reference = text(body.committee_minute_reference, 200);
  const met = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text(body.committee_met_on, 10));
  if (!met) throw problem(400, 'validation_failed', 'Validation failed.');
  const metOn = `${met[3] ?? ''}-${met[2] ?? ''}-${met[1] ?? ''}`;
  const { state } = context;
  const { access } = actor;
  sendIdempotent(context, raw, () => {
    const { request: transfer, account: from, own } = find();
    if (metOn > today(state, access)) {
      throw refuse(422, 'committee_minute_invalid', 'The committee met after the business date.');
    }
    const key = 'require_maker_checker_for_share_transfers';
    if (own && makerCheckerRequired(state, access.organisation.id, key)) {
      throw refuse(403, 'transfer_self_decision', 'The requester may not decide it.');
    }
    const receiver = requireMovable(
      state,
      access,
      from,
      transfer.toMemberId,
      transfer.amount,
      false,
    );
    if (from.branchId !== access.claims.branchId) {
      throw problem(403, 'accounting.context_mismatch', 'The branch is not the active one.');
    }
    const held = state.shareAccounts?.find(
      ({ memberId, productId }) => memberId === receiver.id && productId === from.productId,
    );
    const to: FakeShareAccount = held ?? {
      ...from,
      id: randomUUID(),
      accountNumber: from.accountNumber.replace(/^.*-/, `${receiver.memberNumber ?? ''}-`),
      memberId: receiver.id,
      branchId: receiver.homeBranchId,
      openedOn: today(state, access),
      payoutRoute: null,
    };
    if (to.branchId !== from.branchId) requirePermission(access, 'journal.post_inter_branch');
    if (!held) (state.shareAccounts ??= []).push(to);
    const sourceReference = `transfer:${transfer.id}`;
    post(state, access, {
      accountId: from.id,
      type: 'TRANSFER_OUT',
      amount: wireAmount(-cents(transfer.amount)),
      sourceReference,
    });
    post(state, access, {
      accountId: to.id,
      type: 'TRANSFER_IN',
      amount: transfer.amount,
      sourceReference,
    });
    transfer.toAccountId = to.id;
    transfer.minuteReference = reference;
    transfer.committeeMetOn = metOn;
    close(transfer, access, 'APPROVED');
    return TRANSFERS.wire(state, from, transfer);
  });
}

async function approveReversal(context: RouteContext): Promise<void> {
  const actor = act(context, REVERSALS.codes.reject);
  const find = pending(context, REVERSALS, actor);
  const raw = await readBody(context.req);
  const { state } = context;
  const { access } = actor;
  sendIdempotent(context, raw, () => {
    const { request: reversal, account, own } = find();
    if (
      own &&
      makerCheckerRequired(
        state,
        access.organisation.id,
        'require_maker_checker_for_share_reversals',
      )
    ) {
      throw refuse(403, 'reversal_self_decision', 'The proposer may not decide it.');
    }
    const movement = state.shareMovements?.find(({ id }) => id === reversal.movementId);
    if (!movement) throw actor.unseen();
    if (sumOf(movementsOf(state, account.id)) < cents(movement.amount)) {
      throw refuse(409, 'reversal_exceeds_balance', 'The shares are no longer held.');
    }
    postReversal(state, access, account, movement, reversal.reason);
    close(reversal, access, 'APPROVED');
    return REVERSALS.wire(state, account, reversal);
  });
}

const common = <Request extends FakeRequest>(kind: Kind<Request>): Route[] => [
  route('GET', kind.path, list(kind)),
  route('GET', `${kind.path}/:request_id`, detail(kind)),
  route('POST', `${kind.path}/:request_id/reject`, closing(kind, 'reject')),
  route('POST', `${kind.path}/:request_id/withdraw`, closing(kind, 'withdraw')),
];

export const shareRequestRoutes: Route[] = [
  ...common(TRANSFERS),
  ...common(REVERSALS),
  ...common(OFFSETS),
  route('POST', TRANSFERS.path, ask),
  route('POST', `${TRANSFERS.path}/:request_id/approve`, approveTransfer),
  route('POST', `${REVERSALS.path}/:request_id/approve`, approveReversal),
];
