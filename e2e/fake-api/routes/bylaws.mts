import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, stringField } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeBylawVersion, RunState } from '../state.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import { makerCheckerRequired } from './settings.mts';

/**
 * The tenant's by-laws (platform #534, V77, `BylawPolicyController`). Mirrors the platform's
 * answers, status codes and check order: the body's shape, the permission, then the service's checks
 * (the date's year, each value, the start's window, the approved version it follows, the law, and last the
 * one-pending rule, which the platform's unique index answers at the insert).
 */

const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED'];
const MEMBER_TYPES = ['INDIVIDUAL', 'JOINT', 'GROUP', 'CORPORATE'];
const CHOICES = {
  dividend_basis: ['YEAR_END_BALANCE', 'WEIGHTED_AVERAGE'],
  dividend_eligibility: ['HOLDER_AT_YEAR_END', 'HELD_DURING_YEAR'],
  dividend_default_payout_route: ['SAVINGS', 'CASH', 'REINVEST', 'PAYABLE'],
  excess_money_route: ['SAVINGS', 'PAYABLE'],
  deposit_interest_source: ['EXPENSE', 'SURPLUS'],
  deposit_interest_basis: ['YEAR_END_BALANCE', 'WEIGHTED_AVERAGE'],
  deposit_interest_default_route: ['DEPOSITS', 'SAVINGS', 'CASH', 'PAYABLE'],
} as const;
const OBLIGATION_TYPES = ['FEE', 'LOAN', 'SHARES', 'DEPOSIT'];
const KEYS = [
  'entrance_fee',
  'exit_notice_days',
  'dormancy_months',
  'allowed_member_types',
  'minimum_share_capital',
  'share_buildup_months',
  'dividend_deducts_share_arrears',
  'payment_allocation_priority',
  'cheque_bounce_fee',
  'minimum_monthly_deposit',
  'withdrawal_notice_above',
  'withdrawal_notice_days',
  'loan_deposit_multiple',
  'loan_minimum_net_pay_percent',
  'loan_minimum_membership_months',
  'loan_minimum_share_capital',
  ...Object.keys(CHOICES),
];

type Parameters = FakeBylawVersion['parameters'];
interface Input {
  key: string;
  value: unknown;
}

const wireDate = (iso: string) => iso.split('-').reverse().join('-');

function shift(iso: string, change: (date: Date) => void): string {
  const date = new Date(`${iso}T00:00:00Z`);
  change(date);
  return date.toISOString().slice(0, 10);
}

const dayBefore = (iso: string) =>
  shift(iso, (date) => {
    date.setUTCDate(date.getUTCDate() - 1);
  });

const yearAfter = (iso: string) =>
  shift(iso, (date) => {
    date.setUTCFullYear(date.getUTCFullYear() + 1);
  });

interface Breach {
  parameter: 'exit_notice_days' | 'dormancy_months';
  stated: number;
  legal_limit: number;
  limit_kind: 'MAXIMUM' | 'MINIMUM';
}

/** `BylawLegalLimits`: a by-law may be stricter than the market's limit, never looser. */
function breachesOf(state: RunState, parameters: Parameters): Breach[] {
  const { max_exit_notice_days: longest, min_dormancy_months: shortest } = state.bylawLimits ?? {};
  const { exit_notice_days: notice, dormancy_months: dormancy } = parameters;
  const breaches: Breach[] = [];
  if (longest !== undefined && notice > longest) {
    breaches.push({
      parameter: 'exit_notice_days',
      stated: notice,
      legal_limit: longest,
      limit_kind: 'MAXIMUM',
    });
  }
  if (shortest !== undefined && dormancy < shortest) {
    breaches.push({
      parameter: 'dormancy_months',
      stated: dormancy,
      legal_limit: shortest,
      limit_kind: 'MINIMUM',
    });
  }
  return breaches;
}

function requireWithinLaw(state: RunState, parameters: Parameters): void {
  const [breach] = breachesOf(state, parameters);
  if (!breach) return;
  const bound = breach.limit_kind === 'MAXIMUM' ? 'more' : 'less';
  throw refuse(
    'beyond_legal_limit',
    `${breach.parameter} may not be ${bound} than ${breach.legal_limit}, the legal limit.`,
  );
}

/** A version as read: judged while it applies or may still. */
function read(access: AccessContext, version: FakeBylawVersion) {
  const today = businessDateOf(access.state, access.organisation.id);
  const ended = version.effectiveTo !== null && today !== null && version.effectiveTo < today;
  const judged = ['PENDING', 'APPROVED', 'SUPERSEDED'].includes(version.status) && !ended;
  return {
    ...wire(version),
    legal_limit_breaches: judged ? breachesOf(access.state, version.parameters) : [],
  };
}

/** A mutation's answer, which lists no breach. */
function wire(version: FakeBylawVersion) {
  return {
    id: version.id,
    version_number: version.versionNumber,
    status: version.status,
    effective_from: wireDate(version.effectiveFrom),
    effective_to: version.effectiveTo === null ? null : wireDate(version.effectiveTo),
    parameters: version.parameters,
    legal_limit_breaches: [] as Breach[],
    proposed_by: version.proposedBy,
    proposed_at: version.proposedAt,
    decided_by: version.decidedBy,
    decided_at: version.decidedAt,
    decision_reason: version.decisionReason,
    row_version: version.rowVersion,
  };
}

function versionsOf(state: RunState, organisationId: string): FakeBylawVersion[] {
  return (state.bylaws ?? []).filter((version) => version.organisationId === organisationId);
}

function find(access: AccessContext, id: string | undefined): FakeBylawVersion {
  const version = versionsOf(access.state, access.organisation.id).find((row) => row.id === id);
  if (!version) throw problem(404, 'resource_not_found', 'The requested resource was not found.');
  return version;
}

function requireView(access: AccessContext): void {
  requireTenantContext(access);
  requirePermission(access, 'bylaw.view');
}

function list(context: RouteContext): void {
  const access = requireContext(context);
  const status = context.query.get('status') ?? '';
  if (status !== '' && !STATUSES.includes(status)) {
    throw problem(400, 'invalid_parameter', 'Invalid status.');
  }
  requireView(access);
  const rows = versionsOf(access.state, access.organisation.id)
    .filter((version) => status === '' || version.status === status)
    .sort((a, b) => b.versionNumber - a.versionNumber);
  sendNamed(
    context,
    pageOf(
      rows.map((version) => read(access, version)),
      context.query,
    ),
  );
}

const refuse = (code: string, detail: string) => problem(422, `member.bylaw_${code}`, detail);

function money(key: string, value: unknown, currencyCode: string): Parameters['entrance_fee'] {
  const fields = (typeof value === 'object' && value !== null ? value : {}) as {
    amount?: unknown;
    currency?: unknown;
  };
  if (typeof fields.amount !== 'string' || typeof fields.currency !== 'string') {
    throw refuse('value_invalid', `${key} is an object of an amount string and a currency.`);
  }
  if (fields.currency !== currencyCode) {
    throw refuse('currency_not_functional', `${key} is in the functional currency only.`);
  }
  const digits =
    new Intl.NumberFormat('en', { style: 'currency', currency: currencyCode }).resolvedOptions()
      .maximumFractionDigits ?? 2;
  const match = /^0*(\d{1,17})(?:\.(\d*?)0*)?$/.exec(fields.amount);
  const fraction = match?.[2] ?? '';
  if (!match || fraction.length > digits) {
    throw refuse('value_invalid', `${key}.amount is not an amount of the currency.`);
  }
  return {
    amount: fraction === '' ? (match[1] ?? '0') : `${match[1] ?? '0'}.${fraction}`,
    currency: currencyCode,
  };
}

function whole(key: string, value: unknown, minimum: number, maximum: number): number {
  if (!Number.isInteger(value) || (value as number) < minimum || (value as number) > maximum) {
    throw refuse('value_invalid', `${key} is a whole number from ${minimum} to ${maximum}.`);
  }
  return value as number;
}

function memberTypes(value: unknown): string[] {
  const names: unknown[] = Array.isArray(value) ? value : [];
  const known = MEMBER_TYPES.filter((type) => names.includes(type));
  if (names.length === 0 || known.length !== names.length) {
    throw refuse('value_invalid', 'allowed_member_types is a list of distinct member types.');
  }
  return known;
}

/** A decimal string above 0 and up to 100, answered without the zeros that say nothing. */
function upToHundred(key: string, value: unknown): string {
  const stated = typeof value === 'string' && /^\d+(\.\d+)?$/.test(value) ? value : '';
  const plain = stated.includes('.') ? stated.replace(/\.?0+$/, '') : stated;
  const decimals = plain.split('.')[1]?.length ?? 0;
  if (!(Number(plain) > 0 && Number(plain) <= 100 && decimals <= 6)) {
    throw refuse(
      'value_invalid',
      `${key} is a decimal string above 0 and up to 100, with 6 decimals at most.`,
    );
  }
  return plain;
}

/** The optional keys about shares, dividends (#551), payments (#566), deposits (#585) and loans (#603): only those stated are answered. */
function optionalValues(stated: Map<string, unknown>, currencyCode: string): Partial<Parameters> {
  const values: Partial<Parameters> = {};
  for (const key of [
    'minimum_share_capital',
    'cheque_bounce_fee',
    'minimum_monthly_deposit',
    'withdrawal_notice_above',
    'loan_minimum_share_capital',
  ] as const) {
    if (stated.has(key)) values[key] = money(key, stated.get(key), currencyCode);
  }
  const months = 'share_buildup_months';
  if (stated.has(months)) values[months] = whole(months, stated.get(months), 0, 120);
  const days = 'withdrawal_notice_days';
  if (stated.has(days)) values[days] = whole(days, stated.get(days), 1, 90);
  const tenure = 'loan_minimum_membership_months';
  if (stated.has(tenure)) values[tenure] = whole(tenure, stated.get(tenure), 1, 120);
  for (const key of ['loan_deposit_multiple', 'loan_minimum_net_pay_percent'] as const) {
    if (stated.has(key)) values[key] = upToHundred(key, stated.get(key));
  }
  for (const key of [
    'dividend_basis',
    'dividend_eligibility',
    'dividend_default_payout_route',
    'excess_money_route',
    'deposit_interest_source',
    'deposit_interest_basis',
    'deposit_interest_default_route',
  ] as const) {
    if (!stated.has(key)) continue;
    const choice = (CHOICES[key] as readonly unknown[]).includes(stated.get(key));
    if (!choice) throw refuse('value_invalid', `${key} is one of ${CHOICES[key].join(', ')}.`);
    values[key] = stated.get(key) as string;
  }
  const deducts = 'dividend_deducts_share_arrears';
  if (stated.has(deducts)) {
    const flag = stated.get(deducts);
    if (typeof flag !== 'boolean') throw refuse('value_invalid', `${deducts} is true or false.`);
    values[deducts] = flag;
  }
  const priority = 'payment_allocation_priority';
  if (stated.has(priority)) {
    const order = stated.get(priority);
    const types: unknown[] = Array.isArray(order) ? order : [];
    if (types.length !== 4 || !OBLIGATION_TYPES.every((type) => types.includes(type))) {
      throw refuse('value_invalid', `${priority} is a list of each obligation type once.`);
    }
    values[priority] = types as string[];
  }
  return values;
}

/** `BylawParameterCatalog.check`: the required keys, each once, then each value in key order. */
function canonical(inputs: readonly Input[], currencyCode: string): Parameters {
  const stated = new Map<string, unknown>();
  for (const { key, value } of inputs) {
    if (!KEYS.includes(key)) throw refuse('parameter_unknown', 'Not a by-law parameter.');
    if (stated.has(key)) throw refuse('parameter_duplicate', `${key} is stated twice.`);
    stated.set(key, value);
  }
  const valueOf = (key: string) => {
    if (!stated.has(key)) throw refuse('parameter_required', `${key} is required.`);
    return stated.get(key);
  };
  if (stated.has('withdrawal_notice_above') !== stated.has('withdrawal_notice_days')) {
    throw refuse(
      'parameter_required',
      'withdrawal_notice_above and withdrawal_notice_days are stated together.',
    );
  }
  return {
    entrance_fee: money('entrance_fee', valueOf('entrance_fee'), currencyCode),
    exit_notice_days: whole('exit_notice_days', valueOf('exit_notice_days'), 0, 365),
    dormancy_months: whole('dormancy_months', valueOf('dormancy_months'), 1, 120),
    allowed_member_types: memberTypes(valueOf('allowed_member_types')),
    ...optionalValues(stated, currencyCode),
  };
}

/** The start's window, then the approved version it follows: checked at proposal and at approval. */
function requireStart(access: AccessContext, from: string): FakeBylawVersion | undefined {
  const today = businessDateOf(access.state, access.organisation.id);
  if (today === null) {
    throw problem(409, 'member.business_date_missing', 'The organisation has no business date.');
  }
  if (from < today) throw refuse('effective_from_past', 'The start is before the business date.');
  if (from > yearAfter(today)) {
    throw refuse('effective_from_too_far', 'The start is more than one year ahead.');
  }
  const approved = versionsOf(access.state, access.organisation.id).find(
    (version) => version.status === 'APPROVED',
  );
  if (approved && from <= approved.effectiveFrom) {
    throw refuse('starts_before_predecessor', 'The start must be after the version it follows.');
  }
  return approved;
}

function proposalOf(raw: unknown): { from: string; inputs: Input[] } {
  const body = objectBody(raw, ['effective_from', 'parameters']);
  const from = stringField(body, 'effective_from', { required: true }) ?? '';
  if (!/^\d{2}-\d{2}-\d{4}$/.test(from)) {
    throw problem(400, 'invalid_json', 'Malformed request body.');
  }
  if (!Array.isArray(body.parameters) || body.parameters.length > 20) {
    throw problem(400, 'validation_failed', 'Validation failed.');
  }
  const inputs = body.parameters.map((item: unknown) => {
    const entry = objectBody(item, ['parameter_key', 'value']);
    const key = stringField(entry, 'parameter_key', { required: true });
    if (key === null || entry.value === undefined || entry.value === null) {
      throw problem(400, 'validation_failed', 'Validation failed.');
    }
    return { key, value: entry.value };
  });
  return { from: wireDate(from), inputs };
}

async function propose(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  const raw = await readBody(context.req);
  const { from, inputs } = proposalOf(raw);
  requireAuthority(access, ['bylaw.propose']);
  requireTenantContext(access);
  requirePermission(access, 'bylaw.propose');
  sendIdempotentWith(context, raw, () => {
    if (from < '0001-01-01') throw refuse('date_invalid', 'The year is from 1 to 9999.');
    const parameters = canonical(inputs, access.organisation.baseCurrencyCode);
    requireStart(access, from);
    requireWithinLaw(access.state, parameters);
    const versions = versionsOf(access.state, access.organisation.id);
    if (versions.some((version) => version.status === 'PENDING')) {
      throw problem(409, 'member.bylaw_pending_exists', 'Another by-law proposal is pending.');
    }
    const version: FakeBylawVersion = {
      id: randomUUID(),
      organisationId: access.organisation.id,
      versionNumber: Math.max(0, ...versions.map((row) => row.versionNumber)) + 1,
      status: 'PENDING',
      effectiveFrom: from,
      effectiveTo: null,
      parameters,
      proposedBy: access.claims.userId,
      proposedAt: new Date().toISOString(),
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      rowVersion: 0,
    };
    access.state.bylaws = [...(access.state.bylaws ?? []), version];
    return { status: 201, body: wire(version) };
  });
}

type Verb = 'approve' | 'reject' | 'withdraw';
const OUTCOMES = { approve: 'APPROVED', reject: 'REJECTED', withdraw: 'WITHDRAWN' } as const;

/** One decision, in the platform's order: permission, reason, 404, pending, who may, the start. */
function decision(verb: Verb) {
  return async (context: RouteContext): Promise<void> => {
    const access = requireContext(context);
    const raw = await readBody(context.req);
    const reason =
      verb === 'reject'
        ? stringField(objectBody(raw, ['reason']), 'reason', { required: false })
        : null;
    const permission = verb === 'withdraw' ? 'bylaw.propose' : 'bylaw.approve';
    requireAuthority(access, [permission]);
    requireTenantContext(access);
    requirePermission(access, permission);
    sendIdempotentWith(context, raw ?? {}, () => {
      if (verb === 'reject') {
        if (reason === null || reason.trim() === '') {
          throw refuse('reason_required', 'A reason is required.');
        }
        if (Array.from(reason).length > 500) {
          throw refuse('reason_too_long', 'The reason is longer than 500 characters.');
        }
      }
      const version = find(access, context.params.bylaw_version_id);
      if (version.status !== 'PENDING') {
        throw problem(409, 'member.bylaw_not_pending', 'The by-law version is not pending.');
      }
      const isProposer = version.proposedBy === access.claims.userId;
      if (verb === 'withdraw' && !isProposer) {
        throw problem(403, 'member.bylaw_not_proposer', 'Only the proposer may withdraw these.');
      }
      const second = makerCheckerRequired(
        context.state,
        access.organisation.id,
        'require_maker_checker_for_bylaws',
      );
      if (verb !== 'withdraw' && isProposer && second) {
        throw problem(403, 'member.bylaw_self_decision', 'The proposer may not decide these.');
      }
      if (verb === 'approve') {
        requireWithinLaw(access.state, version.parameters);
        const predecessor = requireStart(access, version.effectiveFrom);
        if (predecessor) {
          predecessor.status = 'SUPERSEDED';
          predecessor.effectiveTo = dayBefore(version.effectiveFrom);
          predecessor.rowVersion += 1;
        }
      }
      Object.assign(version, {
        status: OUTCOMES[verb],
        decidedBy: access.claims.userId,
        decidedAt: new Date().toISOString(),
        decisionReason: reason,
        rowVersion: version.rowVersion + 1,
      });
      return { status: 200, body: wire(version) };
    });
  };
}

const PATH = '/api/v1/tenant/bylaws';

export const bylawRoutes: Route[] = [
  route('GET', PATH, list),
  route('POST', PATH, propose),
  route('GET', `${PATH}/:bylaw_version_id`, (context) => {
    const access = requireContext(context);
    requireView(access);
    sendNamed(context, read(access, find(access, context.params.bylaw_version_id)));
  }),
  route('POST', `${PATH}/:bylaw_version_id/approve`, decision('approve')),
  route('POST', `${PATH}/:bylaw_version_id/reject`, decision('reject')),
  route('POST', `${PATH}/:bylaw_version_id/withdraw`, decision('withdraw')),
];
