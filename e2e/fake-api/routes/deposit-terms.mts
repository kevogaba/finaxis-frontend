import { randomUUID } from 'node:crypto';
import { mutationVisibility, requireContext, requireTenantContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeDepositAccount, FakeDepositTerm, RunState } from '../state.mts';
import {
  businessDay,
  fitting,
  movementsOf,
  productOf,
  refuse,
  SAVINGS,
  seen,
  visibleAccount,
} from './deposit-accounts.mts';
import { invalidParameter } from './members.mts';
import { moveSavings, requireLeaves, source } from './savings-transfers.mts';
import { outlookOf, unseen } from './savings-withdrawals.mts';
import { cents, sumOf, wireAmount } from './share-accounts.mts';

/**
 * The terms of fixed and call deposits (platform #596, `DepositTermController`): placing one, saying what
 * becomes of its money, calling it, and what ending it early would come to (`EarlyEndingOutlookService`).
 *
 * Not modelled: the ledger, the jobs that end a term and add its interest, and slice rates.
 */

const ACCOUNT = '/api/v1/deposits/savings-accounts/:account_id';
const TERM_TYPES = ['FIXED', 'CALL'];
const INSTRUCTIONS = ['ROLL_PRINCIPAL', 'ROLL_ALL', 'TRANSFER', 'PAY_OUT'] as const;
type Instruction = (typeof INSTRUCTIONS)[number];
type Maturity = Pick<FakeDepositTerm, 'instruction' | 'transferTo' | 'signedBy'>;

const invalid = (detail: string) => refuse(422, 'term_instruction_invalid', detail);

/** ISO `iso` moved by whole months, onto the month's last day where it has no such day. */
function plusMonths(iso: string, months: number): string {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, last)))
    .toISOString()
    .slice(0, 10);
}
const plusDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const termsOf = (state: RunState, accountId: string) =>
  (state.depositTerms ?? []).filter((term) => term.accountId === accountId);
export const runningTerm = (state: RunState, accountId: string) =>
  termsOf(state, accountId).find(({ status }) => status === 'RUNNING');

function wire(state: RunState, term: FakeDepositTerm) {
  const account = state.depositAccounts?.find(({ id }) => id === term.accountId);
  if (!account) throw new Error('A term is of an account.');
  const day = (iso: string | null) => (iso === null ? null : wireOfIso(iso));
  return {
    id: term.id,
    savings_account_id: account.id,
    status: term.status,
    principal: term.principal,
    currency_code: productOf(state, account).currencyCode,
    rate_percent: term.ratePercent,
    early_interest_percent: term.earlyInterestPercent,
    term_months: term.months,
    call_notice_days: term.noticeDays,
    placed_on: day(term.placedOn),
    matures_on: day(term.maturesOn),
    called_on: day(term.calledOn),
    instruction: term.instruction,
    transfer_to_savings_account_id: term.transferTo,
    signed_by: term.signedBy,
    ended_on: day(term.endedOn),
    forfeited_interest: term.forfeited,
    rolled_from_term_id: null,
    row_version: 0,
  };
}

function list(context: RouteContext): void {
  const { account } = visibleAccount(context, SAVINGS);
  const rows = termsOf(context.state, account.id).sort((a, b) =>
    b.placedOn.localeCompare(a.placedOn),
  );
  const page = pageOf(rows, context.query);
  sendJson(context.res, 200, {
    ...page,
    items: page.items.map((term) => wire(context.state, term)),
  });
}

/** What ending the term today comes to, in cents; `tax` is null where the pack states none. */
export function endingOf(state: RunState, account: FakeDepositAccount, term: FakeDepositTerm) {
  const interest = cents(account.accruedInterest);
  const kept = Math.round((interest * Number(term.earlyInterestPercent)) / 100);
  const percent = state.interestTaxPercent;
  const tax = percent === undefined ? null : Math.round((kept * Number(percent)) / 100);
  return { interest, kept, tax, balance: sumOf(movementsOf(state, account.id)) };
}

function earlyEnding(context: RouteContext): void {
  const { access, account } = visibleAccount(context, SAVINGS);
  const { state } = context;
  const term = runningTerm(state, account.id);
  if (!term) throw refuse(409, 'term_not_running', 'The account has no term that runs.');
  const { interest, kept, tax, balance } = endingOf(state, account, term);
  sendJson(context.res, 200, {
    savings_account_id: account.id,
    term_id: term.id,
    as_of: wireOfIso(businessDay(state, access)),
    currency_code: productOf(state, account).currencyCode,
    principal: term.principal,
    interest_amount: wireAmount(interest),
    forfeited_amount: wireAmount(interest - kept),
    tax_percent: state.interestTaxPercent ?? null,
    withholding_tax_amount: tax === null ? null : wireAmount(tax),
    balance_after: tax === null ? null : wireAmount(balance + kept - tax),
    interest_behind: false,
  });
}

/** `TermMaturityRules.requireValid`. */
function maturityOf(
  context: RouteContext,
  access: AccessContext,
  account: FakeDepositAccount,
  raw: unknown,
): Maturity {
  const body = objectBody(raw, ['instruction', 'transfer_to_savings_account_id', 'signed_by']);
  const instruction = INSTRUCTIONS.find((each): each is Instruction => each === body.instruction);
  if (!instruction) throw problem(400, 'validation_failed', 'Validation failed.');
  const to = body.transfer_to_savings_account_id;
  const transferTo = typeof to === 'string' ? to : null;
  const signedBy = Array.isArray(body.signed_by) ? body.signed_by.map(String) : [];
  const { state } = context;
  if (
    productOf(state, account).productType === 'CALL' &&
    instruction !== 'TRANSFER' &&
    instruction !== 'PAY_OUT'
  ) {
    throw invalid('A call deposit is moved or paid.');
  }
  if ((instruction === 'TRANSFER') !== (transferTo !== null)) {
    throw invalid('An account is named exactly for a transfer.');
  }
  if (transferTo !== null) {
    const target = seen(context, SAVINGS, access.organisation.id, 'all').find(
      ({ id }) => id === transferTo,
    );
    if (
      target?.memberId !== account.memberId ||
      target.id === account.id ||
      target.status === 'CLOSED' ||
      TERM_TYPES.includes(productOf(state, target).productType)
    ) {
      throw invalid('It moves to another savings account of the member.');
    }
  }
  if (instruction === 'PAY_OUT') {
    const { required, signers } = outlookOf(access, account);
    if (required !== null && signers.filter((one) => signedBy.includes(one)).length < required) {
      throw refuse(422, 'signatories_insufficient', 'Too few of the signatories signed.');
    }
  }
  return { instruction, transferTo, signedBy };
}

/** The account, for whoever may keep it. */
function kept(context: RouteContext, access: AccessContext): FakeDepositAccount {
  const visibility = mutationVisibility(access, SAVINGS.maintain);
  const account = seen(context, SAVINGS, access.organisation.id, visibility).find(
    ({ id }) => id === context.params.account_id,
  );
  if (!account) throw unseen(visibility);
  if (!TERM_TYPES.includes(productOf(context.state, account).productType)) {
    throw refuse(409, 'not_a_term_account', 'Only a fixed or call deposit has terms.');
  }
  return account;
}

/** Runs one act on the account's terms. */
const act =
  (
    status: 200 | 201,
    perform: (
      context: RouteContext,
      access: AccessContext,
      account: FakeDepositAccount,
      raw: unknown,
    ) => FakeDepositTerm,
  ) =>
  async (context: RouteContext): Promise<void> => {
    const access = requireContext(context);
    requireTenantContext(access);
    if (!UUID.test(context.params.account_id ?? '')) throw invalidParameter('account_id');
    const raw = await readBody(context.req);
    sendIdempotent(
      context,
      raw,
      () => {
        const account = kept(context, access);
        const term = perform(context, access, account, raw);
        account.lastMemberActivityOn = businessDay(context.state, access);
        return wire(context.state, term);
      },
      status,
    );
  };

const place = act(201, (context, access, account, raw) => {
  const { state } = context;
  const body = objectBody(raw, ['months', 'maturity', 'funding']);
  const terms = state.depositProductVersions?.find(
    (version) => version.productId === account.productId && version.status === 'APPROVED',
  )?.terms;
  if (!terms) throw refuse(409, 'product_not_in_force', 'The product has no terms in force.');
  const funding =
    body.funding == null ? null : objectBody(body.funding, ['from_savings_account_id', 'amount']);
  // Everything is checked before anything moves: the platform rolls the transfer back.
  const from = funding && source(context, access, String(funding.from_savings_account_id));
  const amount = funding ? fitting(funding.amount) : '0';
  if (from) {
    requireLeaves(access, from, amount);
    if (from.memberId !== account.memberId || from.id === account.id) {
      throw refuse(422, 'destination_invalid', 'It is placed with the member’s own money.');
    }
  }
  if (account.status !== 'OPEN') throw refuse(409, 'account_not_open', 'It is not open.');
  if (account.termRunning) throw refuse(409, 'term_running', 'A term already runs.');
  if (state.interestTaxPercent === undefined) {
    throw refuse(409, 'interest_tax_not_stated', 'The pack states no tax on interest.');
  }
  const fixed = productOf(state, account).productType === 'FIXED';
  if ((body.maturity != null) !== fixed) throw invalid('Only a fixed deposit says so now.');
  const maturity = fixed ? maturityOf(context, access, account, body.maturity) : null;
  const months = typeof body.months === 'number' ? body.months : null;
  if (
    fixed
      ? months === null ||
        months < (terms.termMonthsMin ?? 1) ||
        months > (terms.termMonthsMax ?? 600)
      : months !== null
  ) {
    throw refuse(422, 'term_length_invalid', 'The product does not run that long.');
  }
  const principal = sumOf(movementsOf(state, account.id)) + cents(amount);
  if (principal <= 0) throw refuse(409, 'term_nothing_to_place', 'There is no money to place.');
  if (from) {
    const id = randomUUID();
    moveSavings(access, from, 'TRANSFER_OUT', -cents(amount), id);
    moveSavings(access, account, 'TRANSFER_IN', cents(amount), id);
  }
  const today = businessDay(state, access);
  const rate = terms.rateTiers.filter((tier) => cents(tier.from) <= principal).at(-1)?.rate;
  const term: FakeDepositTerm = {
    ...{ id: randomUUID(), accountId: account.id, status: 'RUNNING' },
    ...{ principal: wireAmount(principal), ratePercent: rate ?? '0', months },
    earlyInterestPercent: terms.earlyInterestPercent ?? '100',
    noticeDays: terms.callNoticeDays,
    placedOn: today,
    maturesOn: months === null ? null : plusMonths(today, months),
    ...(maturity ?? { instruction: null, transferTo: null, signedBy: [] }),
    ...{ calledOn: null, endedOn: null, forfeited: null },
  };
  (state.depositTerms ??= []).push(term);
  account.termRunning = true;
  return term;
});

const running = (context: RouteContext, account: FakeDepositAccount) => {
  const term = runningTerm(context.state, account.id);
  if (!term) throw refuse(409, 'term_not_running', 'The account has no term that runs.');
  return term;
};

const instruct = act(200, (context, access, account, raw) => {
  const term = running(context, account);
  if (term.maturesOn === null) {
    throw refuse(409, 'term_call_state', 'Say so when the deposit is called.');
  }
  return Object.assign(term, maturityOf(context, access, account, raw));
});

const call = act(200, (context, access, account, raw) => {
  const term = running(context, account);
  if (term.noticeDays === null || term.calledOn !== null) {
    throw refuse(409, 'term_call_state', 'Only a call deposit is called, and only once.');
  }
  const today = businessDay(context.state, access);
  return Object.assign(term, maturityOf(context, access, account, raw), {
    ...{ calledOn: today, maturesOn: plusDays(today, term.noticeDays) },
  });
});

export const depositTermRoutes: readonly Route[] = [
  route('GET', `${ACCOUNT}/terms`, list),
  route('POST', `${ACCOUNT}/terms`, place),
  route('GET', `${ACCOUNT}/running-term/early-ending`, earlyEnding),
  route('PUT', `${ACCOUNT}/running-term/maturity`, instruct),
  route('POST', `${ACCOUNT}/running-term/call`, call),
];
