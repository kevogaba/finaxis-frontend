import { randomUUID } from 'node:crypto';
import {
  canSee,
  mutationVisibility,
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { atCents } from '../share-openings.mts';
import { objectBody, problem, readBody, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type {
  FakeShareAccount,
  FakeShareMovement,
  FakeShareReversal,
  RunState,
} from '../state.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import { invalidParameter } from './members.mts';
import { makerCheckerRequired, receiptsOnly } from './settings.mts';
import {
  cents,
  forbidden,
  movementsOf,
  reversalOf,
  sumOf,
  wireAccount,
  wireAmount,
  wireMovement,
} from './share-accounts.mts';

/**
 * Payments for shares, their reversal and where an account's dividends go (platform #554, #555 and
 * #564: `ShareContributionController`, `ShareMovementController` and `ShareAccountController`). The
 * ledger posts only into the branch the session has selected.
 */

const POST = 'share_movement.post';
const REVERSE = 'share_movement.reverse';
const OFFICER = 'officer:';
const ROUTES = ['SAVINGS', 'CASH', 'REINVEST', 'PAYABLE'] as const;
/** `ShareMemberLocks.mayHoldMore`. */
const PAYERS = ['ACTIVE', 'DORMANT', 'SUSPENDED'];

export const refuse = (status: number, code: string, detail: string) =>
  problem(status, `shares.${code}`, detail);
const notFound = () => problem(404, 'resource_not_found', 'The requested resource was not found.');
const invalidBody = () => problem(400, 'validation_failed', 'Validation failed.');

export function act(context: RouteContext, code: string) {
  const access = requireContext(context);
  requireAuthority(access, [code]);
  requireTenantContext(access);
  const visibility = mutationVisibility(access, code);
  return { access, visibility, unseen: () => (visibility === 'all' ? notFound() : forbidden()) };
}

export function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.trim() === '' || value.length > max) throw invalidBody();
  return value.trim();
}

export function today(state: RunState, access: AccessContext): string {
  const date = businessDateOf(state, access.organisation.id);
  if (date === null) throw problem(409, 'accounting.business_date_unavailable', 'No date.');
  return date;
}

/** After every seeded movement, and in the order they are posted. */
export function post(
  state: RunState,
  access: AccessContext,
  movement: Pick<FakeShareMovement, 'accountId' | 'type' | 'amount' | 'sourceReference'> &
    Partial<FakeShareMovement>,
): FakeShareMovement {
  const movements = (state.shareMovements ??= []);
  const serial = String(movements.length).padStart(12, '0');
  const posted: FakeShareMovement = {
    id: `5b1f0000-0000-4000-8000-${serial}`,
    valueDate: today(state, access),
    journalEntryId: `5b2f0000-0000-4000-8000-${serial}`,
    reversesMovementId: null,
    reason: null,
    createdBy: access.claims.userId,
    ...movement,
  };
  movements.push(posted);
  return posted;
}

/** An amount above zero, as the platform reads it: a decimal string, never a float. */
const isAmount = (value: unknown): value is string =>
  typeof value === 'string' && /^\d+(\.\d+)?$/.test(value) && /[1-9]/.test(value);

async function contribute(context: RouteContext): Promise<void> {
  const { access, visibility, unseen } = act(context, POST);
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['member_id', 'share_product_id', 'amount', 'receipt_number']);
  const receipt = text(body.receipt_number, 60);
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(receipt) || !isAmount(body.amount)) {
    throw invalidBody();
  }
  const { amount } = body;
  const { state } = context;
  if (receiptsOnly(state, access.organisation.id)) {
    throw refuse(409, 'pay_through_receipt', 'The society takes money through receipts only.');
  }
  sendIdempotent(
    context,
    raw,
    () => {
      const member = state.members?.find(
        ({ id, organisationId }) =>
          id === body.member_id && organisationId === access.organisation.id,
      );
      const product = state.shareProducts?.find(({ id }) => id === body.share_product_id);
      if (!member || !product) throw unseen();
      if (/\.\d\d\d*[1-9]/.test(amount)) {
        throw refuse(422, 'amount_invalid', 'The amount has too many decimals.');
      }
      const held = state.shareAccounts?.find(
        ({ memberId, productId }) => memberId === member.id && productId === product.id,
      );
      const branchId = held?.branchId ?? member.homeBranchId;
      if (!canSee(visibility, branchId)) throw unseen();
      const sourceReference = `${OFFICER}${receipt}`;
      const earlier = held
        ? movementsOf(state, held.id).find(
            (movement) => movement.sourceReference === sourceReference,
          )
        : undefined;
      if (earlier && reversalOf(state, earlier)) {
        throw refuse(409, 'contribution_reversed', 'The payment was reversed.');
      }
      const inForce = state.shareProductVersions?.some(
        ({ productId, status }) => productId === product.id && status === 'APPROVED',
      );
      if (!inForce) throw refuse(409, 'product_not_in_force', 'The product has no terms.');
      if (!earlier && !PAYERS.includes(member.status)) {
        throw refuse(409, 'member_not_eligible', 'The member may not add shares.');
      }
      if (!earlier && held && held.closedOn !== null) {
        throw refuse(409, 'account_closed', 'The share account is closed.');
      }
      if (branchId !== access.claims.branchId) {
        throw problem(403, 'accounting.context_mismatch', 'The branch is not the active one.');
      }
      // The ledger knows a reference for the whole institution, whoever it was for.
      const posted = (state.shareMovements ?? []).find(
        (movement) => movement.sourceReference === sourceReference,
      );
      if (posted && (posted !== earlier || cents(posted.amount) !== cents(amount))) {
        throw problem(409, 'accounting.posting_request_conflict', 'The reference was used before.');
      }
      if (held && earlier) return wireMovement(state, held, earlier);
      const account: FakeShareAccount = held ?? {
        id: randomUUID(),
        organisationId: access.organisation.id,
        accountNumber: `${member.memberNumber ?? ''}-${product.code}`,
        memberId: member.id,
        productId: product.id,
        branchId,
        openedOn: today(state, access),
        closedOn: null,
        payoutRoute: null,
      };
      if (!held) (state.shareAccounts ??= []).push(account);
      const movement = post(state, access, {
        accountId: account.id,
        type: 'CONTRIBUTION',
        amount: atCents(amount),
        sourceReference,
      });
      return wireMovement(state, account, movement);
    },
    201,
  );
}

export const wireReversal = (account: FakeShareAccount, reversal: FakeShareReversal) => ({
  id: reversal.id,
  share_movement_id: reversal.movementId,
  share_account_id: account.id,
  account_number: account.accountNumber,
  member_id: account.memberId,
  branch_id: account.branchId,
  status: reversal.status,
  request_reason: reversal.reason,
  proposed_by: reversal.proposedBy,
  proposed_at: reversal.proposedAt,
  decided_by: reversal.decidedBy,
  decided_at: reversal.decidedAt,
  decision_reason: reversal.decisionReason,
  self_approved: reversal.status === 'APPROVED' && reversal.decidedBy === reversal.proposedBy,
  row_version: 0,
});

/** The ledger's own checks on a reversal, then the movement that undoes the payment. */
export function postReversal(
  state: RunState,
  access: AccessContext,
  account: FakeShareAccount,
  movement: FakeShareMovement,
  reason: string,
): void {
  requirePermission(access, 'journal.reverse');
  if (movement.createdBy === access.claims.userId) {
    throw problem(403, 'accounting.journal_self_reversal', 'You posted this journal.');
  }
  if (account.branchId !== access.claims.branchId) {
    throw problem(403, 'accounting.reversal_branch_mismatch', 'Select its branch.');
  }
  post(state, access, {
    accountId: account.id,
    type: 'REVERSAL',
    amount: wireAmount(-cents(movement.amount)),
    sourceReference: `reversal:${movement.id}`,
    reversesMovementId: movement.id,
    reason,
  });
}

async function askReversal(context: RouteContext): Promise<void> {
  const { access, visibility, unseen } = act(context, REVERSE);
  const id = context.params.movement_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('share_movement_id');
  const raw = await readBody(context.req);
  const reason = text(objectBody(raw, ['reason']).reason, 500);
  const { state } = context;
  sendIdempotent(
    context,
    raw,
    () => {
      const movement = state.shareMovements?.find((candidate) => candidate.id === id);
      const account = state.shareAccounts?.find(
        (candidate) =>
          candidate.id === movement?.accountId &&
          candidate.organisationId === access.organisation.id &&
          canSee(visibility, candidate.branchId),
      );
      if (!movement || !account) throw unseen();
      if (movement.type !== 'CONTRIBUTION') {
        throw refuse(422, 'movement_not_reversible', 'Only a contribution can be reversed.');
      }
      if (account.closedOn !== null) {
        throw refuse(409, 'account_closed', 'The share account is closed.');
      }
      if (reversalOf(state, movement)) {
        throw refuse(409, 'movement_already_reversed', 'The movement is already reversed.');
      }
      if (sumOf(movementsOf(state, account.id)) < cents(movement.amount)) {
        throw refuse(409, 'reversal_exceeds_balance', 'The shares are no longer held.');
      }
      const reversals = (state.shareReversals ??= []);
      if (reversals.some(({ movementId, status }) => movementId === id && status === 'PENDING')) {
        throw refuse(409, 'reversal_pending_exists', 'A reversal already awaits a decision.');
      }
      const waits = makerCheckerRequired(
        state,
        access.organisation.id,
        'require_maker_checker_for_share_reversals',
      );
      const now = new Date().toISOString();
      if (!waits) postReversal(state, access, account, movement, reason);
      const reversal = {
        id: randomUUID(),
        movementId: id,
        accountId: account.id,
        status: waits ? ('PENDING' as const) : ('APPROVED' as const),
        reason,
        proposedBy: access.claims.userId,
        proposedAt: now,
        decidedBy: waits ? null : access.claims.userId,
        decidedAt: waits ? null : now,
        decisionReason: null,
      };
      reversals.push(reversal);
      return wireReversal(account, reversal);
    },
    201,
  );
}

async function choosePayoutRoute(context: RouteContext): Promise<void> {
  const { access, visibility, unseen } = act(context, POST);
  const id = context.params.account_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('share_account_id');
  const raw = await readBody(context.req);
  const { route: given } = objectBody(raw, ['route']);
  const chosen = ROUTES.find((known) => known === given) ?? null;
  if (chosen === null && given !== null && given !== undefined) throw invalidBody();
  sendIdempotent(context, raw, () => {
    const account = context.state.shareAccounts?.find(
      (candidate) =>
        candidate.id === id &&
        candidate.organisationId === access.organisation.id &&
        canSee(visibility, candidate.branchId),
    );
    if (!account) throw unseen();
    if (account.closedOn !== null) {
      throw refuse(409, 'account_closed', 'The share account is closed.');
    }
    account.payoutRoute = chosen;
    return wireAccount(context.state, account);
  });
}

export const sharePaymentRoutes: Route[] = [
  route('POST', '/api/v1/share-contributions', contribute),
  route('POST', '/api/v1/share-movements/:movement_id/reversals', askReversal),
  route('PUT', '/api/v1/share-accounts/:account_id/dividend-payout-route', choosePayoutRoute),
];
