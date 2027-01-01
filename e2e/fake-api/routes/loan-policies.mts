import { randomUUID } from 'node:crypto';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { compareDecimals, decimalsOf, withDecimals } from '../decimals.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeLoanPolicy } from '../state.mts';
import {
  dayBefore,
  decideLending,
  decisionWire,
  lendingReader,
  lendingWriter,
  notFound,
  proposedBy,
  refuse,
  requireStart,
  statedReason,
} from './loan-products.mts';
import type { LendingVerb } from './loan-products.mts';

/**
 * The loan approval policies (platform #606, V138, `LoanApprovalPolicyController`). Check order: the
 * permission, the code and name, the start, the stages (`LoanPolicyRules`), and last the one-pending
 * rule, which a unique index answers at the insert. The pack says whether a committee is required.
 */

const POLICIES = '/api/v1/tenant/loan-approval-policies';
const POLICY = `${POLICIES}/:policy_id`;

type FakeStage = FakeLoanPolicy['stages'][number];

const TYPES = ['RECOMMENDATION', 'APPROVAL', 'COMMITTEE', 'BOARD'];
const FLAGS = ['INSIDER', 'NEW_MEMBER', 'TOP_UP', 'RESTRUCTURE', 'OVER_MULTIPLE'];
const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;

const malformed = () => problem(400, 'malformed_request', 'The request body is malformed.');

const policiesOf = ({ state, organisation }: AccessContext) =>
  (state.loanPolicies ?? []).filter((policy) => policy.organisationId === organisation.id);

function findPolicy(access: AccessContext, id: string | undefined): FakeLoanPolicy {
  const policy = policiesOf(access).find((row) => row.id === id);
  if (!policy) throw notFound();
  return policy;
}

const stageWire = (stage: FakeStage) => ({
  ...stage,
  uses_authority_limit: stage.stage_type === 'APPROVAL',
});

const policyWire = (policy: FakeLoanPolicy) => ({
  id: policy.id,
  code: policy.code,
  name: policy.name,
  version_number: policy.versionNumber,
  effective_from: wireOfIso(policy.effectiveFrom),
  effective_to: policy.effectiveTo === null ? null : wireOfIso(policy.effectiveTo),
  currency_code: policy.currencyCode,
  stages: policy.stages.map(stageWire),
  decision: decisionWire(policy.decision),
  row_version: policy.rowVersion,
});

const changeWire = ({ id, decision, rowVersion }: FakeLoanPolicy) => ({
  id,
  status: decision.status,
  row_version: rowVersion,
});

const digitsOf = (currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;
const fits = (value: string, currency: string) => decimalsOf(value) <= digitsOf(currency);

/** A stage as the body states it, with the defaults of `LoanPolicyStageRequest`. */
function stageOf(raw: unknown, currency: string): FakeStage {
  const body = objectBody(raw, [
    ...['sequence', 'stage_type', 'band_from', 'band_to', 'flags', 'scope', 'quorum'],
    ...['rejection_rule', 'may_override_appraisal'],
  ]);
  const type = body.stage_type;
  const scope = body.scope;
  const flags = body.flags ?? [];
  const from = body.band_from ?? '0';
  const to = body.band_to ?? null;
  if (
    !TYPES.includes(type as string) ||
    (scope !== 'BRANCH' && scope !== 'TENANT') ||
    !Array.isArray(flags) ||
    !flags.every((flag) => FLAGS.includes(flag as string)) ||
    typeof from !== 'string' ||
    !AMOUNT.test(from) ||
    (to !== null && (typeof to !== 'string' || !AMOUNT.test(to))) ||
    !Number.isInteger(body.sequence) ||
    !Number.isInteger(body.quorum)
  ) {
    throw malformed();
  }
  const money = (value: string) =>
    fits(value, currency) ? withDecimals(value, digitsOf(currency)) : value;
  return {
    sequence: body.sequence as number,
    stage_type: type as FakeStage['stage_type'],
    band_from: money(from),
    band_to: to === null ? null : money(to),
    flags: flags as string[],
    scope,
    quorum: body.quorum as number,
    rejection_rule: (body.rejection_rule as string | undefined) ?? 'ANY_REJECTS',
    may_override_appraisal: body.may_override_appraisal === true,
  };
}

const byStart = (a: FakeStage, b: FakeStage) => compareDecimals(a.band_from, b.band_from);

function coversEveryAmount(stages: FakeStage[]): boolean {
  let reached = '0';
  for (const { band_from: from, band_to: to } of [...stages].sort(byStart)) {
    if (compareDecimals(from, reached) > 0) return false;
    if (to === null) return true;
    if (compareDecimals(to, reached) > 0) reached = to;
  }
  return false;
}

/** `LoanPolicyRules.problemWith`: the first thing wrong, and the stage it is about. */
function stagesProblem(
  stages: FakeStage[],
  currency: string,
  committeeRequired: boolean,
): [string, string] | null {
  if (stages.length === 0) return ['stages', 'A policy needs at least one stage.'];
  for (const [index, stage] of stages.entries()) {
    const wrong = (detail: string): [string, string] => [`stages[${index}]`, detail];
    if (stage.sequence < 1 || stage.sequence > 20) {
      return wrong('The sequence is a number from 1 to 20.');
    }
    if (stage.quorum < 1 || stage.quorum > 15) return wrong('The quorum is a number from 1 to 15.');
    if (stage.may_override_appraisal && stage.stage_type === 'RECOMMENDATION') {
      return wrong('A recommendation decides nothing, so it cannot override the appraisal.');
    }
    if (![stage.band_from, stage.band_to ?? '0'].every((value) => fits(value, currency))) {
      return wrong('An amount is not one of the currency.');
    }
    if (stage.band_to !== null && compareDecimals(stage.band_to, stage.band_from) <= 0)
      return wrong('The band ends at or below its start.');
  }
  for (const stage of stages) {
    const next = stages.filter((other) => other.sequence === stage.sequence).sort(byStart);
    const broken = next.find((other, place) => {
      const before = next[place - 1];
      return (
        before !== undefined &&
        (before.band_to === null || compareDecimals(before.band_to, other.band_from) !== 0)
      );
    });
    if (broken) {
      return [
        `stages[${stages.indexOf(broken)}]`,
        'The bands of one sequence have to follow on from each other.',
      ];
    }
  }
  const always = stages.filter(({ flags }) => flags.length === 0);
  if (!coversEveryAmount(always.filter(({ stage_type }) => stage_type !== 'RECOMMENDATION'))) {
    return ['stages', 'Some amount has no stage that decides on it.'];
  }
  if (
    committeeRequired &&
    !coversEveryAmount(always.filter(({ stage_type }) => stage_type === 'COMMITTEE'))
  ) {
    return ['stages', 'The law asks the credit committee to decide on every loan.'];
  }
  const board = stages.filter(
    ({ stage_type, flags }) =>
      stage_type === 'BOARD' && (flags.length === 0 || flags.includes('INSIDER')),
  );
  return coversEveryAmount(board)
    ? null
    : ['stages', 'The board has to decide on every loan to an insider.'];
}

const approvedOf = (access: AccessContext, code: string) =>
  policiesOf(access).find((row) => row.code === code && row.decision.status === 'APPROVED');

/** At the proposal, and again at the approval. */
function requireAdmissible(
  access: AccessContext,
  { code, effectiveFrom, stages, currencyCode }: FakeLoanPolicy,
): void {
  requireStart(access, effectiveFrom, approvedOf(access, code)?.effectiveFrom);
  const committee = access.state.loanCommitteeRequired;
  if (committee === undefined) {
    throw problem(409, 'regulatory.parameter_missing', 'The pack does not hold the parameter.');
  }
  const wrong = stagesProblem(stages, currencyCode, committee);
  if (wrong !== null) throw refuse('policy_stages_invalid', wrong[1], 422, wrong[0]);
}

const propose = async (context: RouteContext): Promise<void> => {
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['code', 'name', 'effective_from', 'stages']);
  const code = stringField(body, 'code', { required: true }) ?? '';
  const name = stringField(body, 'name', { required: true }) ?? '';
  const from = stringField(body, 'effective_from', { required: true }) ?? '';
  if (!/^\d{2}-\d{2}-\d{4}$/.test(from) || !Array.isArray(body.stages)) throw malformed();
  const access = lendingWriter(context, 'loan_policy.propose');
  const currencyCode = access.organisation.baseCurrencyCode;
  const stages = body.stages.map((stage) => stageOf(stage, currencyCode));
  sendIdempotentWith(context, raw, () => {
    if (!/^[A-Z][A-Z0-9_]{0,19}$/.test(code)) {
      throw refuse('field_invalid', 'The code is not one of a policy.', 422, 'code');
    }
    if (name.trim() === '' || name.length > 200) {
      throw refuse('field_invalid', 'The name is 1 to 200 characters.', 422, 'name');
    }
    const ofCode = policiesOf(access).filter((row) => row.code === code);
    const policy: FakeLoanPolicy = {
      id: randomUUID(),
      organisationId: access.organisation.id,
      code,
      name,
      versionNumber: Math.max(0, ...ofCode.map((row) => row.versionNumber)) + 1,
      effectiveFrom: from.split('-').reverse().join('-'),
      effectiveTo: null,
      currencyCode,
      stages,
      decision: proposedBy(access.claims.userId),
      rowVersion: 0,
    };
    requireAdmissible(access, policy);
    if (ofCode.some(({ decision }) => decision.status === 'PENDING')) {
      throw refuse('pending_exists', 'Another version is pending.', 409);
    }
    access.state.loanPolicies = [...(access.state.loanPolicies ?? []), policy];
    return { status: 201, body: changeWire(policy) };
  });
};

const decision = (verb: LendingVerb) => async (context: RouteContext) => {
  const raw = await readBody(context.req);
  const reason = statedReason(raw, verb);
  const access = lendingWriter(
    context,
    verb === 'withdraw' ? 'loan_policy.propose' : 'loan_policy.approve',
  );
  sendIdempotentWith(context, raw ?? {}, () => {
    const policy = findPolicy(access, context.params.policy_id);
    decideLending(access, policy.decision, verb, {
      reason,
      switchKey: 'require_maker_checker_for_loan_policies',
      before: () => {
        requireAdmissible(access, policy);
        const predecessor = approvedOf(access, policy.code);
        if (!predecessor) return;
        predecessor.decision.status = 'SUPERSEDED';
        predecessor.effectiveTo = dayBefore(policy.effectiveFrom);
        predecessor.rowVersion += 1;
      },
    });
    policy.rowVersion += 1;
    return { status: 200, body: changeWire(policy) };
  });
};

/** `LoanPolicyRules.routeOf`: the stages a loan of the amount and the flags goes through, in order. */
function preview(context: RouteContext) {
  const policy = findPolicy(lendingReader(context, 'loan_policy.view'), context.params.policy_id);
  const asked = context.query.get('amount') ?? '';
  const flags = context.query.getAll('flags').flatMap((value) => value.split(','));
  if (!AMOUNT.test(asked) || flags.some((flag) => !FLAGS.includes(flag))) {
    throw problem(400, 'invalid_parameter', 'A request parameter is invalid.');
  }
  if (compareDecimals(asked, '0') === 0 || !fits(asked, policy.currencyCode)) {
    throw refuse('field_invalid', 'The amount is not one of a loan.', 422, 'amount');
  }
  const stages = policy.stages
    .filter(
      ({ band_from: from, band_to: to }) =>
        compareDecimals(from, asked) < 0 && (to === null || compareDecimals(asked, to) <= 0),
    )
    .filter((stage) => stage.flags.length === 0 || stage.flags.some((flag) => flags.includes(flag)))
    .sort(
      (a, b) =>
        a.sequence - b.sequence ||
        byStart(a, b) ||
        TYPES.indexOf(a.stage_type) - TYPES.indexOf(b.stage_type),
    );
  sendJson(context.res, 200, {
    currency_code: policy.currencyCode,
    stages: stages.map(stageWire),
  });
}

export const loanPolicyRoutes: Route[] = [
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
  route('POST', POLICIES, propose),
  route('GET', POLICY, (context) => {
    const access = lendingReader(context, 'loan_policy.view');
    sendJson(context.res, 200, policyWire(findPolicy(access, context.params.policy_id)));
  }),
  route('GET', `${POLICY}/route`, preview),
  route('POST', `${POLICY}/approve`, decision('approve')),
  route('POST', `${POLICY}/reject`, decision('reject')),
  route('POST', `${POLICY}/withdraw`, decision('withdraw')),
];
