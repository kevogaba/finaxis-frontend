import { randomUUID } from 'node:crypto';
import { branchVisibility, canSee, requireBranchPermission, requireContext } from '../access.mts';
import { requireAuthority, requireTenantContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField, UUID } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeLoan, FakeLoanWaiver } from '../state.mts';
import { approvalRoutes } from './approval-list.mts';
import type { ApprovalKind } from './approval-list.mts';
import { limitFor } from './authority-limits.mts';
import { book } from './loan-payouts.mts';
import {
  decideLending,
  decisionWire,
  notFound,
  proposedBy,
  refuse,
  statedReason,
  today,
} from './loan-products.mts';
import type { LendingVerb } from './loan-products.mts';
import { positionOf, visibleLoan } from './loans.mts';
import { invalidParameter } from './members.mts';

/**
 * Parts of a loan that somebody asks not to collect (platform #614, `LoanWaiverController`), and the
 * one list of what waits for a decision in lending (`LoanApprovalController`). No seeded product has
 * insurance, so all of a loan's fees can be waived here.
 */

const WAIVERS = '/api/v1/loan-waivers';
const WAIVER = `${WAIVERS}/:waiver_id`;
const REQUEST = 'loan_waiver.request';
const APPROVE = 'loan_waiver.approve';
const SWITCH = 'require_maker_checker_for_loan_waivers' as const;
const PARTS = {
  PENALTY_WAIVER: 'penalty',
  INTEREST_WAIVER: 'interest',
  FEE_WAIVER: 'fees',
} as const;
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED'];

const forbidden = () => problem(403, 'forbidden', 'Access denied.');
const malformed = () => problem(400, 'malformed_request', 'The request body is malformed.');
const tooMuch = () => refuse('waiver_exceeds_waivable', 'It is more than can be waived.', 409);

const loanOf = ({ state }: AccessContext, { loanId }: FakeLoanWaiver): FakeLoan => {
  const loan = state.loans?.find(({ id }) => id === loanId);
  if (!loan) throw new Error('A waiver is about a loan.');
  return loan;
};

const waiverWire = (access: AccessContext, waiver: FakeLoanWaiver) => {
  const loan = loanOf(access, waiver);
  return {
    ...{ id: waiver.id, loan_id: loan.id, loan_number: loan.loanNumber },
    ...{ member_id: loan.memberId, branch_id: loan.branchId, kind: waiver.kind },
    ...{ amount: waiver.amount, currency_code: 'KES', reason: waiver.reason },
    decision: decisionWire(waiver.decision),
    ...{ movement_id: waiver.movementId, row_version: waiver.rowVersion },
  };
};
const changeWire = ({ id, decision, rowVersion }: FakeLoanWaiver) => ({
  ...{ id, status: decision.status, row_version: rowVersion },
});

/** The waivers of the loans the caller may view. */
function readable(context: RouteContext) {
  const access = requireContext(context);
  requireTenantContext(access);
  const visibility = branchVisibility(access, 'loan.view');
  if (visibility !== 'all' && visibility.size === 0) {
    throw problem(403, 'forbidden', 'Missing permission: loan.view.');
  }
  const waivers = (access.state.loanWaivers ?? []).filter((waiver) => {
    const loan = loanOf(access, waiver);
    return loan.organisationId === access.organisation.id && canSee(visibility, loan.branchId);
  });
  return { access, visibility, waivers };
}

function findWaiver(context: RouteContext): { access: AccessContext; waiver: FakeLoanWaiver } {
  const id = context.params.waiver_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('loan_waiver_id');
  const { access, visibility, waivers } = readable(context);
  const waiver = waivers.find((candidate) => candidate.id === id);
  if (!waiver) throw visibility === 'all' ? notFound() : forbidden();
  return { access, waiver };
}

function list(context: RouteContext): void {
  const { access, waivers } = readable(context);
  const status = context.query.get('status');
  const loanId = context.query.get('loan_id');
  if (status !== null && !STATUSES.includes(status)) throw invalidParameter('status');
  if (loanId !== null && !UUID.test(loanId)) throw invalidParameter('loan_id');
  const rows = waivers
    .filter((waiver) => status === null || waiver.decision.status === status)
    .filter((waiver) => loanId === null || waiver.loanId === loanId)
    .sort((a, b) => b.decision.proposedAt.localeCompare(a.decision.proposedAt))
    .map((waiver) => waiverWire(access, waiver));
  sendJson(context.res, 200, pageOf(rows, context.query));
}

/** At most what is owed of the part, in whole cents. */
function requireWaivable(
  access: AccessContext,
  loan: FakeLoan,
  { kind, amount }: Pick<FakeLoanWaiver, 'kind' | 'amount'>,
): void {
  if (loan.status !== 'ACTIVE') throw refuse('loan_not_active', 'The loan is not running.', 409);
  const owed = positionOf(access.state, loan, today(access)).owed[PARTS[kind]];
  if (Math.round(Number(amount) * 100) > Math.floor(owed * 100 + 1e-6)) throw tooMuch();
}

const isKind = (kind: string): kind is FakeLoanWaiver['kind'] => Object.hasOwn(PARTS, kind);

const ask = async (context: RouteContext): Promise<void> => {
  const access = requireContext(context);
  requireAuthority(access, [REQUEST]);
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['kind', 'amount', 'reason']);
  const kind = stringField(body, 'kind', { required: true }) ?? '';
  const amount = stringField(body, 'amount', { required: true }) ?? '';
  const reason = (stringField(body, 'reason', { required: false }) ?? '').trim();
  if (!isKind(kind) || !/^\d{1,17}(\.\d{1,6})?$/.test(amount)) throw malformed();
  requireTenantContext(access);
  sendIdempotentWith(context, raw, () => {
    const { loan } = visibleLoan(context);
    requireBranchPermission(access, REQUEST, loan.branchId);
    if (reason === '') throw refuse('reason_required', 'A reason is required.');
    if (Number(amount) === 0 || /\.\d{2}\d*[1-9]/.test(amount)) {
      throw refuse('field_invalid', 'The amount is not valid.', 422, 'amount');
    }
    requireWaivable(access, loan, { kind, amount });
    const waivers = (access.state.loanWaivers ??= []);
    const waits = waivers.some(
      (other) =>
        other.loanId === loan.id && other.kind === kind && other.decision.status === 'PENDING',
    );
    if (waits) throw refuse('pending_exists', 'One of this kind waits already.', 409);
    const waiver: FakeLoanWaiver = {
      ...{ id: randomUUID(), loanId: loan.id, kind, amount: Number(amount).toFixed(2), reason },
      ...{ decision: proposedBy(access.claims.userId), movementId: null, rowVersion: 0 },
    };
    waivers.push(waiver);
    return { status: 201, body: changeWire(waiver) };
  });
};

/** `LoanWaiverAuthority`: no interest in the loan, and within the person's own limit. */
function requireMayApprove(access: AccessContext, waiver: FakeLoanWaiver, loan: FakeLoan): void {
  const related = (access.state.loanInsiders ?? []).some(
    ({ userId, memberId, relatedToMemberId, decision }) =>
      userId === access.claims.userId &&
      decision.status === 'APPROVED' &&
      (memberId === loan.memberId || relatedToMemberId === loan.memberId),
  );
  if (related) throw refuse('waiver_decider_is_interested', 'You are related to them.', 403);
  const limit = limitFor(access, 'LOAN_WAIVE', 'KES', today(access));
  if (!limit || Number(limit.maxAmount) < Number(waiver.amount)) {
    throw refuse('waiver_authority_limit', 'It is above your limit, or you have none.', 403);
  }
}

const decision = (verb: LendingVerb) => async (context: RouteContext) => {
  const permission = verb === 'withdraw' ? REQUEST : APPROVE;
  requireAuthority(requireContext(context), [permission]);
  const raw = await readBody(context.req);
  const reason = statedReason(raw, verb);
  sendIdempotentWith(context, raw ?? {}, () => {
    const { access, waiver } = findWaiver(context);
    const loan = loanOf(access, waiver);
    requireBranchPermission(access, permission, loan.branchId);
    const on = today(access);
    decideLending(access, waiver.decision, verb, {
      reason,
      switchKey: SWITCH,
      before: () => {
        requireMayApprove(access, waiver, loan);
        requireWaivable(access, loan, waiver);
        if (access.claims.branchId !== loan.branchId) {
          throw problem(403, 'accounting.context_mismatch', 'The branch is not the active one.');
        }
        waiver.movementId = book(access.state, loan, 'WAIVER', on, {
          ...{ principal: 0, interest: 0, fees: 0, penalty: 0 },
          [PARTS[waiver.kind]]: -Number(waiver.amount),
        });
        // Interest is worked out from the plan, so what is waived of it is kept beside the plan.
        if (waiver.kind === 'INTEREST_WAIVER') {
          loan.interestWaived = (loan.interestWaived ?? 0) + Number(waiver.amount);
        }
      },
    });
    waiver.rowVersion += 1;
    return { status: 200, body: changeWire(waiver) };
  });
};

const waiverKind: ApprovalKind = {
  type: 'WAIVER',
  code: APPROVE,
  waiting: (_context, access) =>
    (access.state.loanWaivers ?? [])
      .filter((waiver) => waiver.decision.status === 'PENDING')
      .map((waiver) => {
        const loan = loanOf(access, waiver);
        return {
          ...{ id: waiver.id, by: waiver.decision.proposedBy, at: waiver.decision.proposedAt },
          ...{ label: loan.loanNumber, parent: loan.id, kind: waiver.kind, amount: waiver.amount },
          ...{ member: loan.memberId, branch: loan.branchId },
        };
      }),
};
const setUpKinds: readonly ApprovalKind[] = [
  {
    ...{ type: 'PRODUCT_TERMS', code: 'loan_product.approve', tenantWide: true as const },
    waiting: ({ state }, { organisation }) =>
      (state.loanProductVersions ?? []).flatMap(({ id, productId, decision: made }) => {
        const product = state.loanProducts?.find((candidate) => candidate.id === productId);
        return made.status === 'PENDING' && product?.organisationId === organisation.id
          ? [
              {
                id,
                by: made.proposedBy,
                at: made.proposedAt,
                label: product.name,
                parent: productId,
              },
            ]
          : [];
      }),
  },
  {
    ...{ type: 'APPROVAL_POLICY', code: 'loan_policy.approve', tenantWide: true as const },
    waiting: ({ state }, { organisation }) =>
      (state.loanPolicies ?? [])
        .filter((policy) => policy.decision.status === 'PENDING')
        .filter(({ organisationId }) => organisationId === organisation.id)
        .map(({ id, name, decision: made }) => ({
          ...{ id, by: made.proposedBy, at: made.proposedAt, label: name, parent: id },
        })),
  },
  {
    ...{ type: 'INSIDER', code: 'loan_insider.approve', tenantWide: true as const },
    waiting: ({ state }, { organisation }) =>
      (state.loanInsiders ?? [])
        .filter((insider) => insider.decision.status === 'PENDING')
        .filter(({ organisationId }) => organisationId === organisation.id)
        .map(({ id, memberId, capacity, decision: made }) => ({
          ...{ id, by: made.proposedBy, at: made.proposedAt, label: null, parent: id },
          ...{ member: memberId, kind: capacity },
        })),
  },
  {
    ...{ type: 'INSIDER_END', code: 'loan_insider.approve', tenantWide: true as const },
    waiting: ({ state }, { organisation }) =>
      (state.loanInsiders ?? []).flatMap(({ id, organisationId, memberId, capacity, end }) =>
        end?.agreedBy === null && organisationId === organisation.id
          ? [
              {
                ...{ id, by: end.proposedBy, at: end.proposedAt, label: null, parent: id },
                ...{ member: memberId, kind: capacity },
              },
            ]
          : [],
      ),
  },
  {
    ...{ type: 'CORE_CAPITAL', code: 'core_capital.approve', tenantWide: true as const },
    waiting: ({ state }, { organisation }) =>
      (state.coreCapital ?? [])
        .filter((figure) => figure.decision.status === 'PENDING')
        .filter(({ organisationId }) => organisationId === organisation.id)
        .map(({ id, amount, decision: made }) => ({
          ...{ id, by: made.proposedBy, at: made.proposedAt, label: null, parent: id, amount },
        })),
  },
];

export const loanWaiverRoutes: Route[] = [
  route('POST', '/api/v1/loans/:loan_id/waivers', ask),
  route('GET', WAIVERS, list),
  route('GET', WAIVER, (context) => {
    const { access, waiver } = findWaiver(context);
    sendJson(context.res, 200, waiverWire(access, waiver));
  }),
  route('POST', `${WAIVER}/approve`, decision('approve')),
  route('POST', `${WAIVER}/reject`, decision('reject')),
  route('POST', `${WAIVER}/withdraw`, decision('withdraw')),
  ...approvalRoutes('/api/v1/loan-approvals', [waiverKind, ...setUpKinds]),
];
