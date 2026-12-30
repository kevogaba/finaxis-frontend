import { randomUUID } from 'node:crypto';
import {
  branchVisibility,
  canSee,
  mutationVisibility,
  requireContext,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { objectBody, pageOf, problem, ProblemError, readBody, sendJson, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeDepositAccount, FakeDepositRequest, RunState } from '../state.mts';
import {
  BOSA,
  businessDay,
  fitting,
  productOf,
  reader,
  refuse,
  SAVINGS,
  seen,
  visibleAccount,
} from './deposit-accounts.mts';
import type { Family } from './deposit-accounts.mts';
import { endingOf, runningTerm } from './deposit-terms.mts';
import { countsForMandate, invalidParameter } from './members.mts';
import { moveSavings } from './savings-transfers.mts';
import { unseen } from './savings-withdrawals.mts';
import { makerCheckerRequired } from './settings.mts';
import { cents, wireAmount } from './share-accounts.mts';
import { casesAt } from './unclaimed-savings.mts';

/**
 * Freezing, unfreezing and holding an account, asked by one person and approved by another (platform
 * #588 and #590, `DepositAccountRequestService`), what is held, and the one list of what waits for a
 * decision in deposits (`DepositApprovalController`).
 */

const KINDS: readonly FakeDepositRequest['kind'][] = [
  ...(['FREEZE', 'UNFREEZE', 'REACTIVATE', 'PLACE_HOLD', 'RELEASE_HOLD', 'END_TERM'] as const),
];
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'];

const accountOf = (state: RunState, { accountId }: Pick<FakeDepositRequest, 'accountId'>) => {
  const account = state.depositAccounts?.find(({ id }) => id === accountId);
  if (!account) throw new Error('A request is about an account.');
  return account;
};
const holdsOf = (state: RunState, accountId: string) =>
  (state.depositHolds ?? []).filter((hold) => hold.accountId === accountId);

function wire(state: RunState, request: FakeDepositRequest) {
  const account = accountOf(state, request);
  return {
    id: request.id,
    deposit_account_id: account.id,
    account_number: account.accountNumber,
    member_id: account.memberId,
    branch_id: account.branchId,
    kind: request.kind,
    hold_amount: request.holdAmount,
    currency_code: productOf(state, account).currencyCode,
    hold_reference: request.holdReference,
    deposit_hold_id: request.holdId,
    status: request.status,
    request_reason: request.reason,
    requested_by: request.requestedBy,
    requested_at: request.requestedAt,
    decided_by: request.decidedBy,
    decided_at: request.decidedAt,
    decision_reason: request.decisionReason,
    self_approved: request.status === 'APPROVED' && request.decidedBy === request.requestedBy,
  };
}

/** The requests about the family's accounts at the branches of `visibility`. */
const requestsAt = (
  context: RouteContext,
  family: Family,
  access: AccessContext,
  visibility: BranchVisibility,
) => {
  const accounts = seen(context, family, access.organisation.id, visibility);
  return (context.state.depositRequests ?? []).filter(({ accountId }) =>
    accounts.some(({ id }) => id === accountId),
  );
};

const list =
  (family: Family) =>
  (context: RouteContext): void => {
    const { access, visibility } = reader(context, family);
    const status = context.query.get('status');
    if (status !== null && !STATUSES.includes(status)) throw invalidParameter('status');
    const rows = requestsAt(context, family, access, visibility)
      .filter((request) => status === null || request.status === status)
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
    const page = pageOf(rows, context.query);
    sendJson(context.res, 200, {
      ...page,
      items: page.items.map((request) => wire(context.state, request)),
    });
  };

const detail =
  (family: Family) =>
  (context: RouteContext): void => {
    const { access, visibility } = reader(context, family);
    const id = context.params.request_id ?? '';
    if (!UUID.test(id)) throw invalidParameter('request_id');
    const request = requestsAt(context, family, access, visibility).find((each) => each.id === id);
    if (!request) throw unseen(visibility);
    sendJson(context.res, 200, wire(context.state, request));
  };

const holds =
  (family: Family) =>
  (context: RouteContext): void => {
    const { account } = visibleAccount(context, family);
    const inForce = ({ status }: { status: string }) => (status === 'ACTIVE' ? 0 : 1);
    const rows = holdsOf(context.state, account.id).sort(
      (a, b) => inForce(a) - inForce(b) || b.createdAt.localeCompare(a.createdAt),
    );
    const page = pageOf(rows, context.query);
    sendJson(context.res, 200, {
      ...page,
      items: page.items.map((hold) => ({
        id: hold.id,
        kind: hold.kind,
        amount: hold.amount,
        currency_code: productOf(context.state, account).currencyCode,
        obligation_reference: hold.reference,
        status: hold.status,
        created_at: hold.createdAt,
        ended_at: hold.endedAt,
      })),
    });
  };

/** The case a member's return ends: one still open, or one whose money the reserve holds. */
const caseOf = (state: RunState, account: FakeDepositAccount) =>
  state.unclaimedCases?.find(
    ({ accountId, status }) =>
      accountId === account.id && ['OPEN', 'NOTIFIED', 'PENDING', 'RESERVED'].includes(status),
  );
/** The case that emptied and closed the account. */
const leftWith = (state: RunState, account: FakeDepositAccount) =>
  account.status !== 'CLOSED'
    ? undefined
    : state.unclaimedCases?.find(
        ({ accountId, amount }) => accountId === account.id && amount !== null,
      );

/** `DepositRequestActs.requirePossible`: what the account must be for the act. */
function requirePossible(
  state: RunState,
  account: FakeDepositAccount,
  { kind, holdId }: Pick<FakeDepositRequest, 'kind' | 'holdId'>,
): void {
  const { status } = account;
  const left = kind === 'REACTIVATE' ? leftWith(state, account) : undefined;
  if (left?.status === 'REMITTED' || left?.status === 'RECLAIMED') {
    throw refuse(409, 'unclaimed_at_authority', 'The authority holds the money.');
  }
  if (status === 'CLOSED' && left?.status !== 'RESERVED') {
    throw refuse(409, 'account_closed', 'The account is closed.');
  }
  if (kind === 'RELEASE_HOLD') {
    const hold = holdsOf(state, account.id).find(({ id }) => id === holdId);
    if (hold?.status !== 'ACTIVE' || hold.kind !== 'LEGAL') {
      throw refuse(409, 'hold_not_active', 'The legal hold is not in force.');
    }
  }
  const possible = {
    FREEZE: status !== 'FROZEN',
    UNFREEZE: status === 'FROZEN',
    REACTIVATE: status === 'DORMANT' || caseOf(state, account) !== undefined,
    PLACE_HOLD: true,
    RELEASE_HOLD: true,
    END_TERM: account.termRunning,
  }[kind];
  if (!possible) throw refuse(409, 'request_not_possible', 'The account does not allow it.');
  const member = state.members?.find(({ id }) => id === account.memberId);
  if (kind === 'REACTIVATE' && !countsForMandate(member)) {
    throw refuse(409, 'member_not_eligible', 'The member may take no money out.');
  }
}

function reasonOf(value: unknown): string {
  const reason = typeof value === 'string' ? value.trim() : '';
  if (reason === '') throw refuse(422, 'reason_required', 'A reason is required.');
  return reason;
}

const answer = (request: FakeDepositRequest) => ({
  id: request.id,
  deposit_account_id: request.accountId,
  kind: request.kind,
  status: request.status,
  row_version: 0,
});

function actor(context: RouteContext, code: string) {
  const access = requireContext(context);
  requireTenantContext(access);
  return { access, visibility: mutationVisibility(access, code) };
}

const ask =
  (family: Family) =>
  async (context: RouteContext): Promise<void> => {
    const { access, visibility } = actor(context, family.maintain);
    const { state } = context;
    const raw = await readBody(context.req);
    const body = objectBody(raw, ['kind', 'reason', 'legal_order', 'deposit_hold_id']);
    sendIdempotent(
      context,
      raw,
      () => {
        const kind = KINDS.find((each) => each === body.kind);
        if (!kind) throw problem(400, 'validation_failed', 'Validation failed.');
        const reason = reasonOf(body.reason);
        const order =
          kind === 'PLACE_HOLD' ? objectBody(body.legal_order, ['amount', 'reference']) : null;
        const amount = order && fitting(order.amount);
        const reference = typeof order?.reference === 'string' ? order.reference.trim() : '';
        if (amount !== null && cents(amount) === 0) {
          throw refuse(422, 'amount_invalid', 'The amount must be above zero.');
        }
        if (order && (reference === '' || reference.length > 200)) {
          throw refuse(422, 'request_details_invalid', 'The order needs its number.');
        }
        const account = seen(context, family, access.organisation.id, visibility).find(
          ({ id }) => id === context.params.account_id,
        );
        if (!account) throw unseen(visibility);
        const holdId = kind === 'RELEASE_HOLD' ? String(body.deposit_hold_id) : null;
        requirePossible(state, account, { kind, holdId });
        const requests = (state.depositRequests ??= []);
        if (requests.some((each) => each.accountId === account.id && each.status === 'PENDING')) {
          throw refuse(409, 'request_pending_exists', 'A request already awaits a decision.');
        }
        const request: FakeDepositRequest = {
          ...{ id: randomUUID(), accountId: account.id, kind, reason, status: 'PENDING', holdId },
          holdAmount: amount && wireAmount(cents(amount)),
          holdReference: order && reference,
          ...{ requestedBy: access.claims.userId, requestedAt: new Date().toISOString() },
          ...{ decidedBy: null, decidedAt: null, decisionReason: null },
        };
        requests.push(request);
        return answer(request);
      },
      201,
    );
  };

/** `TermEndings`: the member keeps the product's part of the interest, less the tax, in the account. */
function endEarly(state: RunState, access: AccessContext, account: FakeDepositAccount): void {
  const term = runningTerm(state, account.id);
  if (!term) throw refuse(409, 'request_not_possible', 'The account does not allow it.');
  const { interest, kept, tax } = endingOf(state, account, term);
  if (tax === null) throw refuse(409, 'interest_tax_not_stated', 'The pack states no tax.');
  if (kept - tax > 0) {
    moveSavings(access, account, 'INTEREST', kept - tax, term.id);
  }
  Object.assign(term, {
    ...{ status: 'ENDED_EARLY', endedOn: businessDay(state, access) },
    forfeited: wireAmount(interest - kept),
  });
  Object.assign(account, { termRunning: false, accruedInterest: '0.00' });
}

/** Does what an approved request asks. */
function perform(state: RunState, access: AccessContext, request: FakeDepositRequest): void {
  const account = accountOf(state, request);
  requirePossible(state, account, request);
  const keep = (change: number) => {
    account.heldAmount = wireAmount(cents(account.heldAmount) + change);
  };
  switch (request.kind) {
    case 'FREEZE':
      account.status = 'FROZEN';
      break;
    case 'UNFREEZE':
      account.status = 'OPEN';
      break;
    case 'REACTIVATE': {
      const one = caseOf(state, account);
      if (one?.status === 'RESERVED') {
        if (access.claims.branchId !== account.branchId) {
          throw problem(403, 'accounting.context_mismatch', 'The branch is not the active one.');
        }
        moveSavings(access, account, 'TRANSFER_IN', cents(one.amount ?? '0'), one.id);
        Object.assign(account, { closedOn: null });
      }
      if (one) one.status = one.status === 'RESERVED' ? 'RESTORED' : 'RETURNED';
      Object.assign(account, {
        ...{ status: 'OPEN', dormantSince: null },
        lastMemberActivityOn: businessDay(state, access),
      });
      break;
    }
    case 'PLACE_HOLD': {
      const amount = request.holdAmount ?? '0';
      const reference = request.holdReference ?? '';
      const same = holdsOf(state, account.id).some(
        (hold) => hold.kind === 'LEGAL' && hold.status === 'ACTIVE' && hold.reference === reference,
      );
      if (same) throw refuse(409, 'hold_reference_in_use', 'The order already holds money here.');
      request.holdId = randomUUID();
      (state.depositHolds ??= []).push({
        ...{ id: request.holdId, accountId: account.id, kind: 'LEGAL', status: 'ACTIVE' },
        ...{ amount, reference, createdAt: new Date().toISOString(), endedAt: null },
      });
      keep(cents(amount));
      break;
    }
    case 'RELEASE_HOLD': {
      const hold = holdsOf(state, account.id).find(({ id }) => id === request.holdId);
      if (hold) {
        Object.assign(hold, { status: 'RELEASED', endedAt: new Date().toISOString() });
        keep(-cents(hold.amount));
      }
      break;
    }
    case 'END_TERM':
      endEarly(state, access, account);
      break;
  }
}

const decide =
  (family: Family, verb: 'approve' | 'reject' | 'withdraw') =>
  async (context: RouteContext): Promise<void> => {
    const { access, visibility } = actor(
      context,
      verb === 'withdraw' ? family.maintain : family.approve,
    );
    const { state } = context;
    const raw = await readBody(context.req);
    sendIdempotent(context, raw ?? {}, () => {
      const reason = verb === 'reject' ? reasonOf(objectBody(raw, ['reason']).reason) : null;
      const request = requestsAt(context, family, access, visibility).find(
        ({ id }) => id === context.params.request_id,
      );
      if (!request) throw unseen(visibility);
      if (request.status !== 'PENDING') {
        throw refuse(409, 'request_not_pending', 'The request is not pending.');
      }
      const own = request.requestedBy === access.claims.userId;
      if (verb === 'withdraw' && !own) {
        throw refuse(403, 'request_not_requester', 'Only the person who asked may withdraw it.');
      }
      const about = request.kind.endsWith('_HOLD') ? 'holds' : 'accounts';
      const needsAnother =
        verb === 'reject' ||
        makerCheckerRequired(
          state,
          access.organisation.id,
          `require_maker_checker_for_deposit_${about}`,
        );
      if (verb !== 'withdraw' && own && needsAnother) {
        throw refuse(403, 'request_self_decision', 'The person who asked may not decide it.');
      }
      if (verb === 'approve') perform(state, access, request);
      Object.assign(request, {
        status: ({ approve: 'APPROVED', reject: 'REJECTED', withdraw: 'WITHDRAWN' } as const)[verb],
        ...{ decidedBy: access.claims.userId, decidedAt: new Date().toISOString() },
        decisionReason: reason,
      });
      return answer(request);
    });
  };

interface Waiting {
  id: string;
  by: string;
  at: string;
  label: string;
  parent: string;
  kind?: string;
  member?: string;
  branch?: string;
  amount?: string | null;
}
interface ApprovalKind {
  type: string;
  code: string;
  tenantWide?: true;
  waiting: (context: RouteContext, access: AccessContext) => Waiting[];
}

const requestsKind = (type: string, family: Family): ApprovalKind => ({
  type,
  code: family.approve,
  waiting: (context, access) =>
    requestsAt(context, family, access, 'all')
      .filter(({ status }) => status === 'PENDING')
      .map((request) => {
        const account = accountOf(context.state, request);
        return {
          ...{ id: request.id, by: request.requestedBy, at: request.requestedAt },
          ...{ label: account.accountNumber, parent: account.id, kind: request.kind },
          ...{ member: account.memberId, branch: account.branchId, amount: request.holdAmount },
        };
      }),
});
const termsKind = (type: string, family: Family): ApprovalKind => ({
  type,
  code: `${family.slug}_product.approve`,
  tenantWide: true,
  waiting: ({ state }, access) =>
    (state.depositProductVersions ?? []).flatMap((version) => {
      const product = state.depositProducts?.find(({ id }) => id === version.productId);
      const bosa = product?.productType === 'MEMBER_DEPOSIT';
      if (
        version.status !== 'PENDING' ||
        product?.organisationId !== access.organisation.id ||
        bosa !== (family === BOSA)
      ) {
        return [];
      }
      return {
        ...{ id: version.id, by: version.proposedBy, at: version.proposedAt },
        ...{ label: product.name, parent: product.id },
      };
    }),
});
const interestKind: ApprovalKind = {
  type: 'BOSA_INTEREST',
  code: 'bosa_interest.approve',
  tenantWide: true,
  waiting: ({ state }) =>
    (state.interestDeclarations ?? [])
      .filter(({ status }) => status === 'PENDING')
      .map((declaration) => ({
        ...{ id: declaration.id, by: declaration.declaredBy, at: declaration.declaredAt },
        ...{ label: 'Monthly deposits', parent: declaration.productId, kind: declaration.kind },
      })),
};
const unclaimedKind: ApprovalKind = {
  type: 'UNCLAIMED_SAVINGS',
  code: 'unclaimed_asset.approve',
  waiting: (context, access) =>
    casesAt(context, access, 'all')
      .filter(({ status }) => status === 'PENDING')
      .map((one) => {
        const account = accountOf(context.state, one);
        return {
          ...{ id: one.id, by: one.proposedBy ?? '', at: one.proposedAt ?? '' },
          ...{ label: account.accountNumber, parent: account.id },
          ...{ member: account.memberId, branch: account.branchId },
        };
      }),
};
const APPROVAL_KINDS: readonly ApprovalKind[] = [
  requestsKind('BOSA_ACCOUNT_REQUEST', BOSA),
  requestsKind('SAVINGS_ACCOUNT_REQUEST', SAVINGS),
  termsKind('BOSA_PRODUCT_TERMS', BOSA),
  termsKind('SAVINGS_PRODUCT_TERMS', SAVINGS),
  interestKind,
  unclaimedKind,
];

/** Where the caller may decide it, or null when nowhere. */
function decides(access: AccessContext, { code, tenantWide }: ApprovalKind) {
  // A code held nowhere is no error here: the kind is only absent.
  const held = branchVisibility(access, code);
  if (held !== 'all' && held.size === 0) return null;
  try {
    const visibility = mutationVisibility(access, code);
    return visibility === 'all' || (!tenantWide && visibility.size > 0) ? visibility : null;
  } catch (error) {
    if (error instanceof ProblemError) return null;
    throw error;
  }
}

/** What waits for the caller, by kind; their own requests only when they ask for those. */
function waitingFor(context: RouteContext) {
  const access = requireContext(context);
  requireTenantContext(access);
  const own = context.query.get('own') ?? 'false';
  if (own !== 'true' && own !== 'false') throw invalidParameter('own');
  const held = APPROVAL_KINDS.flatMap((kind) => {
    const visibility = decides(access, kind);
    if (visibility === null) return [];
    const rows = kind
      .waiting(context, access)
      .filter(({ by }) => (by === access.claims.userId) === (own === 'true'))
      .filter(({ branch }) => branch === undefined || canSee(visibility, branch))
      .map((row) => ({ type: kind.type, ...row }));
    return [{ kind, rows }];
  });
  if (held.length === 0) throw missing(BOSA.approve);
  return held;
}
const missing = (code: string) => problem(403, 'forbidden', `Missing permission: ${code}.`);

function approvals(context: RouteContext): void {
  const { query, res } = context;
  const held = waitingFor(context);
  const type = query.get('type');
  const branchId = query.get('branch_id');
  const asked = APPROVAL_KINDS.find((kind) => kind.type === type);
  if (type !== null && !asked) throw invalidParameter('type');
  if (branchId !== null && !UUID.test(branchId)) throw invalidParameter('branch_id');
  if (asked && !held.some(({ kind }) => kind === asked)) throw missing(asked.code);
  const rows = held
    .flatMap((each) => each.rows)
    .filter((row) => type === null || row.type === type)
    .filter(({ branch }) => branchId === null || branch === branchId)
    .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  const wireRow = (row: (typeof rows)[number]) => ({
    ...{ type: row.type, record_id: row.id, parent_record_id: row.parent, label: row.label },
    ...{ kind: row.kind ?? null, member_id: row.member ?? null, branch_id: row.branch ?? null },
    ...{ amount: row.amount ?? null, currency_code: 'KES' },
    ...{ requested_by: row.by, requested_at: row.at },
  });
  sendJson(res, 200, pageOf(rows.map(wireRow), query));
}

function counts(context: RouteContext): void {
  const held = waitingFor(context);
  sendJson(context.res, 200, {
    total: held.reduce((sum, { rows }) => sum + rows.length, 0),
    by_type: Object.fromEntries(held.map(({ kind, rows }) => [kind.type, rows.length])),
  });
}

const routesOf = (family: Family): Route[] => {
  const account = `/api/v1/deposits/${family.slug}-accounts/:account_id`;
  const requests = `/api/v1/deposits/${family.slug}-account-requests`;
  const one = `${requests}/:request_id`;
  return [
    route('POST', `${account}/requests`, ask(family)),
    route('GET', `${account}/holds`, holds(family)),
    route('GET', requests, list(family)),
    route('GET', one, detail(family)),
    route('POST', `${one}/approve`, decide(family, 'approve')),
    route('POST', `${one}/reject`, decide(family, 'reject')),
    route('POST', `${one}/withdraw`, decide(family, 'withdraw')),
  ];
};

export const depositRequestRoutes: readonly Route[] = [
  ...routesOf(BOSA),
  ...routesOf(SAVINGS),
  route('GET', '/api/v1/deposits/approvals', approvals),
  route('GET', '/api/v1/deposits/approvals/pending-count', counts),
];
