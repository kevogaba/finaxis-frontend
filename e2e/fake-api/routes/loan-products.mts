import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { compareDecimals, decimalsOf } from '../decimals.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { wireOfIso } from '../ledger.mts';
import { loanTermsOf, loanTermsProblem, loanTermsWire } from '../loan-terms.mts';
import type { FakeLoanTerms } from '../loan-terms.mts';
import { fakeQuote } from '../loan-quote.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type {
  FakeLendingDecision,
  FakeLoanPolicy,
  FakeLoanProduct,
  FakeLoanProductVersion,
} from '../state.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import { makerCheckerRequired, receiptsOnly } from './settings.mts';
import type { GuardedSwitch } from './settings.mts';

/**
 * The loan products and their versioned rules (platform #605, V139, `LoanProductController` and
 * `LoanProductVersionController`), and the reads of the approval policies they name (#606, V138). Check
 * order: the permission, the product, the start, the terms alone, the by-laws, the policy, receipts,
 * the mapping set, and last the one-pending rule, which a unique index answers at the insert. The
 * bound pack states none of the loan keys yet, so the fake has no legal check.
 */

const PRODUCTS = '/api/v1/tenant/loan-products';
const VERSION = '/api/v1/tenant/loan-product-versions/:version_id';
const POLICIES = '/api/v1/tenant/loan-approval-policies';

export const refuse = (code: string, detail: string, status = 422, field?: string) =>
  problem(
    status,
    `lending.${code}`,
    detail,
    field === undefined ? null : [{ field, code: `lending.${code}`, message: detail }],
  );
const notFound = () => problem(404, 'resource_not_found', 'The requested resource was not found.');

export const decisionWire = (decision: FakeLendingDecision) => ({
  status: decision.status,
  proposed_by: decision.proposedBy,
  proposed_at: decision.proposedAt,
  decided_by: decision.decidedBy,
  decided_at: decision.decidedAt,
  decision_reason: decision.decisionReason,
  self_approved: decision.status !== 'WITHDRAWN' && decision.decidedBy === decision.proposedBy,
});

const today = (access: AccessContext): string => {
  const date = businessDateOf(access.state, access.organisation.id);
  if (date === null) {
    throw refuse('business_date_missing', 'The organisation has no business date.', 409);
  }
  return date;
};

const versionsOf = ({ state }: AccessContext, productId: string) =>
  (state.loanProductVersions ?? []).filter((version) => version.productId === productId);

/** The version that applies on a day: an approved one, or the one it took over from until then. */
const inForceOn = (access: AccessContext, productId: string, day: string) =>
  versionsOf(access, productId).find(
    ({ decision, effectiveFrom, effectiveTo }) =>
      (decision.status === 'APPROVED' || decision.status === 'SUPERSEDED') &&
      effectiveFrom <= day &&
      (effectiveTo === null || effectiveTo >= day),
  );

const productWire = (access: AccessContext, product: FakeLoanProduct) => ({
  id: product.id,
  code: product.code,
  name: product.name,
  currency_code: product.currencyCode,
  version_in_force_id: inForceOn(access, product.id, today(access))?.id ?? null,
  pending_version_id:
    versionsOf(access, product.id).find(({ decision }) => decision.status === 'PENDING')?.id ??
    null,
});

const versionWire = (version: FakeLoanProductVersion, { currencyCode }: FakeLoanProduct) => ({
  id: version.id,
  loan_product_id: version.productId,
  version_number: version.versionNumber,
  currency_code: currencyCode,
  terms: {
    effective_from: wireOfIso(version.effectiveFrom),
    ...loanTermsWire(version.terms, currencyCode),
  },
  effective_to: version.effectiveTo === null ? null : wireOfIso(version.effectiveTo),
  decision: decisionWire(version.decision),
  row_version: version.rowVersion,
});

const changeWire = ({ id, decision, rowVersion }: FakeLoanProductVersion) => ({
  id,
  status: decision.status,
  row_version: rowVersion,
});

const productsOf = ({ state, organisation }: AccessContext) =>
  (state.loanProducts ?? []).filter((product) => product.organisationId === organisation.id);

function findProduct(access: AccessContext, id: string | undefined): FakeLoanProduct {
  const product = productsOf(access).find((row) => row.id === id);
  if (!product) throw notFound();
  return product;
}

function findVersion(access: AccessContext, id: string | undefined) {
  const version = (access.state.loanProductVersions ?? []).find((row) => row.id === id);
  if (!version) throw notFound();
  return { version, product: findProduct(access, version.productId) };
}

export function lendingReader(context: RouteContext, permission: string): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  requirePermission(access, permission);
  return access;
}

export function lendingWriter(context: RouteContext, permission: string): AccessContext {
  const access = requireContext(context);
  requireAuthority(access, [permission]);
  requireTenantContext(access);
  requirePermission(access, permission);
  return access;
}

const create = async (context: RouteContext): Promise<void> => {
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['code', 'name']);
  const code = stringField(body, 'code', { required: true }) ?? '';
  const name = stringField(body, 'name', { required: true }) ?? '';
  const access = lendingWriter(context, 'loan_product.propose');
  sendIdempotentWith(context, raw, () => {
    if (!/^[A-Z][A-Z0-9_]{0,19}$/.test(code)) {
      throw refuse('field_invalid', 'The code is not one of a product.', 422, 'code');
    }
    if (name.trim() === '' || name.length > 200) {
      throw refuse('field_invalid', 'The name is 1 to 200 characters.', 422, 'name');
    }
    if (productsOf(access).some((product) => product.code === code)) {
      throw refuse('product_code_taken', 'A loan product with this code already exists.', 409);
    }
    const product: FakeLoanProduct = {
      id: randomUUID(),
      organisationId: access.organisation.id,
      code,
      name,
      currencyCode: access.organisation.baseCurrencyCode,
    };
    access.state.loanProducts = [...(access.state.loanProducts ?? []), product];
    return { status: 201, body: { id: product.id } };
  });
};

/** `requireStart`: from the business date to a year later, and after the version it follows. */
export function requireStart(
  access: AccessContext,
  from: string,
  predecessor: string | undefined,
): void {
  const date = today(access);
  if (from < date) {
    throw refuse('effective_from_past', 'The start is before the business date.');
  }
  const [year = '', ...rest] = date.split('-');
  if (from > [String(Number(year) + 1), ...rest].join('-')) {
    throw refuse('effective_from_too_far', 'The start is more than a year away.');
  }
  if (predecessor !== undefined && from <= predecessor) {
    throw refuse('starts_before_predecessor', 'The start is not after that of the version before.');
  }
}

/** `LoanTermsLegalChecks.requireByLaws`: a check may be stricter than the by-law, never easier. */
function requireByLaws(access: AccessContext, { appraisal }: FakeLoanTerms): void {
  const bylaw = (access.state.bylaws ?? []).find(({ status }) => status === 'APPROVED')?.parameters;
  const easier = appraisal.rules.findIndex(({ type, limit }) => {
    const asked = {
      DEPOSIT_MULTIPLE: bylaw?.loan_deposit_multiple,
      NET_PAY: bylaw?.loan_minimum_net_pay_percent,
      TENURE: bylaw?.loan_minimum_membership_months,
      SHARES: bylaw?.loan_minimum_share_capital?.amount,
      EXISTING_LOANS: undefined,
    }[type];
    if (asked === undefined) return false;
    return type === 'DEPOSIT_MULTIPLE'
      ? compareDecimals(limit, String(asked)) > 0
      : compareDecimals(limit, String(asked)) < 0;
  });
  if (easier >= 0) {
    throw refuse(
      'looser_than_bylaw',
      'The rule is easier than the by-law.',
      422,
      `appraisal.rules[${easier}]`,
    );
  }
}

/** `LoanTermsChecks.requireAdmissible`: at the proposal, and again at the approval. */
function requireAdmissible(
  access: AccessContext,
  product: FakeLoanProduct,
  terms: FakeLoanTerms,
  from: string,
): void {
  const predecessor = approvedOf(access, product.id);
  requireStart(access, from, predecessor?.effectiveFrom);
  const wrong = loanTermsProblem(terms, product.currencyCode);
  if (wrong !== null) throw refuse('product_terms_invalid', wrong.detail, 422, wrong.field);
  requireByLaws(access, terms);
  const policies = access.state.loanPolicies ?? [];
  const named = policies.find(({ id }) => id === terms.approval_policy_id);
  const applies = policies.some(
    ({ code, decision, effectiveFrom, effectiveTo }) =>
      code === named?.code &&
      (decision.status === 'APPROVED' || decision.status === 'SUPERSEDED') &&
      effectiveFrom <= from &&
      (effectiveTo === null || effectiveTo >= from),
  );
  if (!applies) {
    throw refuse(
      'policy_not_in_force',
      'No approved version of this approval policy applies when the terms start.',
      422,
      'approval_policy_id',
    );
  }
  if (!receiptsOnly(access.state, access.organisation.id)) {
    throw refuse('receipts_required', 'Loans are repaid through receipts.', 409);
  }
  const set = (access.state.mappingSets ?? []).find(({ id }) => id === terms.mapping_set_id);
  if (!set) throw problem(404, 'accounting.mapping_set_not_found', 'Mapping set not found.');
  if (set.status !== 'APPROVED') {
    throw problem(409, 'accounting.mapping_set_not_approved', 'The set is not approved.');
  }
  // The fake keeps no posting rules for loans: a set is right when it maps the two control accounts.
  for (const role of ['PRINCIPAL', 'INTEREST_RECEIVABLE']) {
    if (set.mappings[role] === undefined) {
      throw refuse(
        'control_account_wrong',
        `The mapping set must map ${role} to its control account.`,
        422,
        'mapping_set_id',
      );
    }
  }
}

const approvedOf = (access: AccessContext, productId: string) =>
  versionsOf(access, productId).find(({ decision }) => decision.status === 'APPROVED');

const propose = async (context: RouteContext): Promise<void> => {
  const raw = await readBody(context.req);
  const { terms, effectiveFrom } = loanTermsOf(raw);
  const from = effectiveFrom.split('-').reverse().join('-');
  const access = lendingWriter(context, 'loan_product.propose');
  sendIdempotentWith(context, raw, () => {
    const product = findProduct(access, context.params.product_id);
    requireAdmissible(access, product, terms, from);
    const versions = versionsOf(access, product.id);
    if (versions.some(({ decision }) => decision.status === 'PENDING')) {
      throw refuse('pending_exists', 'Another version is pending.', 409);
    }
    const version: FakeLoanProductVersion = {
      id: randomUUID(),
      productId: product.id,
      versionNumber: Math.max(0, ...versions.map((row) => row.versionNumber)) + 1,
      effectiveFrom: from,
      effectiveTo: null,
      terms,
      decision: proposedBy(access.claims.userId),
      rowVersion: 0,
    };
    access.state.loanProductVersions = [...(access.state.loanProductVersions ?? []), version];
    return { status: 201, body: changeWire(version) };
  });
};

export const proposedBy = (userId: string): FakeLendingDecision => ({
  status: 'PENDING',
  proposedBy: userId,
  proposedAt: new Date().toISOString(),
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
});

export type LendingVerb = 'approve' | 'reject' | 'withdraw';
const OUTCOMES = { approve: 'APPROVED', reject: 'REJECTED', withdraw: 'WITHDRAWN' } as const;

/** `LendingDecisions`, and the decision itself: the proposer withdraws, never rejects, and approves only
 * with the switch off. `before` runs the checks an approval repeats. */
export function decideLending(
  access: AccessContext,
  decision: FakeLendingDecision,
  verb: LendingVerb,
  {
    reason,
    switchKey,
    before,
  }: { reason: string | null; switchKey: GuardedSwitch; before?: () => void },
): void {
  if (verb === 'reject' && (reason === null || reason.trim() === '')) {
    throw refuse('reason_required', 'A reason is required.');
  }
  if (reason !== null && Array.from(reason).length > 500) {
    throw refuse('reason_too_long', 'The reason is longer than 500 characters.');
  }
  if (decision.status !== 'PENDING') throw refuse('not_pending', 'It is not pending.', 409);
  const isProposer = decision.proposedBy === access.claims.userId;
  if (verb === 'withdraw' && !isProposer) {
    throw refuse('not_proposer', 'Only the proposer may withdraw it.', 403);
  }
  const needsAnother =
    verb === 'reject' || makerCheckerRequired(access.state, access.organisation.id, switchKey);
  if (verb !== 'withdraw' && isProposer && needsAnother) {
    throw refuse('self_decision', 'The proposer may not decide it.', 403);
  }
  if (verb === 'approve') before?.();
  Object.assign(decision, {
    status: OUTCOMES[verb],
    decidedBy: access.claims.userId,
    decidedAt: new Date().toISOString(),
    decisionReason: reason,
  });
}

/** The reason of a rejection; the other two acts have no body. */
export const statedReason = (raw: unknown, verb: LendingVerb): string | null =>
  verb === 'reject'
    ? stringField(objectBody(raw, ['reason']), 'reason', { required: false })
    : null;

/** The day before, for the version a successor takes over from. */
export function dayBefore(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

const decision = (verb: LendingVerb) => async (context: RouteContext) => {
  const raw = await readBody(context.req);
  const reason = statedReason(raw, verb);
  const access = lendingWriter(
    context,
    verb === 'withdraw' ? 'loan_product.propose' : 'loan_product.approve',
  );
  sendIdempotentWith(context, raw ?? {}, () => {
    const { version, product } = findVersion(access, context.params.version_id);
    decideLending(access, version.decision, verb, {
      reason,
      switchKey: 'require_maker_checker_for_loan_products',
      before: () => {
        requireAdmissible(access, product, version.terms, version.effectiveFrom);
        const predecessor = approvedOf(access, product.id);
        if (!predecessor) return;
        predecessor.decision.status = 'SUPERSEDED';
        predecessor.effectiveTo = dayBefore(version.effectiveFrom);
        predecessor.rowVersion += 1;
      },
    });
    version.rowVersion += 1;
    return { status: 200, body: changeWire(version) };
  });
};

const policiesOf = ({ state, organisation }: AccessContext) =>
  (state.loanPolicies ?? []).filter((policy) => policy.organisationId === organisation.id);

const LIMITED_STAGES: readonly string[] = ['APPROVAL'];
export const policyWire = (policy: FakeLoanPolicy) => ({
  id: policy.id,
  code: policy.code,
  name: policy.name,
  version_number: policy.versionNumber,
  effective_from: wireOfIso(policy.effectiveFrom),
  effective_to: policy.effectiveTo === null ? null : wireOfIso(policy.effectiveTo),
  currency_code: policy.currencyCode,
  stages: policy.stages.map((stage) => ({
    ...stage,
    uses_authority_limit: LIMITED_STAGES.includes(stage.stage_type),
  })),
  decision: decisionWire(policy.decision),
  row_version: policy.rowVersion,
});

/** `LoanQuoteService`: what a loan would be under a version of any status. It stores nothing. */
function quote(context: RouteContext) {
  const access = lendingReader(context, 'loan_product.view');
  const { version, product } = findVersion(access, context.params.version_id);
  const { query } = context;
  const [asked, count] = [query.get('amount') ?? '', query.get('instalments') ?? ''];
  if (!/^\d{1,17}(\.\d{1,6})?$/.test(asked) || !/^\d{1,9}$/.test(count)) {
    throw problem(400, 'invalid_parameter', 'A request parameter is invalid.');
  }
  const refused = (field: string, detail: string) => refuse('quote_invalid', detail, 422, field);
  const start = today(access);
  const given = query.get('starts_on');
  const startsOn = given === null ? start : given.split('-').reverse().join('-');
  if (startsOn < start || startsOn > `${Number(start.slice(0, 4)) + 1}${start.slice(4)}`) {
    throw refused('starts_on', 'The loan starts within a year of the business date.');
  }
  const { terms } = version;
  const [amount, instalments] = [Number(asked), Number(count)];
  const digits =
    new Intl.NumberFormat('en', {
      style: 'currency',
      currency: product.currencyCode,
    }).resolvedOptions().maximumFractionDigits ?? 2;
  if (
    decimalsOf(asked) > digits ||
    compareDecimals(asked, terms.amount_min) < 0 ||
    compareDecimals(asked, terms.amount_max) > 0
  ) {
    throw refused('amount', 'The amount is not one that the product lends.');
  }
  const { instalments_min: fewest, instalments_max: most } = terms.repayment;
  if (instalments < fewest || instalments > most) {
    throw refused('instalments', 'The product has no loan of so many instalments.');
  }
  const answer = fakeQuote(terms, amount, instalments, startsOn, digits);
  if (answer === null) {
    throw refused('amount', 'The amount is too small for its charges or for so many instalments.');
  }
  const money = (value: number) => value.toFixed(digits);
  const all = (part: 'interest' | 'charges' | 'principal') =>
    answer.lines.reduce((sum, line) => sum + line[part], 0);
  sendJson(context.res, 200, {
    currency_code: product.currencyCode,
    amount: money(amount),
    deducted_charges: money(answer.deducted),
    capitalised_charges: money(answer.capitalised),
    net_payout: money(amount - answer.deducted),
    principal: money(answer.principal),
    total_interest: money(all('interest')),
    total_instalment_charges: money(all('charges')),
    total_payable: money(all('principal') + all('interest') + all('charges')),
    effective_annual_rate: answer.yearlyCost.toFixed(2),
    charges: answer.charges.map(({ charge, amount: charged }) => ({
      ...{ code: charge.code, name: charge.name, timing: charge.timing, role: charge.role },
      amount: money(charged),
    })),
    schedule: answer.lines.map((line) => ({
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

export const loanProductRoutes: Route[] = [
  route('GET', PRODUCTS, (context) => {
    const access = lendingReader(context, 'loan_product.view');
    const rows = productsOf(access)
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((product) => productWire(access, product));
    sendJson(context.res, 200, pageOf(rows, context.query));
  }),
  route('POST', PRODUCTS, create),
  route('GET', `${PRODUCTS}/:product_id`, (context) => {
    const access = lendingReader(context, 'loan_product.view');
    const product = findProduct(access, context.params.product_id);
    sendJson(context.res, 200, productWire(access, product));
  }),
  route('GET', `${PRODUCTS}/:product_id/versions`, (context) => {
    const access = lendingReader(context, 'loan_product.view');
    const product = findProduct(access, context.params.product_id);
    const rows = versionsOf(access, product.id)
      .sort((a, b) => b.versionNumber - a.versionNumber)
      .map((version) => versionWire(version, product));
    sendJson(context.res, 200, pageOf(rows, context.query));
  }),
  route('POST', `${PRODUCTS}/:product_id/versions`, propose),
  route('GET', VERSION, (context) => {
    const access = lendingReader(context, 'loan_product.view');
    const { version, product } = findVersion(access, context.params.version_id);
    sendJson(context.res, 200, versionWire(version, product));
  }),
  route('GET', `${VERSION}/quote`, quote),
  route('POST', `${VERSION}/approve`, decision('approve')),
  route('POST', `${VERSION}/reject`, decision('reject')),
  route('POST', `${VERSION}/withdraw`, decision('withdraw')),
  route('GET', POLICIES, (context) => {
    const access = lendingReader(context, 'loan_policy.view');
    const code = context.query.get('code');
    const status = context.query.get('status');
    const rows = policiesOf(access)
      .filter((policy) => code === null || policy.code === code)
      .filter((policy) => status === null || policy.decision.status === status)
      .sort((a, b) => a.code.localeCompare(b.code) || b.versionNumber - a.versionNumber)
      .map(policyWire);
    sendJson(context.res, 200, pageOf(rows, context.query));
  }),
  route('GET', `${POLICIES}/:policy_id`, (context) => {
    const access = lendingReader(context, 'loan_policy.view');
    const policy = policiesOf(access).find(({ id }) => id === context.params.policy_id);
    if (!policy) throw notFound();
    sendJson(context.res, 200, policyWire(policy));
  }),
];
