import { randomUUID } from 'node:crypto';
import { mutationVisibility, requireContext, requireTenantContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, problem, readBody, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeDepositAccount, FakeDepositMovement } from '../state.mts';
import { BOSA, businessDay, fitting, refuse, SAVINGS, seen } from './deposit-accounts.mts';
import type { Family } from './deposit-accounts.mts';
import { invalidParameter } from './members.mts';
import { outlookOf, unseen } from './savings-withdrawals.mts';
import { cents, wireAmount } from './share-accounts.mts';

/**
 * Savings moved into another account and to what a member owes (platform #589 and #597:
 * `SavingsTransferController`, `SavingsObligationController`).
 *
 * Not modelled: the ledger, the accounts' currencies, and what a payment changes at the product it
 * pays, but for how much of it is still due.
 */

const TRANSFER = 'savings.transfer';
const INTER_BRANCH = 'journal.post_inter_branch';
const ACCOUNT = '/api/v1/deposits/savings-accounts/:account_id';
const MOST_SIGNERS = 50;

/** The account the money leaves, and the most it can give. */
export function source(context: RouteContext, access: AccessContext, id: string) {
  const visibility = mutationVisibility(access, TRANSFER);
  const account = seen(context, SAVINGS, access.organisation.id, visibility).find(
    (candidate) => candidate.id === id,
  );
  if (!account) throw unseen(visibility);
  return account;
}

/** What stops the money leaving: a withdrawal's reasons, but for the monthly count. */
export function requireLeaves(
  access: AccessContext,
  account: FakeDepositAccount,
  amount: string,
): void {
  const now = outlookOf(access, account);
  const [refused] = now.refusals.filter((code) => code !== 'withdrawal_limit_reached');
  if (refused) throw refuse(409, refused, 'Nothing leaves the account now.');
  if (cents(amount) <= 0) throw refuse(422, 'amount_invalid', 'It must be positive.');
  if (cents(amount) > now.available - cents(now.terms.minimumBalance)) {
    throw refuse(409, 'balance_insufficient', 'The account does not hold enough.');
  }
  if (access.claims.branchId !== account.branchId) {
    throw problem(403, 'accounting.context_mismatch', 'The branch is not the active one.');
  }
}

export function moveSavings(
  access: AccessContext,
  account: FakeDepositAccount,
  type: 'TRANSFER_IN' | 'TRANSFER_OUT' | 'INTEREST' | 'UNCLAIMED',
  amount: number,
  transferId: string,
): FakeDepositMovement {
  const { state, claims } = access;
  const movement: FakeDepositMovement = {
    ...{ id: randomUUID(), accountId: account.id, type, amount: wireAmount(amount) },
    valueDate: businessDay(state, access),
    sourceReference: `transfer:${transferId}`,
    journalEntryId: randomUUID(),
    reversesMovementId: null,
    createdBy: claims.userId,
  };
  (state.depositMovements ??= []).push(movement);
  return movement;
}

const writer = (context: RouteContext) => {
  const access = requireContext(context);
  requireTenantContext(access);
  const id = context.params.account_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('account_id');
  return { access, id };
};

/** Moves money to a savings account, or into the same member's deposits. */
const transfer =
  (family: Family) =>
  async (context: RouteContext): Promise<void> => {
    const { access, id } = writer(context);
    const savings = family === SAVINGS;
    const field = savings ? 'to_savings_account_id' : 'to_bosa_account_id';
    const raw = await readBody(context.req);
    const body = objectBody(raw, savings ? [field, 'amount', 'signed_by'] : [field, 'amount']);
    const { state } = context;
    sendIdempotent(
      context,
      raw,
      () => {
        const from = source(context, access, id);
        const amount = fitting(body.amount);
        const to = seen(context, family, access.organisation.id, 'all').find(
          (candidate) => candidate.id === body[field],
        );
        const gift = to?.memberId !== from.memberId;
        if (!to || to.id === from.id || (gift && !savings)) {
          throw refuse(422, 'destination_invalid', 'The money cannot go there.');
        }
        if (gift) {
          if (state.memberTransfersAllowed === undefined) {
            throw problem(409, 'regulatory.parameter_missing', 'The pack does not say.');
          }
          if (!state.memberTransfersAllowed) {
            throw refuse(409, 'member_transfer_not_allowed', 'The pack does not allow it.');
          }
          const now = outlookOf(access, from);
          const signed = Array.isArray(body.signed_by) ? body.signed_by.map(String) : [];
          if (
            signed.length > MOST_SIGNERS ||
            (now.required !== null &&
              now.signers.filter((one) => signed.includes(one)).length < now.required)
          ) {
            throw refuse(422, 'signatories_insufficient', 'Too few of the signatories signed.');
          }
        }
        if (to.status === 'CLOSED') throw refuse(409, 'account_closed', 'It is closed.');
        if (to.termRunning) throw refuse(409, 'term_running', 'Its term runs.');
        if (to.branchId !== from.branchId) {
          const reach = mutationVisibility(access, INTER_BRANCH);
          if (reach !== 'all' && !(reach.has(from.branchId) && reach.has(to.branchId))) {
            throw problem(403, 'forbidden', `Missing permission: ${INTER_BRANCH}.`);
          }
        }
        requireLeaves(access, from, amount);
        const transferId = randomUUID();
        const out = moveSavings(access, from, 'TRANSFER_OUT', -cents(amount), transferId);
        const into = moveSavings(access, to, 'TRANSFER_IN', cents(amount), transferId);
        from.lastMemberActivityOn = out.valueDate;
        return {
          id: transferId,
          from_movement_id: out.id,
          to_movement_id: into.id,
          value_date: wireOfIso(out.valueDate),
        };
      },
      201,
    );
  };

/** Pays what the member owes: what is due, in order, all of the amount or nothing. */
async function payOwed(context: RouteContext): Promise<void> {
  const { access, id } = writer(context);
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['obligation', 'amount']);
  const { state } = context;
  sendIdempotent(
    context,
    raw,
    () => {
      const from = source(context, access, id);
      const amount = fitting(body.amount);
      if (body.obligation === 'DEPOSIT') {
        throw refuse(422, 'destination_invalid', 'Deposits are moved, not paid.');
      }
      requireLeaves(access, from, amount);
      const owed = (state.obligations ?? []).filter(
        ({ memberId, type }) =>
          memberId === from.memberId && (body.obligation == null || type === body.obligation),
      );
      if (cents(amount) > owed.reduce((sum, { due }) => sum + cents(due), 0)) {
        throw problem(422, 'payments.split_obligation_exceeded', 'The member owes less.');
      }
      let left = cents(amount);
      for (const one of owed) {
        const paid = Math.min(left, cents(one.due));
        left -= paid;
        one.due = wireAmount(cents(one.due) - paid);
      }
      const out = moveSavings(access, from, 'TRANSFER_OUT', -cents(amount), randomUUID());
      from.lastMemberActivityOn = out.valueDate;
      return { movement_id: out.id, value_date: wireOfIso(out.valueDate) };
    },
    201,
  );
}

export const savingsTransferRoutes: Route[] = [
  route('POST', `${ACCOUNT}/transfers`, transfer(SAVINGS)),
  route('POST', `${ACCOUNT}/bosa-contributions`, transfer(BOSA)),
  route('POST', `${ACCOUNT}/obligation-payments`, payOwed),
];
