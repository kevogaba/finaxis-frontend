import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { instantKey, objectBody, pageOf, problem, readBody, stringField, UUID } from '../http.mts';
import type { Violation } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeExchangeRate } from '../state.mts';

/**
 * The reference exchange rates (`ExchangeRateController`, `ExchangeRateService`; completion contract
 * section 5). Nine routes, all tenant-wide, in the platform's order: the context, the query's or
 * body's binding, the permission with its view, then the service's own checks.
 *
 * Quirks kept: a page or size out of range is `422 accounting.history_page_invalid`; an inverted
 * range is `422 accounting.report_range_invalid`, after the page check; a refused batch names no
 * row; approving a second rate for the same currency, type and date supersedes the approved one,
 * whose own decision stays on it; a withdrawal fills `decided_by`, with no reason.
 *
 * Not modelled (the fake's limits): `functional_currency_unavailable`, `posting_retries_exhausted`,
 * `system_actor_refused`; only six currencies are known, so any other three letters are
 * `currency_invalid`.
 */

const TYPES = ['DAILY', 'CLOSING'] as const;
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED', 'REVOKED'] as const;
const KNOWN_CURRENCIES: readonly string[] = ['KES', 'UGX', 'TZS', 'USD', 'EUR', 'GBP'];
export const CURRENCY = /^[A-Z]{3}$/;
const RATE = /^(?=.*[1-9])0*\d{1,10}(\.\d{1,10}0*)?$/;
const MAX_ITEMS = 100;

export const invalidParameter = (name: string) =>
  problem(400, 'invalid_parameter', `Invalid ${name}.`);
export const invalidJson = () => problem(400, 'invalid_json', 'Malformed request body.');

/** `dd-MM-yyyy` to ISO, or null when it is no calendar date. */
function isoOfWire(value: string): string | null {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value);
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}
const wireOfIso = (iso: string) => iso.split('-').reverse().join('-');

export function enumParam<T extends string>(
  query: URLSearchParams,
  name: string,
  values: readonly T[],
): T | null {
  const raw = query.get(name);
  if (raw === null || raw === '') return null;
  const match = values.find((value) => value === raw);
  if (match === undefined) throw invalidParameter(name);
  return match;
}

function dateParam(query: URLSearchParams, name: string): string | null {
  const raw = query.get(name);
  if (raw === null || raw === '') return null;
  const iso = isoOfWire(raw);
  if (iso === null) throw invalidParameter(name);
  return iso;
}

/** A page or size that is no number is a 400; one out of range is accounting's own 422. */
export function requirePageBounds(query: URLSearchParams): void {
  const whole = (name: string, fallback: number) => {
    const raw = query.get(name);
    if (raw === null) return fallback;
    if (!/^-?\d+$/.test(raw)) throw invalidParameter(name);
    return Number(raw);
  };
  const page = whole('page', 0);
  const size = whole('size', 25);
  if (page < 0 || size < 1 || size > 100) {
    throw problem(422, 'accounting.history_page_invalid', 'The page or size is out of range.');
  }
}

/** The rate at the stored scale of ten decimals. */
function tenDecimals(rate: string): string {
  const [whole = '0', fraction = ''] = rate.split('.');
  return `${BigInt(whole)}.${fraction.replace(/0+$/, '').padEnd(10, '0')}`;
}

function rateWire(rate: FakeExchangeRate, functionalCurrency: string) {
  return {
    id: rate.id,
    currency_code: rate.currencyCode,
    functional_currency_code: functionalCurrency,
    rate_type: rate.rateType,
    rate_date: wireOfIso(rate.rateDate),
    rate: rate.rate,
    source: 'MANUAL',
    status: rate.status,
    proposed_by: rate.proposedBy,
    proposed_at: rate.proposedAt,
    decided_by: rate.decidedBy,
    decided_at: rate.decidedAt,
    decision_reason: rate.decisionReason,
    superseded_by_rate_id: rate.supersededByRateId ?? null,
    revoked_by: rate.revocation?.by ?? null,
    revoked_at: rate.revocation?.at ?? null,
    revocation_reason: rate.revocation?.reason ?? null,
    row_version: rate.rowVersion,
  };
}

export function ratesAccess(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  return access;
}

export function authorise(access: AccessContext, code: string): void {
  requireAuthority(access, [code]);
  requirePermission(access, code);
}

/** Newest proposal first, then the highest id. */
export const newestFirst = <T extends { proposedAt: string; id: string }>(
  rows: readonly T[],
): T[] =>
  [...rows].sort(
    (a, b) =>
      instantKey(b.proposedAt).localeCompare(instantKey(a.proposedAt)) || b.id.localeCompare(a.id),
  );

function listRates(context: RouteContext): void {
  const access = ratesAccess(context);
  const { query, state } = context;
  const currency = query.get('currency_code');
  if (currency !== null && currency !== '' && !CURRENCY.test(currency)) {
    throw invalidParameter('currency_code');
  }
  const type = enumParam(query, 'rate_type', TYPES);
  const status = enumParam(query, 'status', STATUSES);
  const from = dateParam(query, 'from');
  const to = dateParam(query, 'to');
  authorise(access, 'exchange_rate.view');
  requirePageBounds(query);
  if (from !== null && to !== null && to < from) {
    throw problem(422, 'accounting.report_range_invalid', 'The end date is before the start date.');
  }
  const matching = (state.exchangeRates ?? []).filter(
    (rate) =>
      (!currency || rate.currencyCode === currency) &&
      (type === null || rate.rateType === type) &&
      (status === null || rate.status === status) &&
      (from === null || rate.rateDate >= from) &&
      (to === null || rate.rateDate <= to),
  );
  sendNamed(
    context,
    pageOf(
      newestFirst(matching).map((rate) => rateWire(rate, access.organisation.baseCurrencyCode)),
      query,
    ),
  );
}

/** A path id: a malformed one is a 400 before any check. */
export function pathId(context: RouteContext, name: string): string {
  const id = context.params[name] ?? '';
  if (!UUID.test(id)) throw invalidParameter(name);
  return id.toLowerCase();
}

function rateOr404(context: RouteContext, id: string): FakeExchangeRate {
  const rate = (context.state.exchangeRates ?? []).find((candidate) => candidate.id === id);
  if (!rate) throw problem(404, 'accounting.exchange_rate_not_found', 'No such exchange rate.');
  return rate;
}

interface ProposedRate {
  currencyCode: string;
  rateType: 'DAILY' | 'CLOSING';
  rateDate: string;
  rate: string;
}

/** The body as Jackson binds it (`invalid_json`), then as bean validation reads it. */
function proposedRates(raw: unknown): ProposedRate[] {
  const body = objectBody(raw, ['rates']);
  const violations: Violation[] = [];
  if (!Array.isArray(body.rates)) {
    if (body.rates !== undefined && body.rates !== null) throw invalidJson();
    throw problem(400, 'validation_failed', 'Validation failed.', [
      { field: 'rates', code: 'NotNull', message: 'must not be null' },
    ]);
  }
  const items: unknown[] = body.rates;
  if (items.length < 1 || items.length > MAX_ITEMS) {
    violations.push({
      field: 'rates',
      code: 'Size',
      message: `size must be between 1 and ${MAX_ITEMS}`,
    });
  }
  const rates = items.map((item, index) => {
    const row = objectBody(item, ['currency_code', 'rate_type', 'rate_date', 'rate']);
    const read = (name: string, pattern: RegExp | null): string => {
      const value = stringField(row, name, { required: false });
      const field = `rates[${index}].${name}`;
      if (value === null) violations.push({ field, code: 'NotNull', message: 'must not be null' });
      else if (pattern !== null && !pattern.test(value)) {
        violations.push({ field, code: 'Pattern', message: 'is not valid' });
      }
      return value ?? '';
    };
    const rateType = read('rate_type', null);
    const type = TYPES.find((value) => value === rateType);
    if (rateType !== '' && type === undefined) throw invalidJson();
    const wireDate = read('rate_date', null);
    const rateDate = wireDate === '' ? '' : isoOfWire(wireDate);
    if (rateDate === null) throw invalidJson();
    return {
      currencyCode: read('currency_code', CURRENCY),
      rateType: type ?? 'DAILY',
      rateDate,
      rate: read('rate', RATE),
    };
  });
  if (violations.length > 0) {
    throw problem(400, 'validation_failed', 'Validation failed.', violations);
  }
  return rates;
}

const sameKey = (a: ProposedRate, b: ProposedRate) =>
  a.currencyCode === b.currencyCode && a.rateType === b.rateType && a.rateDate === b.rateDate;

/** A refusal, naming the part of the request it is about when there is one. */
const refuse = (status: number, code: string, detail: string, field?: string) =>
  problem(
    status,
    `accounting.${code}`,
    detail,
    field === undefined ? null : [{ field, code: `accounting.${code}`, message: detail }],
  );

/** A foreign currency the platform knows: `currency_invalid`, then the functional one. */
export function requireForeignCurrency(
  access: AccessContext,
  currency: string,
  field?: string,
): void {
  if (!KNOWN_CURRENCIES.includes(currency)) {
    throw refuse(422, 'currency_invalid', 'The currency is not valid.', field);
  }
  if (currency === access.organisation.baseCurrencyCode) {
    throw refuse(
      422,
      'exchange_rate_currency_functional',
      'The functional currency has no exchange rate.',
      field,
    );
  }
}

async function proposeRates(context: RouteContext): Promise<void> {
  const access = ratesAccess(context);
  const raw = await readBody(context.req);
  const proposed = proposedRates(raw);
  authorise(access, 'exchange_rate.propose');
  sendIdempotent(
    context,
    raw,
    () => {
      // A refusal about one rate names it, and never its value.
      const about = (index: number) => `rates[${index}]`;
      proposed.forEach((rate, index) => {
        requireForeignCurrency(access, rate.currencyCode, about(index));
      });
      proposed.forEach((rate, index) => {
        if (proposed.slice(0, index).some((earlier) => sameKey(rate, earlier))) {
          throw refuse(422, 'exchange_rate_batch_invalid', 'A rate is repeated.', about(index));
        }
      });
      const stored = (context.state.exchangeRates ??= []);
      proposed.forEach((rate, index) => {
        if (stored.some((known) => known.status === 'PENDING' && sameKey(known, rate))) {
          throw refuse(409, 'exchange_rate_pending', 'A rate is already pending.', about(index));
        }
      });
      const proposedAt = new Date().toISOString();
      const created = proposed.map((rate): FakeExchangeRate => ({
        ...rate,
        id: randomUUID(),
        rate: tenDecimals(rate.rate),
        status: 'PENDING',
        proposedBy: access.claims.userId,
        proposedAt,
        decidedBy: null,
        decidedAt: null,
        decisionReason: null,
        rowVersion: 0,
      }));
      stored.push(...created);
      return { items: created.map((rate) => rateWire(rate, access.organisation.baseCurrencyCode)) };
    },
    201,
  );
}

/** A decision's reason: required and at most 500 code points, never trimmed when stored. */
export function requireReason(reason: string | null, prefix: string): string {
  if (reason === null || reason.trim() === '') {
    throw problem(422, `accounting.${prefix}_reason_required`, 'A reason is required.');
  }
  if (Array.from(reason).length > 500) {
    throw problem(422, `accounting.${prefix}_reason_too_long`, 'The reason is too long.');
  }
  return reason;
}

type RateAct = 'approve' | 'reject' | 'withdraw';

/** Moves a pending rate, as one act or as one of several (`field` names it then). */
function decide(
  context: RouteContext,
  access: AccessContext,
  rate: FakeExchangeRate,
  act: { verb: RateAct; reason: string | null; field?: string },
) {
  const { verb, reason, field } = act;
  const callerId = access.claims.userId;
  if (verb === 'withdraw' && rate.proposedBy !== callerId) {
    throw refuse(403, 'exchange_rate_not_the_proposer', 'Not the proposer.', field);
  }
  if (verb !== 'withdraw' && rate.proposedBy === callerId) {
    throw refuse(403, 'exchange_rate_self_approval', 'The proposer may not.', field);
  }
  if (verb === 'approve') {
    const inForce = (context.state.exchangeRates ?? []).find(
      (candidate) => candidate.status === 'APPROVED' && sameKey(candidate, rate),
    );
    if (inForce) {
      inForce.status = 'SUPERSEDED';
      inForce.supersededByRateId = rate.id;
      inForce.rowVersion += 1;
    }
  }
  rate.status = verb === 'approve' ? 'APPROVED' : verb === 'reject' ? 'REJECTED' : 'WITHDRAWN';
  rate.decidedBy = callerId;
  rate.decidedAt = new Date().toISOString();
  rate.decisionReason = reason;
  rate.rowVersion += 1;
  return rateWire(rate, access.organisation.baseCurrencyCode);
}

function pendingRate(context: RouteContext, id: string, field?: string): FakeExchangeRate {
  const rate = (context.state.exchangeRates ?? []).find((candidate) => candidate.id === id);
  if (!rate) throw refuse(404, 'exchange_rate_not_found', 'No such exchange rate.', field);
  if (rate.status !== 'PENDING') {
    throw refuse(409, 'exchange_rate_not_pending', 'Not pending.', field);
  }
  return rate;
}

function decideRate(verb: RateAct): Route {
  const code = verb === 'withdraw' ? 'exchange_rate.propose' : 'exchange_rate.approve';
  return route(
    'POST',
    `/api/v1/accounting/exchange-rates/:exchange_rate_id/${verb}`,
    async (context) => {
      const access = ratesAccess(context);
      const id = pathId(context, 'exchange_rate_id');
      const raw = await readBody(context.req);
      const reason =
        verb === 'reject'
          ? stringField(objectBody(raw, ['reason']), 'reason', { required: false })
          : null;
      authorise(access, code);
      sendIdempotent(context, raw ?? {}, () => {
        const checked = verb === 'reject' ? requireReason(reason, 'exchange_rate') : null;
        return decide(context, access, pendingRate(context, id), { verb, reason: checked });
      });
    },
  );
}

/** Several at once, all or none: every rate is judged before any moves. */
function decideRates(verb: 'approve' | 'reject'): Route {
  return route('POST', `/api/v1/accounting/exchange-rates/${verb}`, async (context) => {
    const access = ratesAccess(context);
    const raw = await readBody(context.req);
    const body = objectBody(raw, verb === 'reject' ? ['rate_ids', 'reason'] : ['rate_ids']);
    const reason = stringField(body, 'reason', { required: false });
    const ids = body.rate_ids ?? null;
    if (ids !== null && !Array.isArray(ids)) throw invalidJson();
    if (ids === null || ids.length < 1 || ids.length > MAX_ITEMS) {
      throw problem(400, 'validation_failed', 'Validation failed.', [
        ids === null
          ? { field: 'rate_ids', code: 'NotNull', message: 'must not be null' }
          : { field: 'rate_ids', code: 'Size', message: `size must be between 1 and ${MAX_ITEMS}` },
      ]);
    }
    const named = ids.map((id: unknown) => {
      if (typeof id !== 'string' || !UUID.test(id)) throw invalidJson();
      return id.toLowerCase();
    });
    authorise(access, 'exchange_rate.approve');
    sendIdempotent(context, raw, () => {
      const checked = verb === 'reject' ? requireReason(reason, 'exchange_rate') : null;
      const field = (index: number) => `rate_ids[${index}]`;
      const repeated = named.findIndex((id, index) => named.indexOf(id) !== index);
      if (repeated >= 0) {
        throw refuse(422, 'exchange_rate_batch_invalid', 'A rate is repeated.', field(repeated));
      }
      const rates = named.map((id, index) => pendingRate(context, id, field(index)));
      const own = rates.findIndex((rate) => rate.proposedBy === access.claims.userId);
      if (own >= 0) {
        throw refuse(403, 'exchange_rate_self_approval', 'The proposer may not.', field(own));
      }
      return {
        items: rates.map((rate) => decide(context, access, rate, { verb, reason: checked })),
      };
    });
  });
}

/** Takes the rate in force out of use. Whoever approved it may not. */
const revokeRate = route(
  'POST',
  '/api/v1/accounting/exchange-rates/:exchange_rate_id/revoke',
  async (context) => {
    const access = ratesAccess(context);
    const id = pathId(context, 'exchange_rate_id');
    const raw = await readBody(context.req);
    const reason = stringField(objectBody(raw ?? {}, ['reason']), 'reason', { required: false });
    authorise(access, 'exchange_rate.approve');
    sendIdempotent(context, raw ?? {}, () => {
      const checked = requireReason(reason, 'exchange_rate');
      const rate = rateOr404(context, id);
      if (rate.status !== 'APPROVED') {
        throw refuse(409, 'exchange_rate_not_approved', 'Not approved.');
      }
      if (rate.decidedBy === access.claims.userId) {
        throw refuse(403, 'exchange_rate_revoker_is_approver', 'The approver may not.');
      }
      rate.status = 'REVOKED';
      rate.revocation = {
        by: access.claims.userId,
        at: new Date().toISOString(),
        reason: checked,
      };
      rate.rowVersion += 1;
      return rateWire(rate, access.organisation.baseCurrencyCode);
    });
  },
);

export const exchangeRateRoutes: readonly Route[] = [
  route('GET', '/api/v1/accounting/exchange-rates', listRates),
  route('POST', '/api/v1/accounting/exchange-rates', proposeRates),
  route('GET', '/api/v1/accounting/exchange-rates/:exchange_rate_id', (context) => {
    const access = ratesAccess(context);
    const id = pathId(context, 'exchange_rate_id');
    authorise(access, 'exchange_rate.view');
    sendNamed(context, rateWire(rateOr404(context, id), access.organisation.baseCurrencyCode));
  }),
  decideRates('approve'),
  decideRates('reject'),
  revokeRate,
  decideRate('approve'),
  decideRate('reject'),
  decideRate('withdraw'),
];
