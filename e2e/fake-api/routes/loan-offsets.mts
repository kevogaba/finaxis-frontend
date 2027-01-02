import { randomUUID } from 'node:crypto';
import { requireAuthority, requireBranchPermission, requireContext } from '../access.mts';
import { requireTenantContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, problem, readBody, stringField, UUID } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { isoOfWire } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type {
  FakeDepositOffset,
  FakeLoan,
  FakeLoanMovement,
  FakeRepayment,
  FakeShareOffset,
  RunState,
} from '../state.mts';
import { movementsOf as depositMovementsOf, productOf, refuse } from './deposit-accounts.mts';
import { book } from './loan-payouts.mts';
import { refuse as refuseLoan, today } from './loan-products.mts';
import { clearanceOf, divideRepayment, positionOf, visibleLoan } from './loans.mts';
import { makerCheckerRequired } from './settings.mts';
import { cents, movementsOf as shareMovementsOf, sumOf, wireAmount } from './share-accounts.mts';

/**
 * A loan paid from the borrower's own deposits, savings or shares (platform #611,
 * `LoanOffsetController`): asked and approved on the loan. The requests themselves are read, rejected
 * and taken back in deposit-leaving.mts and share-requests.mts. Every pack asks for 14 days' notice here.
 */

const CODE = 'loan.offset';
const NOTICE_DAYS = 14;

const shares = (code: string, detail: string, status = 409) =>
  problem(status, `shares.${code}`, detail);

/** An account that pays, whatever its kind. */
interface Payer {
  id: string;
  branchId: string;
  /** What approving takes at the account's branch; asking takes `asks`. */
  asks: string;
  approves: string;
  /** In cents, what it can give for this loan. */
  usable: number;
}

/** What is kept for this very loan can be used for it. */
function depositPayer(state: RunState, loan: FakeLoan, id: string): Payer | null {
  const account = state.depositAccounts?.find((one) => one.id === id);
  if (account?.memberId !== loan.memberId) return null;
  if (account.status === 'FROZEN' || account.status === 'CLOSED') {
    throw refuse(409, 'offset_account_not_ready', 'The account is frozen or closed.');
  }
  if (account.termRunning) throw refuse(409, 'term_running', 'A term runs on the account.');
  const pledged = (state.depositHolds ?? [])
    .filter(({ accountId, status }) => accountId === id && status === 'ACTIVE')
    .filter(({ reference }) => reference === `${loan.applicationId ?? loan.id}:${id}`);
  const bosa = productOf(state, account).productType === 'MEMBER_DEPOSIT';
  const code = bosa ? 'bosa_deposit.offset' : 'savings.offset';
  const free = sumOf(depositMovementsOf(state, id)) - cents(account.heldAmount);
  return {
    ...{ id, branchId: account.branchId, asks: code, approves: code },
    usable: free + sumOf(pledged),
  };
}

function sharePayer(state: RunState, loan: FakeLoan, id: string): Payer | null {
  const account = state.shareAccounts?.find((one) => one.id === id);
  if (account?.memberId !== loan.memberId) return null;
  return {
    ...{ id, branchId: account.branchId },
    ...{ asks: 'share_offset.request', approves: 'share_offset.approve' },
    usable: sumOf(shareMovementsOf(state, id)),
  };
}

/** What the loan takes and the account gives, both checked at each step. */
function requireRoom(access: AccessContext, loan: FakeLoan, from: Payer, amount: string): void {
  if (loan.status !== 'ACTIVE') throw refuseLoan('loan_not_active', 'It is not running.', 409);
  const { owed } = positionOf(access.state, loan, today(access));
  const clears = owed.principal + owed.interest + owed.fees + owed.penalty;
  if (cents(amount) > Math.round(clears * 100)) {
    throw refuseLoan('loan_movement_exceeds_balance', 'It is more than is owed.', 409);
  }
  if (cents(amount) > from.usable) {
    throw from.approves === 'share_offset.approve'
      ? shares('offset_exceeds_balance', 'The shares are worth less.')
      : refuse(409, 'balance_insufficient', 'The account holds less than that.');
  }
}

const requestedWire = (loan: FakeLoan, offsetId: string) => ({
  ...{ offset_id: offsetId, loan_id: loan.id, loan_status: loan.status, loan_row_version: 1 },
});
const invalid = (detail: string) => refuseLoan('offset_invalid', detail);

const ask = async (context: RouteContext): Promise<void> => {
  const access = requireContext(context);
  requireAuthority(access, [CODE]);
  const raw = await readBody(context.req);
  const body = objectBody(raw, [
    ...['payer', 'account_id', 'amount', 'notice_given_on', 'reason'],
    ...['share_offset_kind', 'approving_officers'],
  ]);
  const text = (name: string) => stringField(body, name, { required: true }) ?? '';
  const [payer, accountId, amount] = [text('payer'), text('account_id'), text('amount')];
  const [reason, given] = [text('reason').trim(), isoOfWire(text('notice_given_on'))];
  const kind = stringField(body, 'share_offset_kind', { required: false });
  const officers: unknown = body.approving_officers ?? [];
  if (
    !['DEPOSITS', 'SHARES'].includes(payer) ||
    !UUID.test(accountId) ||
    !/^\d{1,17}(\.\d{1,2})?$/.test(amount) ||
    given === null ||
    !Array.isArray(officers) ||
    !officers.every((one): one is string => typeof one === 'string' && UUID.test(one))
  ) {
    throw problem(400, 'malformed_request', 'The request body is malformed.');
  }
  requireTenantContext(access);
  sendIdempotentWith(context, raw, () => {
    const { loan } = visibleLoan(context);
    requireBranchPermission(access, CODE, loan.branchId);
    const { state } = access;
    const from = (payer === 'SHARES' ? sharePayer : depositPayer)(state, loan, accountId);
    if (from === null) throw invalid('It is not an account of the borrower.');
    requireBranchPermission(access, from.asks, from.branchId);
    if (Number(amount) === 0 || reason === '') throw invalid('An amount and a reason.');
    if (given > today(access)) throw invalid('The notice is in the future.');
    requireRoom(access, loan, from, amount);
    const asked = {
      ...{ id: randomUUID(), accountId, amount: Number(amount).toFixed(2), reason },
      ...{ noticeGivenOn: given, status: 'PENDING' as const },
      ...{ decidedBy: null, decidedAt: null, decisionReason: null },
    };
    const [by, at] = [access.claims.userId, new Date().toISOString()];
    if (payer === 'SHARES') {
      if ((kind !== 'DEFAULT_SEIZURE' && kind !== 'EXIT_NETTING') || officers.length === 0) {
        throw invalid('Shares need a kind and the officers who decided.');
      }
      const member = state.members?.find(({ id }) => id === loan.memberId);
      if (kind === 'EXIT_NETTING' && member?.status !== 'EXITING') {
        throw shares('offset_member_not_leaving', 'The member is not leaving.');
      }
      (state.shareOffsets ??= []).push({
        ...{ ...asked, kind, loanReference: loan.id, approvingOfficers: officers },
        ...{ proposedBy: by, proposedAt: at },
      });
    } else {
      const offsets = (state.depositOffsets ??= []);
      const waits = offsets.some(
        (one) => one.accountId === accountId && one.loan === loan.id && one.status === 'PENDING',
      );
      if (waits) throw refuse(409, 'offset_already_requested', 'One waits already.');
      offsets.push({ ...asked, loan: loan.id, parts: null, askedBy: by, askedAt: at });
    }
    return { status: 201, body: requestedWire(loan, asked.id) };
  });
};

/**
 * A payment of a member settles their loan (`LoanRepaymentRules`): what is due first, then principal.
 * One for all that is owed also brings the charges for clearing early. Not modelled: an instalment
 * paid in part, and the new plan that an early repayment makes.
 */
export function repay(
  state: RunState,
  loan: FakeLoan,
  on: string,
  amount: number,
  paidFrom: FakeLoanMovement['paidFrom'],
): { done: FakeRepayment; parts: ReturnType<typeof divideRepayment> } {
  const position = positionOf(state, loan, on);
  const clearance = clearanceOf(state, loan, on);
  const clears = amount >= Number(clearance.total);
  const charged = clearance.charges.reduce((sum, charge) => sum + Number(charge.amount), 0);
  const none = { principal: 0, interest: 0, fees: 0, penalty: 0 };
  const movementIds: string[] = [];
  if (charged > 0 && amount >= Number(clearance.total) - charged) {
    movementIds.push(book(state, loan, 'FEE', on, { ...none, fees: charged }));
  }
  const parts = clears
    ? { ...position.owed, fees: position.owed.fees + charged }
    : divideRepayment(amount, position);
  const booked = book(state, loan, 'REPAYMENT', on, {
    ...{ principal: -parts.principal, interest: -parts.interest },
    ...{ fees: -parts.fees, penalty: -parts.penalty },
  });
  movementIds.push(booked);
  const movement = state.loanMovements?.find(({ id }) => id === booked);
  if (movement) movement.paidFrom = paidFrom;
  const done: FakeRepayment = { movementIds, instalments: 0, interestWaived: 0 };
  if (clears) {
    Object.assign(loan, { status: 'CLOSED', closedOn: on });
    return { done, parts };
  }
  let left = cents(String(parts.interest + parts.principal));
  for (const line of (loan.plans[loan.plan - 1] ?? []).slice(loan.paid)) {
    const waived = Math.min(loan.interestWaived ?? 0, Number(line.interest));
    left -= cents(line.principal) + cents(line.interest) - Math.round(waived * 100);
    if (line.dueOn > on || left < 0) break;
    loan.paid += 1;
    loan.interestWaived = (loan.interestWaived ?? 0) - waived;
    done.instalments += 1;
    done.interestWaived += waived;
  }
  return { done, parts };
}

/** Undoes one repayment: what it booked is booked back, and a loan that it cleared runs again. */
export function undoRepayment(state: RunState, loanId: string, on: string, done: FakeRepayment) {
  const loan = state.loans?.find(({ id }) => id === loanId);
  if (!loan) return;
  for (const id of done.movementIds) {
    const undone = state.loanMovements?.find((movement) => movement.id === id);
    if (!undone) continue;
    const back = book(state, loan, 'REVERSAL', on, {
      principal: -Number(undone.parts.principal),
      interest: -Number(undone.parts.interest),
      fees: -Number(undone.parts.fees),
      penalty: -Number(undone.parts.penalty),
    });
    const movement = state.loanMovements?.find(({ id: made }) => made === back);
    if (movement) movement.reversesMovementId = id;
  }
  Object.assign(loan, { status: 'ACTIVE', closedOn: null });
  loan.paid -= done.instalments;
  loan.interestWaived = (loan.interestWaived ?? 0) + done.interestWaived;
}

/** Takes the money out of the account that pays, and lets go of what was kept of it for the loan. */
function takeFrom(access: AccessContext, loan: FakeLoan, from: Payer, offset: Offset): void {
  const { state } = access;
  const movement = {
    ...{ id: randomUUID(), accountId: from.id, type: 'OFFSET' as const },
    ...{ amount: `-${offset.amount}`, valueDate: today(access), journalEntryId: randomUUID() },
    ...{ sourceReference: `offset:${offset.id}`, reversesMovementId: null },
    createdBy: access.claims.userId,
  };
  if ('loanReference' in offset) {
    (state.shareMovements ??= []).push({ ...movement, reason: null });
    return;
  }
  (state.depositMovements ??= []).push(movement);
  const account = state.depositAccounts?.find(({ id }) => id === from.id);
  const hold = state.depositHolds?.find(
    ({ reference, status }) =>
      status === 'ACTIVE' && reference === `${loan.applicationId ?? loan.id}:${from.id}`,
  );
  if (!account || !hold) return;
  const freed = Math.min(cents(hold.amount), cents(offset.amount));
  account.heldAmount = wireAmount(cents(account.heldAmount) - freed);
  hold.amount = wireAmount(cents(hold.amount) - freed);
  if (cents(hold.amount) === 0) {
    Object.assign(hold, { status: 'OFFSET', endedAt: new Date().toISOString() });
  }
}

type Offset = FakeDepositOffset | FakeShareOffset;

function waiting(access: AccessContext, loan: FakeLoan, id: string): Offset {
  const { state } = access;
  const offset =
    state.depositOffsets?.find((one) => one.id === id && one.loan === loan.id) ??
    state.shareOffsets?.find((one) => one.id === id && one.loanReference === loan.id);
  if (!offset) throw refuseLoan('offset_not_waiting', 'No such request waits on the loan.', 409);
  return offset;
}

const approve = async (context: RouteContext): Promise<void> => {
  const access = requireContext(context);
  requireAuthority(access, [CODE]);
  const raw = await readBody(context.req);
  sendIdempotentWith(context, raw ?? {}, () => {
    const { loan } = visibleLoan(context);
    requireBranchPermission(access, CODE, loan.branchId);
    const offset = waiting(access, loan, context.params.offset_id ?? '');
    const { state } = access;
    const ofShares = 'loanReference' in offset;
    const from = (ofShares ? sharePayer : depositPayer)(state, loan, offset.accountId);
    if (from === null) throw new Error('An offset is of an account of the borrower.');
    requireBranchPermission(access, from.approves, from.branchId);
    const say = (code: string, detail: string, status = 409) =>
      problem(status, `${ofShares ? 'shares' : 'deposits'}.${code}`, detail);
    if (offset.status !== 'PENDING') throw say('offset_not_pending', 'Already decided.');
    const own = (ofShares ? offset.proposedBy : offset.askedBy) === access.claims.userId;
    const key = ofShares
      ? 'require_maker_checker_for_share_offsets'
      : 'require_maker_checker_for_deposit_offsets';
    if (own && makerCheckerRequired(state, access.organisation.id, key)) {
      throw say('offset_self_decision', 'The requester may not approve it.', 403);
    }
    const on = today(access);
    const days = (Date.parse(on) - Date.parse(offset.noticeGivenOn)) / 86_400_000;
    if (days < NOTICE_DAYS) throw say('offset_notice_running', 'The notice has not ended.');
    requireRoom(access, loan, from, offset.amount);
    if (access.claims.branchId !== loan.branchId) {
      throw problem(403, 'accounting.context_mismatch', 'The branch is not the active one.');
    }
    const source = ofShares ? 'SHARES' : 'DEPOSITS';
    const { parts } = repay(state, loan, on, Number(offset.amount), source);
    takeFrom(access, loan, from, offset);
    Object.assign(offset, {
      ...{ status: 'APPROVED', decidedBy: access.claims.userId },
      decidedAt: new Date().toISOString(),
      ...(!ofShares && {
        parts: {
          principal: parts.principal.toFixed(2),
          interest: parts.interest.toFixed(2),
          fees: (parts.fees + parts.penalty).toFixed(2),
        },
      }),
    });
    return { status: 200, body: requestedWire(loan, offset.id) };
  });
};

export const loanOffsetRoutes: Route[] = [
  route('POST', '/api/v1/loans/:loan_id/offsets', ask),
  route('POST', '/api/v1/loans/:loan_id/offsets/:offset_id/approve', approve),
];
