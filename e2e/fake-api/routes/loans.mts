import { branchVisibility, canSee, requireContext, requireTenantContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { pageOf, problem, sendJson, UUID } from '../http.mts';
import { wireOfIso } from '../ledger.mts';
import { chargeOn } from '../loan-quote.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeLoan, FakeObligation, RunState } from '../state.mts';
import { notFound, refuse, today } from './loan-products.mts';
import { invalidParameter } from './members.mts';
import { cents, forbidden, statementPage, wireAmount } from './share-accounts.mts';

/**
 * Members' loans, what is owed on them and what happened to them (platform #609 to #616,
 * `LoanAccountController` and its neighbours). Reads only, target-aware on `loan.view`. Interest is
 * worked out on the day it is asked for, because the platform posts it every night.
 */

const LOANS = '/api/v1/loans';
const LOAN = `${LOANS}/:loan_id`;
const STATUSES: readonly FakeLoan['status'][] = ['ACTIVE', 'CLOSED', 'CANCELLED'];
const DAY = 86_400_000;
const PARTS = ['principal', 'interest', 'fees', 'penalty'] as const;

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY;
const dayOrNull = (iso: string | null) => (iso === null ? null : wireOfIso(iso));

const productOf = (state: RunState, loan: FakeLoan) => {
  const product = state.loanProducts?.find(({ id }) => id === loan.productId);
  if (!product) throw new Error(`No product of loan ${loan.loanNumber}`);
  return product;
};

const movementsOf = (state: RunState, loan: FakeLoan) =>
  (state.loanMovements ?? [])
    .filter(({ loanId }) => loanId === loan.id)
    .sort((a, b) => a.valueDate.localeCompare(b.valueDate) || a.id.localeCompare(b.id));

/** The amount with every decimal it has, and at least two. */
const exact = (amount: number) => {
  const text = amount.toFixed(6).replace(/0{1,4}$/, '');
  return Object.is(Number(text), -0) ? '0.00' : text;
};
const partsWire = (parts: Record<(typeof PARTS)[number], number>) => ({
  principal: parts.principal.toFixed(2),
  interest: exact(parts.interest),
  fees: parts.fees.toFixed(2),
  penalty: parts.penalty.toFixed(2),
  total: exact(PARTS.reduce((sum, part) => sum + parts[part], 0)),
});

/** What is owed and due on a day, from the plan in use and what was paid of it. */
export function positionOf(state: RunState, loan: FakeLoan, on: string) {
  const movements = movementsOf(state, loan);
  const sum = (part: (typeof PARTS)[number]) =>
    movements.reduce((total, { parts }) => total + cents(parts[part]), 0) / 100;
  const lines = loan.plans[loan.plan - 1] ?? [];
  const unpaid = loan.status === 'ACTIVE' ? lines.slice(loan.paid) : [];
  const due = unpaid.filter(({ dueOn }) => dueOn <= on);
  const late = unpaid.find(({ dueOn }) => dueOn < on);
  const total = (part: 'principal' | 'interest') =>
    due.reduce((all, line) => all + Number(line[part]), 0);
  const since = unpaid.find(({ dueOn }) => dueOn > on)?.periodFrom ?? lines.at(-1)?.dueOn ?? on;
  const principal = sum('principal');
  const waived = loan.interestWaived ?? 0;
  const sinceThen =
    loan.status === 'ACTIVE'
      ? (principal * Number(loan.annualRate) * Math.max(daysBetween(since, on), 0)) / 36_500
      : 0;
  return {
    owed: {
      principal,
      interest: Math.max(0, total('interest') + sinceThen - waived),
      fees: sum('fees'),
      penalty: sum('penalty'),
    },
    principalDue: total('principal'),
    interestDue: Math.max(0, total('interest') - waived),
    lateSince: late?.dueOn ?? null,
    daysLate: late === undefined ? 0 : daysBetween(late.dueOn, on),
    next: unpaid.find(({ dueOn }) => dueOn >= on),
  };
}

function wireLoan(access: AccessContext, loan: FakeLoan) {
  const { state } = access;
  const product = productOf(state, loan);
  const position = positionOf(state, loan, today(access));
  const lines = loan.plans[loan.plan - 1] ?? [];
  const { next } = position;
  return {
    id: loan.id,
    loan_number: loan.loanNumber,
    member_id: loan.memberId,
    branch_id: loan.branchId,
    loan_application_id: loan.applicationId,
    loan_product_id: loan.productId,
    loan_product_name: product.name,
    loan_product_version_id: loan.versionId,
    currency_code: product.currencyCode,
    annual_rate_percent: loan.annualRate,
    approved_principal: loan.lent,
    instalments: loan.plans[0]?.length ?? 0,
    schedule_version: loan.plan,
    replaces_loan_id: loan.replacesLoanId,
    status: loan.status,
    disbursed_on: wireOfIso(loan.paidOutOn),
    matures_on: wireOfIso(lines.at(-1)?.dueOn ?? loan.paidOutOn),
    closed_on: dayOrNull(loan.closedOn),
    owed: partsWire(position.owed),
    principal_due: position.principalDue.toFixed(2),
    interest_due: position.interestDue.toFixed(2),
    past_due_since: dayOrNull(position.lateSince),
    days_past_due: position.daysLate,
    payments:
      loan.status === 'ACTIVE'
        ? {
            instalments_paid: loan.paid,
            instalments: lines.length,
            next_due_on: next ? wireOfIso(next.dueOn) : null,
            next_due_amount: next
              ? wireAmount(cents(next.principal) + cents(next.interest) + cents(next.fees))
              : null,
          }
        : null,
    row_version: 0,
  };
}

function reader(context: RouteContext) {
  const access = requireContext(context);
  requireTenantContext(access);
  const visibility = branchVisibility(access, 'loan.view');
  if (visibility !== 'all' && visibility.size === 0) {
    throw problem(403, 'forbidden', 'Missing permission: loan.view.');
  }
  const loans = (context.state.loans ?? []).filter(
    (loan) => loan.organisationId === access.organisation.id && canSee(visibility, loan.branchId),
  );
  return { access, visibility, loans };
}

function list(context: RouteContext): void {
  const { access, visibility, loans } = reader(context);
  const { query, state } = context;
  const idParam = (name: string) => {
    const value = query.get(name);
    if (value !== null && !UUID.test(value)) throw invalidParameter(name);
    return value;
  };
  const memberId = idParam('member_id');
  const branchId = idParam('branch_id');
  const productId = idParam('loan_product_id');
  const applicationId = idParam('loan_application_id');
  const status = query.get('status');
  if (status !== null && !STATUSES.some((value) => value === status)) {
    throw invalidParameter('status');
  }
  if (branchId !== null && !canSee(visibility, branchId)) throw forbidden();
  const dayCount = (name: string, otherwise: number) => {
    const value = Number(query.get(name) ?? otherwise);
    if (Number.isNaN(value)) throw invalidParameter(name);
    return value;
  };
  const from = dayCount('days_late_from', query.get('late') === 'true' ? 1 : 0);
  const to = dayCount('days_late_to', Infinity);
  const daysLate = (loan: FakeLoan) => positionOf(state, loan, today(access)).daysLate;
  const number = query.get('loan_number')?.trim().toUpperCase() ?? '';
  const rows = loans
    .filter(
      (loan) =>
        (memberId === null || loan.memberId === memberId) &&
        (branchId === null || loan.branchId === branchId) &&
        (productId === null || loan.productId === productId) &&
        (applicationId === null || loan.applicationId === applicationId) &&
        (status === null || loan.status === status) &&
        (number === '' || loan.loanNumber.toUpperCase() === number) &&
        ((from === 0 && to === Infinity) || (daysLate(loan) >= from && daysLate(loan) <= to)),
    )
    .sort((a, b) => b.paidOutOn.localeCompare(a.paidOutOn) || b.id.localeCompare(a.id));
  const page = pageOf(rows, query);
  const items = page.items.map((loan) => wireLoan({ ...access, state }, loan));
  sendJson(context.res, 200, { ...page, items });
}

/** Each ends where the next begins; the last has no end. */
const BANDS = [
  ['DAYS_1_TO_30', 1, 30],
  ['DAYS_31_TO_90', 31, 90],
  ['DAYS_91_TO_180', 91, 180],
  ['OVER_180_DAYS', 181, null],
] as const;

function arrearsSummary(context: RouteContext): void {
  const { access, visibility, loans } = reader(context);
  const branchId = context.query.get('branch_id');
  if (branchId !== null && !UUID.test(branchId)) throw invalidParameter('branch_id');
  if (branchId !== null && !canSee(visibility, branchId)) throw forbidden();
  const late = loans
    .filter((loan) => branchId === null || loan.branchId === branchId)
    .map((loan) => positionOf(context.state, loan, today(access)))
    .filter(({ daysLate }) => daysLate > 0);
  const bands = BANDS.flatMap(([band, from, to]) => {
    const own = late.filter(({ daysLate }) => daysLate >= from && daysLate <= (to ?? Infinity));
    if (own.length === 0) return [];
    const total = (amount: (position: (typeof own)[number]) => number) =>
      own.reduce((sum, position) => sum + amount(position), 0).toFixed(2);
    return {
      band,
      from_days: from,
      to_days: to,
      currency_code: 'KES',
      loans: own.length,
      overdue: total(
        ({ principalDue, interestDue, owed }) =>
          principalDue + interestDue + owed.fees + owed.penalty,
      ),
      outstanding_principal: total(({ owed }) => owed.principal),
    };
  });
  sendJson(context.res, 200, { bands });
}

export function visibleLoan(context: RouteContext) {
  const { access, visibility, loans } = reader(context);
  const id = context.params.loan_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('loan_id');
  const loan = loans.find((candidate) => candidate.id === id);
  if (!loan) throw visibility === 'all' ? notFound() : forbidden();
  return { access, loan };
}

function detail(context: RouteContext): void {
  const { access, loan } = visibleLoan(context);
  sendJson(context.res, 200, wireLoan(access, loan));
}

/** One page of something of a loan, as the wire holds it. */
const paged =
  <Row,>(rowsOf: (state: RunState, loan: FakeLoan) => readonly Row[], wire: WireOf<Row>) =>
  (context: RouteContext): void => {
    const { loan } = visibleLoan(context);
    const page = pageOf([...rowsOf(context.state, loan)], context.query);
    const currency = productOf(context.state, loan).currencyCode;
    sendJson(context.res, 200, { ...page, items: page.items.map((row) => wire(row, currency)) });
  };
type WireOf<Row> = (row: Row, currencyCode: string) => Record<string, unknown>;

function schedule(context: RouteContext): void {
  const { loan } = visibleLoan(context);
  const asked = context.query.get('schedule_version');
  if (asked !== null && !/^\d+$/.test(asked)) throw invalidParameter('schedule_version');
  const lines = loan.plans[(asked === null ? loan.plan : Number(asked)) - 1];
  if (!lines) {
    throw refuse('loan_schedule_not_found', 'The loan never had a schedule of this version.', 404);
  }
  const page = pageOf(lines, context.query);
  sendJson(context.res, 200, {
    ...page,
    items: page.items.map((line) => ({
      number: line.number,
      period_from: wireOfIso(line.periodFrom),
      due_on: wireOfIso(line.dueOn),
      principal_due: line.principal,
      interest_due: line.interest,
      fees_due: line.fees,
      total_due: wireAmount(cents(line.principal) + cents(line.interest) + cents(line.fees)),
    })),
  });
}

const movements = paged(
  (state, loan) => movementsOf(state, loan).reverse(),
  (movement) => ({
    id: movement.id,
    movement_type: movement.type,
    parts: partsWire({
      principal: Number(movement.parts.principal),
      interest: Number(movement.parts.interest),
      fees: Number(movement.parts.fees),
      penalty: Number(movement.parts.penalty),
    }),
    value_date: wireOfIso(movement.valueDate),
    paid_from: movement.paidFrom,
    journal_entry_id: movement.id,
    reverses_movement_id: movement.reversesMovementId,
    interest_adjustment: null,
    recorded_at: `${movement.valueDate}T09:00:00Z`,
    recorded_by: null,
  }),
);

const payouts = paged(
  (_, loan) => loan.payouts.map((payout, index) => ({ ...payout, part: index + 1 })),
  (payout) => ({
    id: payout.id,
    tranche_number: payout.part,
    gross_amount: payout.amount,
    charges_amount: payout.keptBack,
    cleared_amount: payout.cleared,
    net_amount: wireAmount(cents(payout.amount) - cents(payout.keptBack) - cents(payout.cleared)),
    channel: payout.channel,
    deposit_account_id: payout.depositAccountId,
    payout_id: payout.payoutId,
    authorised_by: payout.paidBy,
    status: payout.returnedOn === null ? 'PAID' : 'RETURNED',
    returned_on: dayOrNull(payout.returnedOn),
    created_at: payout.createdAt,
  }),
);

const changes = paged(
  (_, loan) => [...(loan.changes ?? [])].reverse(),
  (change) => ({
    id: change.id,
    kind: change.kind,
    loan_application_id: change.applicationId,
    from_schedule_version: change.fromPlan,
    to_schedule_version: change.toPlan,
    days_past_due_before: change.daysLateBefore,
    capitalised_movement_id: change.capitalisedMovementId,
    applied_on: wireOfIso(change.appliedOn),
    applied_by: change.appliedBy,
    created_at: `${change.appliedOn}T09:00:00Z`,
  }),
);

const deductions = paged(
  (_, loan) => [...(loan.deductions ?? [])].sort((a, b) => b.period.localeCompare(a.period)),
  (deduction, currency) => ({
    period: wireOfIso(deduction.period),
    employer_id: deduction.employerId,
    kind: deduction.kind,
    expected: deduction.expected,
    credited: deduction.credited,
    currency_code: currency,
  }),
);

/** What clears a loan on a day: all that is owed, the interest in whole cents, and its charges. */
export function clearanceOf(state: RunState, loan: FakeLoan, on: string) {
  const { owed } = positionOf(state, loan, on);
  const terms = state.loanProductVersions?.find(({ id }) => id === loan.versionId)?.terms;
  const charges = (terms?.charges ?? [])
    .filter(({ timing }) => timing === 'AT_PAYOFF')
    .map((charge) => ({ charge, amount: chargeOn(owed.principal, charge, 0.01) }));
  const interest = Math.round(owed.interest * 100) / 100;
  const total =
    owed.principal +
    interest +
    owed.fees +
    owed.penalty +
    charges.reduce((sum, { amount }) => sum + amount, 0);
  return {
    owed,
    total: total.toFixed(2),
    charges: charges.map(({ charge, amount }) => ({
      code: charge.code,
      name: charge.name,
      timing: charge.timing,
      role: charge.role,
      amount: amount.toFixed(2),
    })),
  };
}

function running(context: RouteContext) {
  const { access, loan } = visibleLoan(context);
  if (loan.status !== 'ACTIVE') {
    throw refuse('loan_not_active', 'The loan is not running.', 409);
  }
  return { loan, on: today(access), currency: productOf(context.state, loan).currencyCode };
}

function clearance(context: RouteContext): void {
  const { loan, on, currency } = running(context);
  const { owed, charges, total } = clearanceOf(context.state, loan, on);
  sendJson(context.res, 200, {
    ...{ loan_id: loan.id, on: wireOfIso(on), currency_code: currency },
    ...{ owed: partsWire(owed), charges, total },
  });
}

/** What a payment that doesn't clear the loan pays of each part: penalties, fees and the interest due,
 * then what was borrowed, and no more of it than is owed. The rest is interest that isn't due yet, and
 * then the charge for clearing early, which such a payment already brings. */
export function divideRepayment(
  amount: number,
  { owed, interestDue }: ReturnType<typeof positionOf>,
) {
  let left = Math.round(amount * 100);
  const take = (most: number) => {
    const taken = Math.min(left, Math.round(most * 100));
    left -= taken;
    return taken;
  };
  const [penalty, fees, interest] = [take(owed.penalty), take(owed.fees), take(interestDue)];
  const principal = take(owed.principal);
  const early = take(owed.interest - interestDue);
  return {
    principal: principal / 100,
    interest: (interest + early) / 100,
    fees: (fees + left) / 100,
    penalty: penalty / 100,
  };
}

/** What a repayment would do. One above the next payment too ends the loan sooner, each payment kept
 * as it is: the seeded products' own choice. */
function repaymentOutlook(context: RouteContext): void {
  const { loan, on, currency } = running(context);
  const amount = Number(context.query.get('amount') ?? '');
  if (!(amount > 0)) throw refuse('repayment_amount_invalid', 'The amount is positive.', 422);
  const { owed, charges, total } = clearanceOf(context.state, loan, on);
  if (amount > Number(total)) {
    throw refuse('repayment_above_clearance', 'It is more than clears the loan.', 409);
  }
  const clears = amount === Number(total);
  const position = positionOf(context.state, loan, on);
  const coming = (loan.plans[loan.plan - 1] ?? []).slice(loan.paid).filter((l) => l.dueOn >= on);
  const payment = Number(coming[0]?.principal ?? 0) + Number(coming[0]?.interest ?? 0);
  const early = amount - position.principalDue - position.interestDue - owed.fees - owed.penalty;
  const changes = !clears && early > payment;
  const rate = Number(loan.annualRate) / 1200;
  const left = owed.principal - position.principalDue - early;
  const needed = Math.ceil(-Math.log(1 - (left * rate) / payment) / Math.log(1 + rate));
  const now = clears ? [] : changes ? coming.slice(0, needed) : coming;
  const wire = (lines: typeof coming) => ({
    instalments: lines.length,
    next_due_on: dayOrNull(lines[0]?.dueOn ?? null),
    next_instalment: lines.length === 0 ? null : payment.toFixed(2),
    ends_on: dayOrNull(lines.at(-1)?.dueOn ?? null),
  });
  const parts = divideRepayment(amount, position);
  sendJson(context.res, 200, {
    ...{ loan_id: loan.id, on: wireOfIso(on), currency_code: currency, amount: amount.toFixed(2) },
    parts: partsWire(clears ? owed : parts),
    charges: clears ? charges : [],
    ...{ clears, changes_schedule: changes, before: wire(coming), after: wire(now) },
  });
}

/** A member's running loans as something a payment can go to (platform #611, `LoanObligations`). */
export const loanObligations = (state: RunState, memberId: string, on: string): FakeObligation[] =>
  (state.loans ?? [])
    .filter((loan) => loan.memberId === memberId && loan.status === 'ACTIVE')
    .map((loan) => {
      const { principalDue, interestDue, owed, lateSince } = positionOf(state, loan, on);
      return {
        ...{ memberId, type: 'LOAN', reference: loan.id, name: loan.loanNumber },
        ...{ branchId: loan.branchId, dueSince: lateSince },
        due: (principalDue + interestDue + owed.fees + owed.penalty).toFixed(2),
        accepts: clearanceOf(state, loan, on).total,
      };
    });

/** The loan itself: what a movement did to the interest or the fees is not in it. */
function statement(context: RouteContext): void {
  const { access, loan } = visibleLoan(context);
  const posted = (context.state.loanMovements ?? []).map(({ parts, ...movement }) => ({
    ...movement,
    amount: parts.principal,
  }));
  const all = posted
    .filter(({ loanId, amount }) => loanId === loan.id && cents(amount) !== 0)
    .sort((a, b) => a.valueDate.localeCompare(b.valueDate) || a.id.localeCompare(b.id));
  const { lines, window } = statementPage(context, access, loan.id, all, posted);
  sendJson(context.res, 200, {
    loan_id: loan.id,
    loan_number: loan.loanNumber,
    member_id: loan.memberId,
    currency_code: productOf(context.state, loan).currencyCode,
    ...window,
    items: lines.map(({ movement, balance }) => ({
      loan_movement_id: movement.id,
      movement_type: movement.type,
      value_date: wireOfIso(movement.valueDate),
      amount: movement.amount,
      balance,
      journal_entry_id: movement.id,
    })),
  });
}

export const loanRoutes: Route[] = [
  route('GET', LOANS, list),
  route('GET', `${LOANS}/arrears-summary`, arrearsSummary),
  route('GET', LOAN, detail),
  route('GET', `${LOAN}/schedule`, schedule),
  route('GET', `${LOAN}/movements`, movements),
  route('GET', `${LOAN}/disbursements`, payouts),
  route('GET', `${LOAN}/changes`, changes),
  route('GET', `${LOAN}/deductions`, deductions),
  route('GET', `${LOAN}/clearance`, clearance),
  route('GET', `${LOAN}/repayment-outlook`, repaymentOutlook),
  route('GET', `${LOAN}/statement`, statement),
];
