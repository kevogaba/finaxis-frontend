import { createHash, randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireBranchPermission,
  requireContext,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import {
  objectBody,
  problem,
  readBody,
  readRawBody,
  readVersionField,
  sendJson,
  stringField,
} from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { wireOfIso } from '../ledger.mts';
import { chargeOn, fakeQuote } from '../loan-quote.mts';
import { planLines } from '../loan-seed.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeLoan, FakeLoanApplication, FakePayout } from '../state.mts';
import {
  addDays,
  APPLICATION,
  appraise,
  CAPTURE,
  changed,
  isRelated,
  keepFile,
  lockApplication,
  MAX_FILE_BYTES,
  memberOf,
  productOf,
  secure,
  userOf,
  visibleApplication,
  wrongState,
} from './loan-applications.mts';
import { notFound, refuse, today } from './loan-products.mts';
import { positionOf } from './loans.mts';
import { standingOf } from './member-kyc.mts';
import {
  invalidBody,
  invalidParameter,
  requiredSignatories,
  countsForMandate,
} from './members.mts';

/**
 * The offer, its signing and the payout of a loan (platform #608b and #610, `LoanAcceptanceService`
 * and `LoanPayoutService`). What a payout does is worked out once, for the outlook and the act.
 */

const DISBURSE = 'loan.disburse';
const CHANNELS = ['SAVINGS', 'BANK', 'MOBILE_MONEY', 'CHEQUE'] as const;
type Channel = (typeof CHANNELS)[number];
const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const money = (value: number) => value.toFixed(2);

function offer(context: RouteContext): void {
  const { access, application } = visibleApplication(context);
  if (application.approvedAmount === null || application.offerExpiresOn === null) throw notFound();
  const { product, terms } = productOf(access, application);
  const offeredOn = application.decidedOn ?? addDays(application.offerExpiresOn, -terms.offer.days);
  const quote = fakeQuote(
    terms,
    Number(application.approvedAmount),
    application.instalments,
    offeredOn,
    2,
  );
  if (quote === null) throw new Error(`No offer of application ${application.number}`);
  const all = (part: 'interest' | 'charges' | 'principal') =>
    quote.lines.reduce((sum, line) => sum + line[part], 0);
  sendJson(context.res, 200, {
    offered_on: wireOfIso(offeredOn),
    expires_on: wireOfIso(application.offerExpiresOn),
    digest: createHash('sha256').update(`${application.id}:${application.round}`).digest('hex'),
    currency_code: product.currencyCode,
    approved_amount: application.approvedAmount,
    deducted_charges: money(quote.deducted),
    capitalised_charges: money(quote.capitalised),
    net_payout: money(quote.amount - quote.deducted),
    principal: money(quote.principal),
    total_interest: money(all('interest')),
    total_payable: money(all('principal') + all('interest') + all('charges')),
    effective_annual_rate: quote.yearlyCost.toFixed(2),
    interest: terms.interest,
    frequency: terms.repayment.frequency,
    allocation_order: terms.repayment.allocation_order,
    prepayment_mode: terms.repayment.prepayment_mode,
    security: terms.security,
    penalty: terms.penalty,
    payoff_charges: terms.charges.filter(({ timing }) => timing === 'AT_PAYOFF'),
    charges: quote.charges.map(({ charge, amount }) => ({
      ...{ code: charge.code, name: charge.name, timing: charge.timing, role: charge.role },
      amount: money(amount),
    })),
    schedule: quote.lines.map((line) => ({
      instalment_number: line.number,
      due_on: wireOfIso(line.dueOn),
      principal_due: money(line.principal),
      interest_due: money(line.interest),
      charges_due: money(line.charges),
      total_due: money(line.principal + line.interest + line.charges),
      principal_after: money(line.left),
    })),
  });
}

/** Who signed, against the mandate of the member; an individual names nobody. */
function requireSigned(access: AccessContext, application: FakeLoanApplication, ids: string[]) {
  const member = memberOf(access, application);
  const needed = requiredSignatories(member) ?? 0;
  const allowed = (member.signatories ?? [])
    .filter(({ memberId }) =>
      countsForMandate(access.state.members?.find((m) => m.id === memberId)),
    )
    .map(({ memberId }) => memberId);
  if (new Set(ids).size < needed || ids.some((id) => !allowed.includes(id))) {
    throw refuse('signatories_invalid', 'Not who signs for the member.', 422, 'signed_by');
  }
}

const accept = async (context: RouteContext): Promise<void> => {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  const file = await readRawBody(context.req);
  if (file.length > MAX_FILE_BYTES) {
    throw problem(413, 'request_body_too_large', 'The file is too large.');
  }
  const stated = context.query.get('row_version') ?? '';
  if (!/^\d+$/.test(stated)) throw invalidParameter('row_version');
  const signedBy = context.query.getAll('signed_by');
  requireTenantContext(access);
  const contentType = context.req.headers['content-type'] ?? '';
  sendIdempotentWith(context, [stated, signedBy, contentType, file.toString('base64')], () => {
    const application = lockApplication(context, access, Number(stated));
    if (application.status !== 'OFFERED') throw wrongState();
    if ((application.offerExpiresOn ?? '') < today(access)) {
      throw refuse('offer_expired', 'The offer ended.', 409);
    }
    requireStanding(context, access, application);
    requireSigned(access, application, signedBy);
    const needed = secure(access, application, Number(application.approvedAmount));
    if (needed.some(({ state }) => state === 'NOT_AVAILABLE')) {
      throw refuse('security_provider_missing', 'Nobody confirms this security yet.', 409);
    }
    if (needed.some(({ state }) => state !== 'MET')) {
      throw refuse('security_not_met', 'The security is too low.', 409);
    }
    keepFile(access, application, { type: 'AGREEMENT', contentType, file });
    Object.assign(application, {
      ...{ status: 'ACCEPTED', acceptedAt: new Date().toISOString() },
      ...{ acceptedBy: userOf(access), signedBy },
      rowVersion: application.rowVersion + 1,
    });
    return { status: 200, body: changed(application) };
  });
};

function requireStanding(
  context: RouteContext,
  access: AccessContext,
  application: FakeLoanApplication,
): void {
  const standing = standingOf(context, { access, member: memberOf(access, application) });
  const barred = ['SUSPENDED', 'EXITING', 'KYC_EXPIRED', 'SIGNATORIES_INSUFFICIENT'];
  if (standing.restrictions.some((code) => barred.includes(code))) {
    throw refuse('member_not_eligible', 'The member cannot borrow now.', 409);
  }
}

/** `LoanPayoutPlanner`: what paying `asked`, or all that is left, comes to today. */
function plan(
  context: RouteContext,
  access: AccessContext,
  application: FakeLoanApplication,
  asked: string | null,
) {
  if (application.status !== 'ACCEPTED' && application.status !== 'DISBURSED') throw wrongState();
  const { state } = access;
  const now = today(access);
  const { product, terms } = productOf(access, application);
  const loan = (state.loans ?? []).find(
    ({ applicationId, status }) => applicationId === application.id && status !== 'CANCELLED',
  );
  const approved = Number(application.approvedAmount);
  const paid = (loan?.payouts ?? [])
    .filter(({ returnedOn }) => returnedOn === null)
    .reduce((sum, { amount }) => sum + Number(amount), 0);
  const available = approved - paid;
  if (available <= 0) throw refuse('loan_fully_paid_out', 'Nothing is left.', 409);
  const amount = asked === null ? available : Number(asked);
  if (amount <= 0 || amount > available) {
    throw refuse('payout_amount_invalid', 'Not an amount that is left.', 422, 'amount');
  }
  if (amount < available && !terms.tranches_allowed) {
    throw refuse('tranches_not_allowed', 'It is paid out whole.', 422, 'amount');
  }
  requireStanding(context, access, application);
  if (
    !loan &&
    !appraise(access, application, approved).findings.every((f) => f.passed || f.overridable)
  ) {
    throw refuse('appraisal_failed', 'The loan no longer passes.', 409);
  }
  const position = loan && positionOf(state, loan, now);
  if (position && position.daysLate > 0) {
    throw refuse('loan_instalment_overdue', 'An instalment is overdue.', 409);
  }
  const charges = loan
    ? []
    : terms.charges
        .filter(({ timing }) => timing === 'DEDUCTED' || timing === 'CAPITALISED')
        .map((charge) => ({ charge, amount: chargeOn(approved, charge, 0.01) }));
  const of = (timing: string) =>
    charges
      .filter(({ charge }) => charge.timing === timing)
      .reduce((sum, charge) => sum + charge.amount, 0);
  const keptBack = of('DEDUCTED');
  if (amount <= keptBack) {
    throw refuse('payout_amount_invalid', 'The charges take all of it.', 422, 'amount');
  }
  const added = amount + of('CAPITALISED');
  const before = loan?.plans[loan.plan - 1] ?? [];
  const left = loan ? before.length - loan.paid : application.instalments;
  if (left <= 0) throw refuse('loan_no_instalment_left', 'No instalment is left.', 409);
  const lines = planLines(terms, (position?.owed.principal ?? 0) + added, left, now);
  return { product, terms, loan, available, amount, charges, keptBack, added, lines, now };
}

/** Why this person never pays the loan out, whatever they may do. */
function barOf(access: AccessContext, application: FakeLoanApplication) {
  const last = application.stages
    .filter(({ round, status }) => round === application.round && status === 'PASSED')
    .at(-1);
  if (last?.decisions.some(({ decided_by }) => decided_by === userOf(access))) {
    return 'APPROVED_LAST';
  }
  return isRelated(access, application) ? 'INTERESTED' : null;
}

function outlook(context: RouteContext): void {
  const { access, application } = visibleApplication(context);
  const asked = context.query.get('amount');
  if (asked !== null && !AMOUNT.test(asked)) throw invalidParameter('amount');
  const found = plan(context, access, application, asked);
  sendJson(context.res, 200, {
    currency_code: found.product.currencyCode,
    amount: money(found.amount),
    available: money(found.available),
    parts_allowed: found.terms.tranches_allowed,
    charges: found.charges.map(({ charge, amount }) => ({
      ...{ code: charge.code, name: charge.name, timing: charge.timing, role: charge.role },
      amount: money(amount),
    })),
    added_principal: money(found.added),
    clears_loan_id: null,
    cleared: '0.00',
    net: money(found.amount - found.keptBack),
    first_due_on: wireOfIso(found.lines[0]?.dueOn ?? found.now),
    instalments: found.lines.map((line) => ({
      number: line.number,
      period_from: wireOfIso(line.periodFrom),
      due_on: wireOfIso(line.dueOn),
      principal_due: line.principal,
      interest_due: line.interest,
      fees_due: line.fees,
      total_due: money(Number(line.principal) + Number(line.interest) + Number(line.fees)),
    })),
    payer_bar: barOf(access, application),
  });
}

/** The payout that the money waits in; savings need none. */
function waitingPayout(
  access: AccessContext,
  application: FakeLoanApplication,
  channel: Exclude<Channel, 'SAVINGS'>,
  amount: number,
): FakePayout {
  const payouts = (access.state.payouts ??= []);
  const payout: FakePayout = {
    ...{ id: randomUUID(), organisationId: access.organisation.id, sourceModule: 'lending' },
    ...{ memberId: application.memberId, branchId: application.branchId },
    ...{ number: `P${String(300 + payouts.length).padStart(8, '0')}`, channel },
    ...{ amount: money(amount), status: 'PENDING', batchId: null, accountId: null },
    ...{ sessionId: null, externalReference: null, failureCode: null, rowVersion: 0 },
    ...{ requestedBy: userOf(access), requestedAt: new Date().toISOString() },
    ...{ decidedBy: null, decidedAt: null, decisionReason: null },
  };
  payouts.push(payout);
  return payout;
}

const payOut = async (context: RouteContext): Promise<void> => {
  const access = requireContext(context);
  requireAuthority(access, [DISBURSE]);
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['row_version', 'channel', 'amount']);
  const channel = CHANNELS.find((each) => each === body.channel);
  const asked = stringField(body, 'amount', { required: false }) ?? null;
  if (channel === undefined || (asked !== null && !AMOUNT.test(asked))) throw invalidBody();
  requireTenantContext(access);
  sendIdempotentWith(context, raw, () => {
    const application = lockApplication(context, access, readVersionField(body), DISBURSE);
    requireBranchPermission(access, DISBURSE, application.branchId);
    if (access.claims.branchId !== application.branchId) {
      throw problem(403, 'accounting.context_mismatch', 'The branch is not the active one.');
    }
    const bar = barOf(access, application);
    if (bar === 'APPROVED_LAST') {
      throw refuse('payer_approved_loan', 'You approved this loan.', 403);
    }
    if (bar !== null) throw refuse('payer_is_interested', 'You are related to them.', 403);
    const found = plan(context, access, application, asked);
    const { state } = access;
    const savings = state.depositAccounts?.find(
      ({ memberId, name, status }) =>
        memberId === application.memberId && name !== null && status === 'OPEN',
    );
    if (channel === 'SAVINGS' && !savings) {
      throw refuse('savings_unavailable', 'No savings account takes it.', 409);
    }
    const loans = (state.loans ??= []);
    const loan: FakeLoan = found.loan ?? {
      ...{ id: randomUUID(), organisationId: access.organisation.id },
      loanNumber: `L-${String(500 + loans.length).padStart(6, '0')}`,
      ...{ memberId: application.memberId, branchId: application.branchId },
      ...{ applicationId: application.id, productId: application.productId },
      ...{ versionId: application.versionId, annualRate: found.terms.interest.annual_rate },
      ...{ lent: application.approvedAmount ?? '0.00', replacesLoanId: null, status: 'ACTIVE' },
      ...{ paidOutOn: found.now, closedOn: null, plan: 0, plans: [], paid: 0, payouts: [] },
    };
    if (!found.loan) loans.push(loan);
    // The instalments that were paid stay at the start of every plan.
    const settled = (loan.plans[loan.plan - 1] ?? []).slice(0, loan.paid);
    loan.plans.push([
      ...settled,
      ...found.lines.map((line) => ({ ...line, number: line.number + settled.length })),
    ]);
    loan.plan = loan.plans.length;
    (state.loanMovements ??= []).push({
      ...{ id: randomUUID(), loanId: loan.id, type: 'DISBURSEMENT', valueDate: found.now },
      parts: { principal: money(found.added), interest: '0.00', fees: '0.00', penalty: '0.00' },
      ...{ paidFrom: null, reversesMovementId: null },
    });
    const net = found.amount - found.keptBack;
    const payout = channel === 'SAVINGS' ? null : waitingPayout(access, application, channel, net);
    const disbursement = {
      ...{ id: randomUUID(), amount: money(found.amount), keptBack: money(found.keptBack) },
      ...{ cleared: '0.00', channel, payoutId: payout?.id ?? null, returnedOn: null },
      depositAccountId: channel === 'SAVINGS' ? (savings?.id ?? null) : null,
      ...{ paidBy: userOf(access), createdAt: new Date().toISOString() },
    };
    loan.payouts.push(disbursement);
    application.status = 'DISBURSED';
    application.rowVersion += 1;
    return {
      status: 201,
      body: {
        loan_application_id: application.id,
        status: application.status,
        row_version: application.rowVersion,
        loan_id: loan.id,
        disbursement: { id: disbursement.id, net_amount: money(net), channel },
      },
    };
  });
};

export const loanPayoutRoutes: Route[] = [
  route('GET', `${APPLICATION}/offer`, offer),
  route('POST', `${APPLICATION}/acceptance`, accept),
  route('GET', `${APPLICATION}/payout-outlook`, outlook),
  route('POST', `${APPLICATION}/payouts`, payOut),
];
