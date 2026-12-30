import { randomUUID } from 'node:crypto';
import { mutationVisibility, requireContext, requireTenantContext } from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeDepositAccount, FakeSavingsWithdrawal, RunState } from '../state.mts';
import {
  businessDay,
  fitting,
  movementsOf,
  productOf,
  reader,
  refuse,
  SAVINGS,
  seen,
  visibleAccount,
} from './deposit-accounts.mts';
import { countsForMandate, invalidParameter, requiredSignatories } from './members.mts';
import { channelFor } from './payouts.mts';
import { cents, forbidden, sumOf, wireAmount } from './share-accounts.mts';

/**
 * Money taken out of savings accounts, and the notices of large withdrawals (platform #595,
 * `SavingsWithdrawalController`), with what one would meet (`WithdrawalOutlookService`).
 *
 * Not modelled: the ledger, and a payout that fails later putting the money back.
 */

const WITHDRAW = 'savings.withdraw';
const ACCOUNT = '/api/v1/deposits/savings-accounts/:account_id';
const ALL = '/api/v1/deposits/savings-withdrawals';
const ONE = `${ALL}/:withdrawal_id`;
const STATUSES = ['NOTICE', 'POSTED', 'RETURNED', 'CANCELLED'];

const notFound = () => problem(404, 'resource_not_found', 'The requested resource was not found.');
export const unseen = (visibility: BranchVisibility) =>
  visibility === 'all' ? notFound() : forbidden();

function wire(state: RunState, withdrawal: FakeSavingsWithdrawal) {
  const account = state.depositAccounts?.find(({ id }) => id === withdrawal.accountId);
  if (!account) throw new Error('A withdrawal is of an account.');
  const payout = state.payouts?.find(({ id }) => id === withdrawal.payoutId);
  const day = (iso: string | null) => (iso === null ? null : wireOfIso(iso));
  return {
    id: withdrawal.id,
    savings_account_id: account.id,
    account_number: account.accountNumber,
    member_id: account.memberId,
    branch_id: account.branchId,
    amount: withdrawal.amount,
    currency_code: productOf(state, account).currencyCode,
    status: withdrawal.status,
    notice_given_on: day(withdrawal.noticeGivenOn),
    available_on: day(withdrawal.availableOn),
    channel: payout?.channel ?? null,
    signed_by: withdrawal.signedBy,
    payout_id: withdrawal.payoutId,
    requested_by: withdrawal.requestedBy,
    requested_at: withdrawal.requestedAt,
  };
}

/** What bounds a withdrawal of the account today, in cents. */
export function outlookOf(access: AccessContext, account: FakeDepositAccount) {
  const { state } = access;
  const today = businessDay(state, access);
  const terms = state.depositProductVersions?.find(
    (version) => version.productId === account.productId && version.status === 'APPROVED',
  )?.terms;
  const member = state.members?.find(({ id }) => id === account.memberId);
  if (!terms || !member) throw new Error('A savings account has terms and a member.');
  const required = member.memberType === 'INDIVIDUAL' ? null : (requiredSignatories(member) ?? 1);
  const signers = (member.signatories ?? [])
    .map(({ memberId }) => memberId)
    .filter((memberId) => countsForMandate(state.members?.find(({ id }) => id === memberId)));
  const made = (state.savingsWithdrawals ?? []).filter(
    ({ accountId, status, postedOn }) =>
      accountId === account.id &&
      status === 'POSTED' &&
      postedOn?.slice(0, 7) === today.slice(0, 7),
  ).length;
  const month = Number(today.slice(5, 7));
  const refusals = [
    ...(countsForMandate(member) && (required === null || signers.length >= required)
      ? []
      : ['member_restricted']),
    ...(account.status === 'OPEN' ? [] : ['account_not_open']),
    ...(account.termRunning ? ['term_running'] : []),
    ...(terms.withdrawalsFrom !== null &&
    (month < terms.withdrawalsFrom || month > (terms.withdrawalsTo ?? 12))
      ? ['not_withdrawable_now']
      : []),
    ...(terms.withdrawalLimitCount !== null && made >= terms.withdrawalLimitCount
      ? ['withdrawal_limit_reached']
      : []),
  ];
  const balance = sumOf(movementsOf(state, account.id));
  const available = Math.max(0, balance - cents(account.heldAmount));
  const rules = state.bylaws?.find(({ status }) => status === 'APPROVED')?.parameters;
  return {
    ...{ today, terms, required, signers, made, refusals, balance, available },
    maximum: refusals.length > 0 ? 0 : Math.max(0, available - cents(terms.minimumBalance)),
    notice:
      rules?.withdrawal_notice_above && rules.withdrawal_notice_days
        ? { above: rules.withdrawal_notice_above.amount, days: rules.withdrawal_notice_days }
        : null,
  };
}

function outlook(context: RouteContext): void {
  const { access, account } = visibleAccount(context, SAVINGS);
  const now = outlookOf(access, account);
  sendJson(context.res, 200, {
    as_of: wireOfIso(now.today),
    currency_code: productOf(context.state, account).currencyCode,
    balance: wireAmount(now.balance),
    available: wireAmount(now.available),
    minimum_balance: wireAmount(cents(now.terms.minimumBalance)),
    maximum: wireAmount(now.maximum),
    charge: now.terms.charges?.withdrawal ? wireAmount(cents(now.terms.charges.withdrawal)) : null,
    monthly_limit: now.terms.withdrawalLimitCount,
    made_this_month: now.made,
    notice_above: now.notice ? wireAmount(cents(now.notice.above)) : null,
    notice_days: now.notice?.days ?? null,
    required_signatories: now.required,
    signatory_member_ids: now.signers,
    refusals: now.refusals.map((code) => `deposits.${code}`),
  });
}

const visible = (context: RouteContext, access: AccessContext, visibility: BranchVisibility) => {
  const accounts = seen(context, SAVINGS, access.organisation.id, visibility);
  return (context.state.savingsWithdrawals ?? []).filter(({ accountId }) =>
    accounts.some(({ id }) => id === accountId),
  );
};

function list(context: RouteContext): void {
  const { access, visibility } = reader(context, SAVINGS);
  const { query, state } = context;
  const accountId = query.get('savings_account_id');
  if (accountId !== null && !UUID.test(accountId)) throw invalidParameter('savings_account_id');
  const status = query.get('status');
  if (status !== null && !STATUSES.includes(status)) throw invalidParameter('status');
  const rows = visible(context, access, visibility)
    .filter(
      (one) =>
        (accountId === null || one.accountId === accountId) &&
        (status === null || one.status === status),
    )
    .reverse();
  const page = pageOf(rows, query);
  sendJson(context.res, 200, { ...page, items: page.items.map((one) => wire(state, one)) });
}

const idOf = (context: RouteContext, name: string) => {
  const id = context.params[name] ?? '';
  if (!UUID.test(id)) throw invalidParameter(name);
  return id;
};

function detail(context: RouteContext): void {
  const { access, visibility } = reader(context, SAVINGS);
  const id = idOf(context, 'withdrawal_id');
  const found = visible(context, access, visibility).find((one) => one.id === id);
  if (!found) throw unseen(visibility);
  sendJson(context.res, 200, wire(context.state, found));
}

function writer(context: RouteContext) {
  const access = requireContext(context);
  requireTenantContext(access);
  return { access, visibility: mutationVisibility(access, WITHDRAW) };
}

/** Takes the money and its charge, and asks for the payout: the answer is what the withdrawal gains. */
function pay(
  access: AccessContext,
  account: FakeDepositAccount,
  id: string,
  amount: string,
  body: Record<string, unknown>,
): Pick<FakeSavingsWithdrawal, 'status' | 'payoutId' | 'postedOn' | 'signedBy'> {
  const { state, claims } = access;
  const now = outlookOf(access, account);
  const [refused] = now.refusals;
  if (refused) throw refuse(409, refused, 'The withdrawal is refused.');
  if (claims.branchId !== account.branchId) {
    throw problem(403, 'accounting.context_mismatch', 'The branch is not the active one.');
  }
  if (cents(amount) > now.maximum) {
    throw refuse(409, 'balance_insufficient', 'The account does not hold enough.');
  }
  const signedBy = Array.isArray(body.signed_by) ? body.signed_by.map(String) : [];
  if (
    now.required !== null &&
    now.signers.filter((one) => signedBy.includes(one)).length < now.required
  ) {
    throw refuse(422, 'signatories_insufficient', 'Too few of the signatories signed.');
  }
  const move = (type: 'WITHDRAWAL' | 'CHARGE', taken: number) => {
    (state.depositMovements ??= []).push({
      id: randomUUID(),
      accountId: account.id,
      type,
      amount: wireAmount(-taken),
      valueDate: now.today,
      sourceReference: `${type.toLowerCase()}:${id}`,
      journalEntryId: randomUUID(),
      reversesMovementId: null,
      createdBy: claims.userId,
    });
  };
  const charge = Math.min(
    cents(now.terms.charges?.withdrawal ?? '0'),
    now.available - cents(amount),
  );
  move('WITHDRAWAL', cents(amount));
  if (charge > 0) move('CHARGE', charge);
  const payoutId = randomUUID();
  const payouts = (state.payouts ??= []);
  payouts.push({
    ...{ id: payoutId, organisationId: access.organisation.id, sourceModule: 'deposits' },
    number: `P${String(200 + payouts.length).padStart(8, '0')}`,
    ...{ memberId: account.memberId, branchId: account.branchId, tellerDecides: true },
    ...{
      amount: wireAmount(cents(amount)),
      channel: channelFor(access, account.memberId, body.channel),
    },
    ...{ status: 'PENDING', batchId: null, accountId: null, sessionId: null },
    ...{ externalReference: null, failureCode: null, rowVersion: 0 },
    ...{ requestedBy: claims.userId, requestedAt: new Date().toISOString() },
    ...{ decidedBy: null, decidedAt: null, decisionReason: null },
  });
  account.lastMemberActivityOn = now.today;
  return { status: 'POSTED', payoutId, postedOn: now.today, signedBy };
}

/** Starts a withdrawal of one account: at once, or as a notice. */
const begin =
  (notice: boolean) =>
  async (context: RouteContext): Promise<void> => {
    const { access, visibility } = writer(context);
    const id = idOf(context, 'account_id');
    const raw = await readBody(context.req);
    const body = objectBody(raw, notice ? ['amount'] : ['amount', 'channel', 'signed_by']);
    const { state } = context;
    sendIdempotent(
      context,
      raw,
      () => {
        const account = seen(context, SAVINGS, access.organisation.id, visibility).find(
          (candidate) => candidate.id === id,
        );
        if (!account) throw unseen(visibility);
        if (account.status === 'CLOSED') throw refuse(409, 'account_closed', 'It is closed.');
        const amount = fitting(body.amount);
        if (cents(amount) <= 0) throw refuse(422, 'amount_invalid', 'It must be positive.');
        const now = outlookOf(access, account);
        const asks = now.notice !== null && cents(amount) > cents(now.notice.above);
        if (notice && !asks) {
          throw refuse(409, 'withdrawal_notice_not_needed', 'No notice is needed.');
        }
        if (!notice && asks) {
          throw refuse(409, 'withdrawal_notice_required', 'Notice is needed.');
        }
        const withdrawalId = randomUUID();
        const until = new Date(`${now.today}T00:00:00Z`);
        until.setUTCDate(until.getUTCDate() + (now.notice?.days ?? 0));
        const withdrawal: FakeSavingsWithdrawal = {
          ...{ id: withdrawalId, accountId: account.id, amount: wireAmount(cents(amount)) },
          noticeGivenOn: notice ? now.today : null,
          availableOn: notice ? until.toISOString().slice(0, 10) : null,
          ...(notice
            ? { status: 'NOTICE' as const, payoutId: null, postedOn: null, signedBy: [] }
            : pay(access, account, withdrawalId, amount, body)),
          ...{ requestedBy: access.claims.userId, requestedAt: new Date().toISOString() },
        };
        (state.savingsWithdrawals ??= []).push(withdrawal);
        return wire(state, withdrawal);
      },
      201,
    );
  };

/** Pays or cancels a notice that waits. */
const settle =
  (paying: boolean) =>
  async (context: RouteContext): Promise<void> => {
    const { access, visibility } = writer(context);
    const id = idOf(context, 'withdrawal_id');
    const raw = await readBody(context.req);
    const body = objectBody(raw ?? {}, paying ? ['channel', 'signed_by'] : []);
    const { state } = context;
    sendIdempotent(context, raw, () => {
      const notice = visible(context, access, visibility).find((one) => one.id === id);
      const account = state.depositAccounts?.find((one) => one.id === notice?.accountId);
      if (!notice || !account) throw unseen(visibility);
      if (notice.status !== 'NOTICE') {
        throw refuse(409, 'withdrawal_not_waiting', 'It does not wait.');
      }
      if (!paying) notice.status = 'CANCELLED';
      else {
        if (businessDay(state, access) < (notice.availableOn ?? '')) {
          throw refuse(409, 'withdrawal_notice_running', 'The days are not over.');
        }
        Object.assign(notice, pay(access, account, notice.id, notice.amount, body));
      }
      return wire(state, notice);
    });
  };

export const savingsWithdrawalRoutes: Route[] = [
  route('GET', `${ACCOUNT}/withdrawal-outlook`, outlook),
  route('POST', `${ACCOUNT}/withdrawals`, begin(false)),
  route('POST', `${ACCOUNT}/withdrawal-notices`, begin(true)),
  route('GET', ALL, list),
  route('GET', ONE, detail),
  route('POST', `${ONE}/pay`, settle(true)),
  route('POST', `${ONE}/cancel`, settle(false)),
];
