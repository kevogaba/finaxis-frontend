import { randomUUID } from 'node:crypto';
import {
  branchVisibility,
  canSee,
  mutationVisibility,
  requireAuthority,
  requireBranchPermission,
  requireContext,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { viewsRequiredBy } from '../catalogue.mts';
import {
  objectBody,
  pageOf,
  problem,
  readBody,
  readRawBody,
  readVersionField,
  reasonField,
  sendJson,
  stringField,
  UUID,
} from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { wireOfIso } from '../ledger.mts';
import { fakeQuote } from '../loan-quote.mts';
import type { FakeLoanTerms } from '../loan-terms.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeLoan, FakeLoanApplication, FakeLoanStage, FakeMember } from '../state.mts';
import { limitFor } from './authority-limits.mts';
import { notFound, refuse, today } from './loan-products.mts';
import { positionOf } from './loans.mts';
import { standingOf } from './member-kyc.mts';
import { FILE_STARTS, invalidBody, invalidParameter, sendFile } from './members.mts';
import { forbidden } from './share-accounts.mts';

/**
 * Applications for loans up to their review (platform #608, `LoanApplicationController` and its
 * neighbours). Who may decide is judged as `LoanDecisionDesk` does for the list of what waits.
 */

const APPLICATIONS = '/api/v1/loan-applications';
export const APPLICATION = `${APPLICATIONS}/:application_id`;
export const CAPTURE = 'loan_application.capture';
const FINANCES = 'loan_finances.view';
const STATUSES: readonly string[] = [
  ...['DRAFT', 'SUBMITTED', 'IN_REVIEW', 'APPROVED', 'OFFERED'],
  ...['ACCEPTED', 'DISBURSED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'],
];
/** What a person needs to decide at each step. */
const STAGE_CODES: Record<FakeLoanStage['type'], string> = {
  EMPLOYER_CONFIRMATION: 'loan.appraise',
  APPRAISAL: 'loan.appraise',
  SECURITY_CONFIRMATION: 'loan.appraise',
  RECOMMENDATION: 'loan.recommend',
  APPROVAL: 'loan.approve',
  COMMITTEE: 'loan.committee_approve',
  BOARD: 'loan.board_approve',
};
const DECIDE_WITHIN_DAYS = 14;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 20;
const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const DRAFT_PAPERS = ['APPLICATION_FORM', 'PROOF_OF_INCOME', 'OTHER'];
const REVIEW_PAPERS = ['EMPLOYER_CONFIRMATION', 'MINUTE'];

export const userOf = (access: AccessContext) => access.claims.userId;
const openStageOf = ({ status, stages, round }: FakeLoanApplication) =>
  status === 'IN_REVIEW'
    ? stages.find((stage) => stage.round === round && stage.status === 'OPEN')
    : undefined;
export const addDays = (iso: string, days: number) =>
  new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);
const day = (iso: string | null) => (iso === null ? null : wireOfIso(iso));

export function productOf({ state }: AccessContext, application: FakeLoanApplication) {
  const product = state.loanProducts?.find(({ id }) => id === application.productId);
  const version = state.loanProductVersions?.find(({ id }) => id === application.versionId);
  if (!product || !version) throw new Error(`No product of application ${application.number}`);
  if (!reschedules(application.kind)) return { product, terms: version.terms };
  const loan = state.loans?.find(({ id }) => id === application.changesLoanId);
  return { product, terms: termsToReschedule(version.terms, loan, Number(application.amount)) };
}

/** Whether a kind gives a running loan other payments instead of paying money out. */
export const reschedules = (kind: FakeLoanApplication['kind']) =>
  kind === 'RESCHEDULE' || kind === 'RESTRUCTURE';

/** `LoanTerms.forNewSchedule`: the loan keeps its rate, and only what each payment costs is left. */
function termsToReschedule(
  terms: FakeLoanTerms,
  loan: FakeLoan | undefined,
  amount: number,
): FakeLoanTerms {
  return {
    ...terms,
    amount_min: String(Math.min(Number(terms.amount_min), amount)),
    amount_max: String(Math.max(Number(terms.amount_max), amount)),
    interest: { ...terms.interest, annual_rate: loan?.annualRate ?? terms.interest.annual_rate },
    repayment: { ...terms.repayment, instalments_min: 1, principal_grace: 0, interest_grace: 0 },
    appraisal: {
      ...terms.appraisal,
      route: terms.appraisal.route.filter((type) => type !== 'SECURITY_CONFIRMATION'),
    },
    security: [],
    charges: terms.charges.filter(({ timing }) => timing === 'PERIODIC'),
  };
}

/** `LoanChangeChecks.requireRunning`, and that nothing else is asked about the loan. */
export function runningLoan(
  { state }: AccessContext,
  loanId: string | null,
  memberId: string,
): FakeLoan {
  const loan = state.loans?.find((row) => row.id === loanId && row.memberId === memberId);
  if (!loan) throw refuse('changed_loan_invalid', 'No such loan.', 422, 'changes_loan_id');
  if (loan.status !== 'ACTIVE') throw refuse('changed_loan_not_running', 'It is over.', 409);
  return loan;
}

/** `LoanChangeChecks.termsFor`: a new schedule keeps the loan's own rules. */
function versionFor(
  access: AccessContext,
  kind: FakeLoanApplication['kind'],
  loan: FakeLoan | null,
  productId: string,
) {
  if (loan && kind !== 'REFINANCE' && loan.productId !== productId) {
    throw refuse('changed_loan_invalid', 'Another product.', 422, 'loan_product_id');
  }
  const own = access.state.loanProductVersions?.find(({ id }) => id === loan?.versionId);
  if (own && reschedules(kind)) return own;
  const version = versionInForce(access, productId, today(access));
  if (loan && !version.terms.top_up_allowed) {
    throw refuse('top_up_not_allowed', 'It pays no earlier loan off.', 409);
  }
  return version;
}

/** `LoanChangeChecks.requireCovered`: the amount reaches what the change has to carry today. */
export function requireCovered(
  access: AccessContext,
  { kind, changesLoanId, memberId, amount, approvedAmount }: FakeLoanApplication,
): void {
  if (changesLoanId === null) return;
  const loan = runningLoan(access, changesLoanId, memberId);
  const { owed, interestDue } = positionOf(access.state, loan, today(access));
  const arrears = kind === 'RESTRUCTURE' ? interestDue + owed.fees + owed.penalty : 0;
  if (Number(approvedAmount ?? amount) < Number((owed.principal + arrears).toFixed(2))) {
    throw refuse('amount_below_what_is_owed', 'More is owed.', 409);
  }
}

function wire(access: AccessContext, application: FakeLoanApplication) {
  const { product } = productOf(access, application);
  return {
    id: application.id,
    application_number: application.number,
    kind: application.kind,
    changes_loan_id: application.changesLoanId,
    member_id: application.memberId,
    branch_id: application.branchId,
    loan_product_id: application.productId,
    loan_product_name: product.name,
    loan_product_version_id: application.versionId,
    currency_code: product.currencyCode,
    requested_amount: application.amount,
    instalments: application.instalments,
    purpose: application.purpose,
    economic_sector: application.sector,
    insider_declared: application.insider,
    credit_consent: application.consent,
    status: application.status,
    status_reason: application.statusReason,
    round: application.round,
    flags: application.flags,
    captured_by: application.capturedBy,
    captured_at: application.capturedAt,
    submitted_by: application.submittedBy,
    submitted_on: day(application.submittedOn),
    decide_by: day(application.decideBy),
    approved_amount: application.approvedAmount,
    decided_on: day(application.decidedOn),
    refusal_code: application.refusalCode,
    offer_expires_on: day(application.offerExpiresOn),
    acceptance_method: application.acceptedAt === null ? null : 'SIGNED_AGREEMENT',
    accepted_at: application.acceptedAt,
    acceptance_recorded_by: application.acceptedBy ?? null,
    signed_by_member_ids: application.signedBy ?? [],
    row_version: application.rowVersion,
  };
}

export const changed = ({ id, status, rowVersion }: FakeLoanApplication) => ({
  id,
  status,
  row_version: rowVersion,
});

/** Whether the caller could decide on it now. A limit on the amount is not modelled. */
function waitsFor(access: AccessContext, application: FakeLoanApplication): boolean {
  const stage = openStageOf(application);
  if (!stage) return false;
  const me = userOf(access);
  const tookPart =
    application.capturedBy === me ||
    application.submittedBy === me ||
    application.stages.some(
      ({ round, decisions }) =>
        round === application.round && decisions.some(({ decided_by }) => decided_by === me),
    );
  if (tookPart) return false;
  return [STAGE_CODES[stage.type], ...viewsRequiredBy(STAGE_CODES[stage.type])].every((code) =>
    canSee(branchVisibility(access, code), application.branchId),
  );
}

function reader(context: RouteContext) {
  const access = requireContext(context);
  requireTenantContext(access);
  const visibility = branchVisibility(access, 'loan.view');
  if (visibility !== 'all' && visibility.size === 0) {
    throw problem(403, 'forbidden', 'Missing permission: loan.view.');
  }
  const applications = (context.state.loanApplications ?? []).filter(
    (row) => row.organisationId === access.organisation.id && canSee(visibility, row.branchId),
  );
  return { access, visibility, applications };
}

export function visibleApplication(context: RouteContext) {
  const { access, visibility, applications } = reader(context);
  const id = context.params.application_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('application_id');
  const application = applications.find((row) => row.id === id);
  if (application) return { access, application };
  throw visibility === 'all' ? notFound() : forbidden();
}

function list(context: RouteContext): void {
  const { access, visibility, applications } = reader(context);
  const { query } = context;
  const [status, stage] = [query.get('status'), query.get('open_stage')];
  const ids = ['member_id', 'branch_id'].map((name) => {
    const value = query.get(name);
    if (value !== null && !UUID.test(value)) throw invalidParameter(name);
    return value;
  });
  const [overdue, mine] = ['overdue', 'waiting_for_me'].map((name) => {
    const value = query.get(name) ?? 'false';
    if (value !== 'true' && value !== 'false') throw invalidParameter(name);
    return value === 'true';
  });
  if (status !== null && !STATUSES.includes(status)) throw invalidParameter('status');
  if (stage !== null && !Object.hasOwn(STAGE_CODES, stage)) throw invalidParameter('open_stage');
  const [memberId, branchId] = ids;
  if (branchId && !canSee(visibility, branchId)) throw forbidden();
  const now = today(access);
  const rows = applications
    .filter((row) => status === null || row.status === status)
    .filter((row) => !memberId || row.memberId === memberId)
    .filter((row) => !branchId || row.branchId === branchId)
    .filter((row) => stage === null || openStageOf(row)?.type === stage)
    .filter(
      (row) =>
        !overdue || (row.status === 'IN_REVIEW' && row.decideBy !== null && row.decideBy < now),
    )
    .filter((row) => !mine || waitsFor(access, row))
    .sort((a, b) =>
      mine ? String(a.decideBy).localeCompare(String(b.decideBy)) : b.number - a.number,
    );
  sendJson(
    context.res,
    200,
    pageOf(
      rows.map((row) => wire(access, row)),
      query,
    ),
  );
}

function detail(context: RouteContext): void {
  const { access, application } = visibleApplication(context);
  sendJson(context.res, 200, {
    application: wire(access, application),
    stages: application.stages.map((stage) => ({
      id: stage.id,
      round: stage.round,
      sequence: stage.sequence,
      stage_type: stage.type,
      quorum: stage.quorum,
      status: stage.status,
      opened_at: stage.openedAt,
      closed_at: stage.closedAt,
      decisions: stage.decisions,
    })),
  });
}

/** What an applicant earns and owes: for a holder of the code at the branch, and a draft's author. */
const seesFinances = (access: AccessContext, application: FakeLoanApplication) =>
  (application.status === 'DRAFT' && application.capturedBy === userOf(access)) ||
  canSee(branchVisibility(access, FINANCES), application.branchId);

function sighted(context: RouteContext) {
  const seen = visibleApplication(context);
  if (!seesFinances(seen.access, seen.application)) {
    throw problem(403, 'forbidden', `Missing permission: ${FINANCES}.`);
  }
  return seen;
}

const NOTHING_STATED: NonNullable<FakeLoanApplication['finances']> = {
  marital_status: null,
  dependants: null,
  monthly_income: null,
  monthly_deductions: null,
  monthly_expenses: null,
  assets_value: null,
  other_loans: null,
};

function finances(context: RouteContext): void {
  const { access, application } = sighted(context);
  sendJson(context.res, 200, {
    currency_code: productOf(access, application).product.currencyCode,
    ...(application.finances ?? NOTHING_STATED),
  });
}

const money = (value: unknown): string | null => {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !AMOUNT.test(value)) throw invalidBody();
  return Number(value).toFixed(2);
};
const flag = (value: unknown): boolean | null => {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'boolean') throw invalidBody();
  return value;
};

function statedFinances(value: unknown): FakeLoanApplication['finances'] {
  const body = objectBody(value, Object.keys(NOTHING_STATED));
  const { dependants, other_loans: others } = body;
  if (dependants !== undefined && dependants !== null) {
    if (typeof dependants !== 'number' || dependants < 0 || dependants > 99) throw invalidBody();
  }
  if (others !== undefined && others !== null && (!Array.isArray(others) || others.length > 50)) {
    throw invalidBody();
  }
  return {
    marital_status: stringField(body, 'marital_status', { required: false }) ?? null,
    dependants: typeof dependants === 'number' ? dependants : null,
    monthly_income: money(body.monthly_income),
    monthly_deductions: money(body.monthly_deductions),
    monthly_expenses: money(body.monthly_expenses),
    assets_value: money(body.assets_value),
    other_loans: Array.isArray(others)
      ? others.map((each) => {
          const loan = objectBody(each, ['lender', 'outstanding', 'monthly_instalment']);
          return {
            lender: stringField(loan, 'lender', { required: true }) ?? '',
            outstanding: money(loan.outstanding) ?? '0.00',
            monthly_instalment: money(loan.monthly_instalment) ?? '0.00',
          };
        })
      : null,
  };
}

const ANSWERS = [
  ...['amount', 'instalments', 'purpose', 'economic_sector'],
  ...['insider_declared', 'credit_consent', 'finances'],
];

/** What the applicant answered. Finances that are left out stay as they were. */
function statedAnswers(value: unknown) {
  const body = objectBody(value, ANSWERS);
  const amount = money(body.amount);
  const { instalments } = body;
  if (amount === null || typeof instalments !== 'number' || !Number.isInteger(instalments)) {
    throw invalidBody();
  }
  const purpose = stringField(body, 'purpose', { required: false }) ?? null;
  const sector = stringField(body, 'economic_sector', { required: false }) ?? null;
  if (purpose !== null && purpose.length > 500) throw invalidBody();
  if (sector !== null && !/^[A-Z][A-Z0-9_]{0,59}$/.test(sector)) throw invalidBody();
  return {
    answers: {
      amount,
      instalments,
      purpose,
      sector,
      insider: flag(body.insider_declared),
      consent: flag(body.credit_consent),
    },
    finances:
      body.finances === undefined || body.finances === null
        ? undefined
        : statedFinances(body.finances),
  };
}

function requireSound(
  terms: FakeLoanTerms,
  { amount, instalments }: Pick<FakeLoanApplication, 'amount' | 'instalments'>,
): void {
  const { instalments_min: fewest, instalments_max: most } = terms.repayment;
  const invalid = (field: string) =>
    refuse('application_invalid', 'The product has no such loan.', 422, field);
  if (Number(amount) < Number(terms.amount_min) || Number(amount) > Number(terms.amount_max)) {
    throw invalid('amount');
  }
  if (instalments < fewest || instalments > most) throw invalid('instalments');
}

const soundTerms = (
  terms: FakeLoanTerms,
  kind: FakeLoanApplication['kind'],
  loan: FakeLoan | null,
  amount: string,
) => (loan && reschedules(kind) ? termsToReschedule(terms, loan, Number(amount)) : terms);

function versionInForce({ state }: AccessContext, productId: string, on: string) {
  const version = state.loanProductVersions?.find(
    (row) =>
      row.productId === productId &&
      ['APPROVED', 'SUPERSEDED'].includes(row.decision.status) &&
      row.effectiveFrom <= on &&
      (row.effectiveTo === null || row.effectiveTo >= on),
  );
  if (!version) throw refuse('product_not_in_force', 'The product has no terms in force.');
  return version;
}

const KINDS = ['NEW', 'TOP_UP', 'REFINANCE', 'RESCHEDULE', 'RESTRUCTURE'] as const;
const OPEN = ['DRAFT', 'IN_REVIEW', 'OFFERED', 'ACCEPTED'];

const start = async (context: RouteContext): Promise<void> => {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  const raw = await readBody(context.req);
  const body = objectBody(raw, [
    ...['member_id', 'loan_product_id', 'answers', 'kind', 'changes_loan_id'],
  ]);
  const memberId = stringField(body, 'member_id', { required: true }) ?? '';
  const productId = stringField(body, 'loan_product_id', { required: true }) ?? '';
  const loanId = stringField(body, 'changes_loan_id', { required: false }) ?? null;
  const kind = KINDS.find((each) => each === (body.kind ?? 'NEW'));
  if (kind === undefined) throw invalidBody();
  const stated = statedAnswers(body.answers);
  requireTenantContext(access);
  const member = (access.state.members ?? []).find(
    (row) => row.id === memberId && row.organisationId === access.organisation.id,
  );
  requireBranchPermission(access, CAPTURE, member?.homeBranchId ?? '');
  if (!member) throw forbidden();
  sendIdempotentWith(context, raw, () => {
    const product = access.state.loanProducts?.find(({ id }) => id === productId);
    if (!product) throw refuse('product_not_found', 'There is no such product.');
    const rows = access.state.loanApplications ?? [];
    if ((kind === 'NEW') !== (loanId === null)) {
      throw refuse('changed_loan_invalid', 'Name the loan.', 422, 'changes_loan_id');
    }
    const loan = kind === 'NEW' ? null : runningLoan(access, loanId, memberId);
    const version = versionFor(access, kind, loan, productId);
    requireSound(soundTerms(version.terms, kind, loan, stated.answers.amount), stated.answers);
    if (loan && rows.some((row) => row.changesLoanId === loan.id && OPEN.includes(row.status))) {
      throw refuse('loan_change_pending', 'Another change of the loan waits.', 409);
    }
    const application: FakeLoanApplication = {
      id: randomUUID(),
      organisationId: access.organisation.id,
      number: Math.max(0, ...rows.map(({ number }) => number)) + 1,
      kind,
      changesLoanId: loanId,
      memberId,
      branchId: member.homeBranchId,
      productId,
      versionId: version.id,
      ...stated.answers,
      finances: stated.finances ?? null,
      status: 'DRAFT',
      statusReason: null,
      round: 0,
      flags: [],
      capturedBy: userOf(access),
      capturedAt: new Date().toISOString(),
      submittedBy: null,
      submittedOn: null,
      decideBy: null,
      approvedAmount: null,
      decidedOn: null,
      refusalCode: null,
      offerExpiresOn: null,
      acceptedAt: null,
      stages: [],
      documents: [],
      rowVersion: 0,
    };
    access.state.loanApplications = [...rows, application];
    return { status: 201, body: changed(application) };
  });
};

/** The application under its lock, for somebody who does `code` at its branch. */
export function lockApplication(
  context: RouteContext,
  access: AccessContext,
  rowVersion: number | null,
  code: string = CAPTURE,
) {
  const visibility = mutationVisibility(access, code);
  const application = (access.state.loanApplications ?? []).find(
    (row) =>
      row.id === context.params.application_id && row.organisationId === access.organisation.id,
  );
  if (!application || !canSee(visibility, application.branchId)) {
    throw visibility === 'all' ? notFound() : forbidden();
  }
  if (application.rowVersion !== rowVersion) {
    throw refuse('application_stale', 'The application changed.', 409);
  }
  return application;
}
export const wrongState = () => refuse('application_wrong_state', 'Not in this state.', 409);

function requireOwnDraft(access: AccessContext, application: FakeLoanApplication): void {
  if (application.status !== 'DRAFT') throw wrongState();
  if (application.capturedBy !== userOf(access)) {
    throw refuse('application_not_captor', 'Only who captured it may do this.', 403);
  }
}

const act =
  (
    keys: readonly string[],
    change: (
      access: AccessContext,
      application: FakeLoanApplication,
      body: Record<string, unknown>,
      context: RouteContext,
    ) => void,
  ) =>
  async (context: RouteContext): Promise<void> => {
    const access = requireContext(context);
    requireAuthority(access, [CAPTURE]);
    const raw = await readBody(context.req);
    const body = objectBody(raw, ['row_version', ...keys]);
    requireTenantContext(access);
    sendIdempotentWith(context, raw, () => {
      const application = lockApplication(context, access, readVersionField(body));
      change(access, application, body, context);
      application.rowVersion += 1;
      return { status: 200, body: changed(application) };
    });
  };

const amend = act(['answers'], (access, application, body) => {
  const stated = statedAnswers(body.answers);
  requireOwnDraft(access, application);
  const { kind, changesLoanId, memberId } = application;
  const loan = kind === 'NEW' ? null : runningLoan(access, changesLoanId, memberId);
  const version = versionFor(access, kind, loan, application.productId);
  requireSound(soundTerms(version.terms, kind, loan, stated.answers.amount), stated.answers);
  Object.assign(application, stated.answers, { versionId: version.id });
  if (stated.finances !== undefined) application.finances = stated.finances;
});

/** The product's own steps, then the approval rule's for the amount and for whoever asks. */
function routeOf(
  access: AccessContext,
  application: FakeLoanApplication,
  now: string,
): FakeLoanStage[] {
  const { terms } = productOf(access, application);
  const policy = access.state.loanPolicies?.find(
    ({ id, decision }) => id === terms.approval_policy_id && decision.status === 'APPROVED',
  );
  if (!policy) throw refuse('policy_not_in_force', 'The approval policy is not in force.');
  const amount = Number(application.amount);
  const steps: Pick<FakeLoanStage, 'type' | 'quorum'>[] = [
    ...terms.appraisal.route.map((type) => ({ type, quorum: 1 })),
    ...policy.stages
      .filter(({ band_from: from, band_to: to, flags }) => {
        const inBand = amount > Number(from) && (to === null || amount <= Number(to));
        const flagged =
          flags.length === 0 || flags.some((each) => application.flags.includes(each));
        return inBand && flagged;
      })
      .map(({ stage_type: type, quorum }) => ({ type, quorum })),
  ];
  return steps.map((step, index) => ({
    ...step,
    id: randomUUID(),
    round: application.round,
    sequence: index + 1,
    status: index === 0 ? ('OPEN' as const) : ('WAITING' as const),
    openedAt: index === 0 ? now : null,
    closedAt: null,
    decisions: [],
  }));
}

export const memberOf = (
  { state }: AccessContext,
  application: FakeLoanApplication,
): FakeMember => {
  const member = state.members?.find(({ id }) => id === application.memberId);
  if (!member) throw new Error(`No member of application ${application.number}`);
  return member;
};

const submit = act([], (access, application, _body, context) => {
  if (application.status !== 'DRAFT') throw wrongState();
  const incomplete = (field: string) =>
    refuse('application_incomplete', 'Something is missing.', 422, field);
  const standing = standingOf(context, { access, member: memberOf(access, application) });
  const barred = ['SUSPENDED', 'EXITING', 'KYC_EXPIRED', 'SIGNATORIES_INSUFFICIENT'];
  if (standing.restrictions.some((code) => barred.includes(code))) {
    throw refuse('member_not_eligible', 'The member cannot borrow now.', 409);
  }
  if (application.insider === null) throw incomplete('insider_declared');
  if (application.consent !== true) throw incomplete('credit_consent');
  requireCovered(access, application);
  const now = new Date().toISOString();
  application.round += 1;
  const ofKind = application.kind === 'TOP_UP' ? 'TOP_UP' : 'RESTRUCTURE';
  application.flags = [
    ...(application.insider ? ['INSIDER'] : []),
    ...(application.kind === 'NEW' ? [] : [ofKind]),
  ];
  application.stages.push(...routeOf(access, application, now));
  application.status = 'IN_REVIEW';
  application.statusReason = null;
  application.submittedBy = userOf(access);
  application.submittedOn = today(access);
  application.decideBy = addDays(today(access), DECIDE_WITHIN_DAYS);
});

const withdraw = act(['reason'], (_access, application, body) => {
  const reason = reasonField(body, true);
  if (!['DRAFT', 'IN_REVIEW', 'OFFERED', 'ACCEPTED'].includes(application.status)) {
    throw wrongState();
  }
  application.status = 'WITHDRAWN';
  application.statusReason = reason;
  for (const stage of application.stages) {
    if (stage.status === 'OPEN' || stage.status === 'WAITING') stage.status = 'SKIPPED';
  }
});

function documents(context: RouteContext): void {
  const { access, application } = visibleApplication(context);
  sendJson(context.res, 200, {
    row_version: application.rowVersion,
    may_open: seesFinances(access, application),
    documents: application.documents.map((document) => ({
      id: document.id,
      document_type: document.type,
      content_type: document.contentType,
      size_bytes: Buffer.from(document.content, 'base64').length,
      added_by: document.addedBy,
      added_at: document.addedAt,
    })),
  });
}

/** Keeps one file with the application, if it is what it says it is. */
export function keepFile(
  access: AccessContext,
  application: FakeLoanApplication,
  { type, contentType, file }: { type: string; contentType: string; file: Buffer },
) {
  const start = FILE_STARTS[contentType];
  if (!start) throw problem(422, 'document_store.type_not_allowed', 'Not accepted.');
  if (start.some((byte, index) => file[index] !== byte)) {
    throw problem(422, 'document_store.content_mismatch', 'Not accepted.');
  }
  const document = {
    ...{ id: randomUUID(), type, contentType, content: file.toString('base64') },
    ...{ addedBy: userOf(access), addedAt: new Date().toISOString() },
  };
  application.documents.push(document);
  return document;
}

const upload = async (context: RouteContext): Promise<void> => {
  const access = requireContext(context);
  requireAuthority(access, [CAPTURE]);
  const file = await readRawBody(context.req);
  if (file.length > MAX_FILE_BYTES) {
    throw problem(413, 'request_body_too_large', 'The file is too large.');
  }
  const type = context.params.document_type ?? '';
  const stated = context.query.get('row_version') ?? '';
  if (![...DRAFT_PAPERS, ...REVIEW_PAPERS, 'AGREEMENT'].includes(type)) {
    throw invalidParameter('document_type');
  }
  if (!/^\d+$/.test(stated)) throw invalidParameter('row_version');
  requireTenantContext(access);
  const contentType = context.req.headers['content-type'] ?? '';
  const content = file.toString('base64');
  sendIdempotentWith(context, [stated, contentType, content], () => {
    const application = lockApplication(context, access, Number(stated));
    if (DRAFT_PAPERS.includes(type)) requireOwnDraft(access, application);
    else if (!REVIEW_PAPERS.includes(type)) {
      throw refuse('document_type_not_allowed', 'This file comes with its own act.');
    } else if (application.status !== 'IN_REVIEW') throw wrongState();
    if (application.documents.length >= MAX_FILES) {
      throw refuse('document_limit_reached', 'There are too many files.', 409);
    }
    const document = keepFile(access, application, { type, contentType, file });
    application.rowVersion += 1;
    return {
      status: 201,
      body: { ...changed(application), document_id: document.id },
    };
  });
};

const removeDocument = act([], (access, application, _body, { params }) => {
  requireOwnDraft(access, application);
  const at = application.documents.findIndex(({ id }) => id === params.document_id);
  if (at === -1) throw notFound();
  application.documents.splice(at, 1);
});

function content(context: RouteContext): void {
  const { application } = sighted(context);
  const document = application.documents.find(({ id }) => id === context.params.document_id);
  if (!document) throw notFound();
  sendFile(context, document);
}

/** What a member has saved for good and owns in shares, the same for everybody here. */
const DEPOSITS = 60_000;
const SHARES = 20_000;
const CORE_CAPITAL = 84_000_000;
const SINGLE_BORROWER_PERCENT = 10;

/** `LoanAppraiser`, with the figures above and the loans the member really has. */
export function appraise(access: AccessContext, application: FakeLoanApplication, amount: number) {
  const { state } = access;
  const { product, terms } = productOf(access, application);
  const now = today(access);
  const quote = fakeQuote(terms, amount, application.instalments, now, 2);
  if (quote === null) throw refuse('application_invalid', 'No such loan.', 422, 'amount');
  const running = (state.loans ?? []).filter(
    (loan) => loan.memberId === application.memberId && loan.status === 'ACTIVE',
  );
  const loans = running.filter(({ id }) => id !== application.changesLoanId);
  const owed = loans.reduce((sum, loan) => sum + positionOf(state, loan, now).owed.principal, 0);
  const each = (loan: (typeof loans)[number]) => loan.plans[loan.plan - 1]?.[loan.paid];
  const paying = loans.reduce((sum, loan) => {
    const line = each(loan);
    return sum + (line ? Number(line.principal) + Number(line.interest) + Number(line.fees) : 0);
  }, 0);
  const first = quote.lines[0];
  const instalment = first ? first.principal + first.interest + first.charges : 0;
  const stated = application.finances ?? NOTHING_STATED;
  const income = stated.monthly_income === null ? null : Number(stated.monthly_income);
  const deductions = Number(stated.monthly_deductions ?? 0);
  const others = (stated.other_loans ?? []).reduce(
    (sum, loan) => sum + Number(loan.monthly_instalment),
    0,
  );
  const admitted = memberOf(access, application).admittedOn ?? '2021-03-01';
  const months = Math.floor((Date.parse(now) - Date.parse(admitted)) / (30.44 * 86_400_000));
  // A loan that another one clears still counts here; one that only gets new payments doesn't.
  const sameLoan = application.kind === 'RESCHEDULE' || application.kind === 'RESTRUCTURE';
  const inDefault = (sameLoan ? loans : running).some(
    (loan) => positionOf(state, loan, now).daysLate > 0,
  );
  const ofProduct = loans.filter(({ productId }) => productId === application.productId).length;
  const passes: Record<string, (limit: number) => boolean> = {
    DEPOSIT_MULTIPLE: (limit) => owed + amount <= limit * DEPOSITS,
    NET_PAY: (limit) =>
      income !== null &&
      income - deductions - others - paying - instalment >= (income * limit) / 100,
    TENURE: (limit) => months >= limit,
    SHARES: (limit) => limit <= SHARES,
    EXISTING_LOANS: (limit) => ofProduct < limit,
  };
  const findings = [
    ...terms.appraisal.rules.map(({ type, limit }) => ({
      rule: type,
      limit: limit,
      source: 'PRODUCT',
      passed: passes[type]?.(Number(limit)) ?? false,
      overridable: true,
    })),
    {
      rule: 'SINGLE_BORROWER',
      limit: String(SINGLE_BORROWER_PERCENT),
      source: 'LAW',
      passed: owed + amount <= (CORE_CAPITAL * SINGLE_BORROWER_PERCENT) / 100,
      overridable: false,
    },
    { rule: 'IN_DEFAULT', limit: null, source: 'LAW', passed: !inDefault, overridable: false },
  ];
  return {
    provisional: true,
    appraised_on: wireOfIso(now),
    appraised_by: null as string | null,
    bylaw_version_id: randomUUID(),
    regulatory_pack_version_id: randomUUID(),
    currency_code: product.currencyCode,
    passed: findings.every(({ passed }) => passed),
    findings,
    figures: {
      monthly_income: income === null ? null : income.toFixed(2),
      monthly_deductions: deductions.toFixed(2),
      other_instalments: others.toFixed(2),
      deposits: DEPOSITS.toFixed(2),
      share_capital: SHARES.toFixed(2),
      membership_months: months,
      outstanding_loans: owed.toFixed(2),
      loan_instalments: paying.toFixed(2),
      loans_of_product: ofProduct,
      in_default: inDefault,
      core_capital: CORE_CAPITAL.toFixed(2),
    },
    principal: amount.toFixed(2),
    monthly_instalment: instalment.toFixed(2),
  };
}

function appraisal(context: RouteContext): void {
  const { access, application } = sighted(context);
  const asked = context.query.get('amount');
  if (asked !== null && !AMOUNT.test(asked)) throw invalidParameter('amount');
  if (!['DRAFT', 'IN_REVIEW'].includes(application.status)) throw wrongState();
  const checked = application.stages.find(
    ({ round, type, status }) =>
      round === application.round && type === 'APPRAISAL' && status === 'PASSED',
  );
  // Once checked, what was stored is for the amount agreed to then.
  const stored = checked === undefined ? null : application.approvedAmount;
  const found = appraise(access, application, Number(asked ?? stored ?? application.amount));
  sendJson(context.res, 200, {
    ...found,
    provisional: checked === undefined,
    appraised_by: checked?.decisions[0]?.decided_by ?? null,
  });
}

/** `LoanSecurityChecks`: only deposits have a provider so far. */
export function secure(access: AccessContext, application: FakeLoanApplication, amount: number) {
  return productOf(access, application).terms.security.map(({ kind, cover_percent }) => {
    const enough = (amount * Number(cover_percent)) / 100 <= DEPOSITS;
    const state = kind !== 'DEPOSITS' ? 'NOT_AVAILABLE' : enough ? 'MET' : 'NOT_MET';
    return { kind, cover_percent, state, reasons: state === 'NOT_MET' ? ['DEPOSITS_TOO_LOW'] : [] };
  });
}

function security(context: RouteContext): void {
  const { access, application } = visibleApplication(context);
  const kinds = secure(access, application, Number(application.amount));
  sendJson(context.res, 200, {
    met: kinds.every(({ state }) => state === 'MET'),
    security: kinds,
  });
}

/** What a yes is called at each step; the others are `APPROVE`. */
const YES: Partial<Record<FakeLoanStage['type'], string>> = {
  EMPLOYER_CONFIRMATION: 'CONFIRM',
  APPRAISAL: 'CONFIRM',
  SECURITY_CONFIRMATION: 'CONFIRM',
  RECOMMENDATION: 'RECOMMEND',
};
const REFUSALS: readonly string[] = [
  ...['INCOME_TOO_LOW', 'DEPOSITS_TOO_LOW', 'SHARES_TOO_LOW', 'MEMBERSHIP_TOO_SHORT'],
  ...['TOO_MUCH_DEBT', 'REPAYMENT_HISTORY', 'SECURITY_INSUFFICIENT', 'INFORMATION_NOT_PROVEN'],
  ...['PURPOSE_NOT_FINANCED', 'FUNDS_NOT_AVAILABLE', 'OTHER'],
];
const DECISION = [
  ...['row_version', 'outcome', 'amount', 'no_interest_declared'],
  ...['overridden_rules', 'reason', 'refusal_code'],
];

/** Whether the insider register joins the caller to the applicant. */
export const isRelated = (access: AccessContext, application: FakeLoanApplication): boolean =>
  access.state.loanInsiders?.some(
    ({ userId, memberId, relatedToMemberId, decision }) =>
      userId === userOf(access) &&
      decision.status === 'APPROVED' &&
      [memberId, relatedToMemberId].includes(application.memberId),
  ) ?? false;

/** `LoanDecisionAuthority`: who never decides, whatever they may do. */
function requireMayDecide(access: AccessContext, application: FakeLoanApplication): void {
  const me = userOf(access);
  const tookPart =
    application.capturedBy === me ||
    application.submittedBy === me ||
    application.stages.some(
      ({ round, decisions }) =>
        round === application.round && decisions.some(({ decided_by }) => decided_by === me),
    );
  if (tookPart) throw refuse('decider_took_part', 'You took part already.', 403);
  if (isRelated(access, application))
    throw refuse('decider_is_interested', 'You are related to the applicant.', 403);
}

/** The step of the approval rule that `stage` came from; the product's own steps have none. */
function ruleOf(access: AccessContext, application: FakeLoanApplication, stage: FakeLoanStage) {
  const { terms } = productOf(access, application);
  return access.state.loanPolicies
    ?.find(({ id }) => id === terms.approval_policy_id)
    ?.stages.find(({ stage_type: type }) => type === stage.type);
}

/** `LoanDecisionChecks.requireOverrides`: a step that may set checks aside names every one. */
function requireOverrides(
  access: AccessContext,
  application: FakeLoanApplication,
  stage: FakeLoanStage,
  given: { amount: number; overridden: readonly string[] },
): void {
  const invalid = (detail: string) => refuse('decision_invalid', detail, 422, 'overridden_rules');
  const done = application.stages
    .filter(({ round }) => round === application.round)
    .flatMap(({ decisions }) => decisions.flatMap(({ overridden_rules: rules }) => rules));
  const pending = appraise(access, application, given.amount)
    .findings.filter(({ passed, rule }) => !passed && !done.includes(rule))
    .map(({ rule }) => rule);
  if (ruleOf(access, application, stage)?.may_override_appraisal) {
    const same =
      pending.length === given.overridden.length &&
      pending.every((rule) => given.overridden.includes(rule));
    if (!same) throw invalid('Name exactly the rules that the appraisal fails.');
    return;
  }
  if (given.overridden.length > 0) throw invalid('This stage may not approve against it.');
  const later = application.stages.some(
    (each) =>
      each.round === application.round &&
      each.sequence > stage.sequence &&
      ruleOf(access, application, each)?.may_override_appraisal,
  );
  if (pending.length > 0 && stage.type !== 'RECOMMENDATION' && !later) {
    throw refuse('appraisal_failed', 'The appraisal fails a rule.', 409);
  }
}

/** What the answers so far make of a step: `null` while it waits for more (`StageVerdict`). */
function verdictOf(stage: FakeLoanStage, rejectsByMajority: boolean) {
  const said = stage.decisions.map(({ outcome }) => outcome);
  if (said.includes('RETURN')) return 'RETURNED' as const;
  const rejections = said.filter((outcome) => outcome === 'REJECT').length;
  if (rejectsByMajority ? rejections * 2 > stage.quorum : rejections > 0) {
    return 'REJECTED' as const;
  }
  return said.length - rejections >= stage.quorum ? ('PASSED' as const) : null;
}

/** `LoanReviewSteps`: where the application goes once a step is over. */
function takeOn(access: AccessContext, application: FakeLoanApplication, stage: FakeLoanStage) {
  const now = new Date().toISOString();
  const verdict = verdictOf(
    stage,
    ruleOf(access, application, stage)?.rejection_rule === 'MAJORITY',
  );
  if (verdict === null) return;
  const last = stage.decisions.at(-1);
  stage.status = verdict;
  stage.closedAt = now;
  const ahead = application.stages.filter(
    ({ round, status }) => round === application.round && status === 'WAITING',
  );
  if (verdict !== 'PASSED') {
    for (const each of ahead) each.status = 'SKIPPED';
    application.statusReason = last?.reason ?? null;
    application.status = verdict === 'RETURNED' ? 'DRAFT' : 'REJECTED';
    if (verdict === 'REJECTED') application.decidedOn = today(access);
    else {
      Object.assign(application, { submittedBy: null, submittedOn: null, decideBy: null });
      Object.assign(application, { approvedAmount: null, flags: [] });
    }
    return;
  }
  const least = Math.min(
    ...stage.decisions
      .filter(({ outcome }) => outcome !== 'REJECT')
      .map(({ amount }) => Number(amount)),
  );
  if (least < Number(application.approvedAmount ?? application.amount)) {
    application.approvedAmount = least.toFixed(2);
  }
  const [next] = ahead;
  if (next) {
    next.status = 'OPEN';
    next.openedAt = now;
    return;
  }
  application.status = 'OFFERED';
  application.approvedAmount ??= application.amount;
  application.decidedOn = today(access);
  const { terms } = productOf(access, application);
  application.offerExpiresOn = addDays(today(access), terms.offer.days);
}

/** What one person says at the open step (`LoanDecisionJudge`), in the platform's order of checks. */
const decide = async (context: RouteContext): Promise<void> => {
  const access = requireContext(context);
  const raw = await readBody(context.req);
  const body = objectBody(raw, DECISION);
  requireTenantContext(access);
  const outcome = stringField(body, 'outcome', { required: true }) ?? '';
  const refusalCode = stringField(body, 'refusal_code', { required: false }) ?? null;
  const asked = money(body.amount);
  const rules = body.overridden_rules ?? [];
  if (!Array.isArray(rules)) throw invalidBody();
  const overridden = rules.map(String);
  if (!['CONFIRM', 'RECOMMEND', 'APPROVE', 'REJECT', 'RETURN'].includes(outcome)) {
    throw invalidBody();
  }
  if (refusalCode !== null && !REFUSALS.includes(refusalCode)) throw invalidBody();
  const invalid = (field: string) =>
    refuse('decision_invalid', 'The decision does not fit the stage.', 422, field);
  sendIdempotentWith(context, raw, () => {
    const application = (access.state.loanApplications ?? []).find(
      (row) =>
        row.id === context.params.application_id && row.organisationId === access.organisation.id,
    );
    if (!application) throw forbidden();
    const stage = openStageOf(application);
    if (!canSee(branchVisibility(access, 'loan.view'), application.branchId)) throw forbidden();
    if (!stage) throw wrongState();
    requireBranchPermission(access, STAGE_CODES[stage.type], application.branchId);
    if (application.rowVersion !== readVersionField(body)) {
      throw refuse('application_stale', 'The application changed.', 409);
    }
    requireMayDecide(access, application);
    if (body.no_interest_declared !== true) {
      throw refuse('interest_not_declared', 'State it.', 422, 'no_interest_declared');
    }
    const agrees = outcome !== 'REJECT' && outcome !== 'RETURN';
    if (agrees && outcome !== (YES[stage.type] ?? 'APPROVE')) throw invalid('outcome');
    if ((outcome === 'REJECT') !== (refusalCode !== null)) throw invalid('refusal_code');
    const now = Number(application.approvedAmount ?? application.amount);
    const amount = asked === null ? now : Number(asked);
    if (asked !== null && (!agrees || amount > now || amount <= 0)) throw invalid('amount');
    if (amount < now && reschedules(application.kind)) throw invalid('amount');
    if (overridden.length > 0 && outcome !== 'APPROVE') throw invalid('overridden_rules');
    const reason = reasonField(body, !agrees || amount < now || overridden.length > 0);
    if (agrees) {
      if (stage.type === 'SECURITY_CONFIRMATION') {
        const states = secure(access, application, amount).map(({ state }) => state);
        if (states.includes('NOT_AVAILABLE')) {
          throw refuse('security_provider_missing', 'Nobody confirms it yet.', 409);
        }
        if (states.includes('NOT_MET')) throw refuse('security_not_met', 'Not enough.', 409);
      }
      if (stage.type === 'APPRAISAL') {
        const { findings } = appraise(access, application, amount);
        if (findings.some(({ passed, overridable }) => !passed && !overridable)) {
          throw refuse('appraisal_failed', 'The law is against it.', 409);
        }
      }
      if (stage.type === 'APPROVAL') {
        const { product } = productOf(access, application);
        const limit = limitFor(access, 'LOAN_APPROVE', product.currencyCode, today(access));
        if (!limit || amount > Number(limit.maxAmount)) {
          throw refuse('authority_limit_exceeded', 'Above your limit.', 403);
        }
      }
      if (outcome !== 'CONFIRM') {
        requireOverrides(access, application, stage, { amount, overridden });
      }
    }
    stage.decisions.push({
      decided_by: userOf(access),
      decided_at: new Date().toISOString(),
      outcome: outcome as FakeLoanStage['decisions'][number]['outcome'],
      amount: amount.toFixed(2),
      overridden_rules: overridden,
      reason,
    });
    application.refusalCode = null;
    takeOn(access, application, stage);
    if (application.status === 'REJECTED') application.refusalCode = refusalCode;
    application.rowVersion += 1;
    return { status: 200, body: changed(application) };
  });
};

export const loanApplicationRoutes: Route[] = [
  route('GET', APPLICATIONS, list),
  route('POST', APPLICATIONS, start),
  route('GET', APPLICATION, detail),
  route('PUT', APPLICATION, amend),
  route('GET', `${APPLICATION}/finances`, finances),
  route('GET', `${APPLICATION}/appraisal`, appraisal),
  route('GET', `${APPLICATION}/security`, security),
  route('POST', `${APPLICATION}/submit`, submit),
  route('POST', `${APPLICATION}/decisions`, decide),
  route('POST', `${APPLICATION}/withdraw`, withdraw),
  route('GET', `${APPLICATION}/documents`, documents),
  route('POST', `${APPLICATION}/documents/:document_type`, upload),
  route('POST', `${APPLICATION}/documents/:document_id/remove`, removeDocument),
  route('GET', `${APPLICATION}/documents/:document_id/content`, content),
];
