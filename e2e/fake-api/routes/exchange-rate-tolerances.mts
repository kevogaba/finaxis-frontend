import { randomUUID } from 'node:crypto';
import { objectBody, pageOf, problem, readBody, stringField } from '../http.mts';
import type { Violation } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeExchangeRateTolerance, RunState } from '../state.mts';
import {
  authorise,
  CURRENCY,
  enumParam,
  invalidJson,
  newestFirst,
  pathId,
  ratesAccess,
  requireForeignCurrency,
  requirePageBounds,
  requireReason,
} from './exchange-rates.mts';

/**
 * The exchange-rate tolerances (`ExchangeRateToleranceController`, `ExchangeRateToleranceService`;
 * completion contract section 6), and the check they switch on for manual journals. Seven routes, all
 * tenant-wide, read with `exchange_rate.view`.
 *
 * Quirks kept: a band or an age out of range is a `422`, not a violation; only a named currency is
 * checked; approving a second tolerance for the same scope retires the first, which its own approver
 * may not do; retiring takes a required reason and the proposer may do it.
 *
 * Not modelled (the fake's limits): `functional_currency_unavailable`, `posting_retries_exhausted`,
 * `system_actor_refused`.
 */

const TOLERANCES = '/api/v1/accounting/exchange-rate-tolerances';
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'RETIRED'] as const;

const toleranceWire = (row: FakeExchangeRateTolerance) => ({
  id: row.id,
  currency_code: row.currencyCode,
  band_bps: row.bandBps,
  max_rate_age_days: row.maxRateAgeDays,
  status: row.status,
  proposed_by: row.proposedBy,
  proposed_at: row.proposedAt,
  decided_by: row.decidedBy,
  decided_at: row.decidedAt,
  decision_reason: row.decisionReason,
  retired_by: row.retiredBy,
  retired_at: row.retiredAt,
  retirement_reason: row.retirementReason ?? null,
  row_version: row.rowVersion,
});

const refused = (status: number, suffix: string) =>
  problem(status, `accounting.exchange_rate_tolerance_${suffix}`, 'The act was refused.');

function toleranceOr404(context: RouteContext, id: string): FakeExchangeRateTolerance {
  const row = (context.state.exchangeRateTolerances ?? []).find((entry) => entry.id === id);
  if (!row) throw refused(404, 'not_found');
  return row;
}

const inForce = (state: RunState, currencyCode: string | null) =>
  (state.exchangeRateTolerances ?? []).find(
    (row) => row.status === 'APPROVED' && row.currencyCode === currencyCode,
  );

function listTolerances(context: RouteContext): void {
  const access = ratesAccess(context);
  const status = enumParam(context.query, 'status', STATUSES);
  authorise(access, 'exchange_rate.view');
  requirePageBounds(context.query);
  const matching = (context.state.exchangeRateTolerances ?? []).filter(
    (row) => status === null || row.status === status,
  );
  sendNamed(context, pageOf(newestFirst(matching).map(toleranceWire), context.query));
}

/** A whole number as Jackson binds it; null when it is absent or null. */
function wholeField(body: Record<string, unknown>, name: string): number | null {
  const value = body[name];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isInteger(value)) throw invalidJson();
  return value;
}

async function proposeTolerance(context: RouteContext): Promise<void> {
  const access = ratesAccess(context);
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['currency_code', 'band_bps', 'max_rate_age_days']);
  const currencyCode = stringField(body, 'currency_code', { required: false });
  const band = wholeField(body, 'band_bps');
  const age = wholeField(body, 'max_rate_age_days') ?? 0;
  const violations: Violation[] = [];
  if (currencyCode !== null && !CURRENCY.test(currencyCode)) {
    violations.push({ field: 'currency_code', code: 'Pattern', message: 'is not valid' });
  }
  if (band === null) {
    violations.push({ field: 'band_bps', code: 'NotNull', message: 'must not be null' });
  }
  if (band === null || violations.length > 0) {
    throw problem(400, 'validation_failed', 'Validation failed.', violations);
  }
  authorise(access, 'exchange_rate_tolerance.propose');
  sendIdempotent(
    context,
    raw,
    () => {
      if (band < 0 || band > 10_000 || age < 0 || age > 31) throw refused(422, 'invalid');
      if (currencyCode !== null) requireForeignCurrency(access, currencyCode);
      const stored = (context.state.exchangeRateTolerances ??= []);
      if (stored.some((row) => row.status === 'PENDING' && row.currencyCode === currencyCode)) {
        throw refused(409, 'pending');
      }
      const created: FakeExchangeRateTolerance = {
        id: randomUUID(),
        currencyCode,
        bandBps: band,
        maxRateAgeDays: age,
        status: 'PENDING',
        proposedBy: access.claims.userId,
        proposedAt: new Date().toISOString(),
        decidedBy: null,
        decidedAt: null,
        decisionReason: null,
        retiredBy: null,
        retiredAt: null,
        rowVersion: 0,
      };
      stored.push(created);
      context.res.setHeader('Location', `${TOLERANCES}/${created.id}`);
      return toleranceWire(created);
    },
    201,
  );
}

/** Retires a tolerance in force. Whoever approved it may not. */
function retire(row: FakeExchangeRateTolerance, callerId: string): void {
  if (row.decidedBy === callerId) throw refused(403, 'retirer_is_approver');
  row.status = 'RETIRED';
  row.retiredBy = callerId;
  row.retiredAt = new Date().toISOString();
  row.rowVersion += 1;
}

type ToleranceAct = 'approve' | 'reject' | 'withdraw' | 'retire';

function decideTolerance(verb: ToleranceAct): Route {
  const code =
    verb === 'withdraw' ? 'exchange_rate_tolerance.propose' : 'exchange_rate_tolerance.approve';
  return route('POST', `${TOLERANCES}/:tolerance_id/${verb}`, async (context) => {
    const access = ratesAccess(context);
    const id = pathId(context, 'tolerance_id');
    const raw = await readBody(context.req);
    const reason =
      verb === 'reject' || verb === 'retire'
        ? stringField(objectBody(raw ?? {}, ['reason']), 'reason', { required: false })
        : null;
    authorise(access, code);
    sendIdempotent(context, raw ?? {}, () => {
      const callerId = access.claims.userId;
      const checked =
        verb === 'reject' || verb === 'retire'
          ? requireReason(reason, 'exchange_rate_tolerance')
          : null;
      const row = toleranceOr404(context, id);
      if (verb === 'retire') {
        if (row.status !== 'APPROVED') throw refused(409, 'not_approved');
        retire(row, callerId);
        row.retirementReason = checked ?? undefined;
        return toleranceWire(row);
      }
      if (row.status !== 'PENDING') throw refused(409, 'not_pending');
      const isProposer = row.proposedBy === callerId;
      if (verb === 'withdraw' && !isProposer) throw refused(403, 'not_the_proposer');
      if (verb !== 'withdraw' && isProposer) throw refused(403, 'self_approval');
      if (verb === 'approve') {
        const replaced = inForce(context.state, row.currencyCode);
        if (replaced) retire(replaced, callerId);
      }
      row.status = verb === 'approve' ? 'APPROVED' : verb === 'reject' ? 'REJECTED' : 'WITHDRAWN';
      row.decidedBy = callerId;
      row.decidedAt = new Date().toISOString();
      row.decisionReason = checked;
      row.rowVersion += 1;
      return toleranceWire(row);
    });
  });
}

export const exchangeRateToleranceRoutes: readonly Route[] = [
  route('GET', TOLERANCES, listTolerances),
  route('POST', TOLERANCES, proposeTolerance),
  route('GET', `${TOLERANCES}/:tolerance_id`, (context) => {
    const access = ratesAccess(context);
    const id = pathId(context, 'tolerance_id');
    authorise(access, 'exchange_rate.view');
    sendNamed(context, toleranceWire(toleranceOr404(context, id)));
  }),
  decideTolerance('approve'),
  decideTolerance('reject'),
  decideTolerance('withdraw'),
  decideTolerance('retire'),
];

/** A rate in units of 10^-10, the stored scale. */
function tenBillionths(rate: string): bigint {
  const [whole = '0', fraction = ''] = rate.split('.');
  return BigInt(`${whole}${fraction.padEnd(10, '0').slice(0, 10)}`);
}

function daysBefore(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

/**
 * The check of a journal's foreign rates (`DeclaredRatePolicy`): only while an approved default
 * exists. A currency's own tolerance replaces the default's band and age; the reference is the newest
 * approved daily rate in the window; the edge of the band passes. Stops at the first failing line.
 */
export function requireRatesWithinTolerance(
  state: RunState,
  functionalCurrency: string,
  lines: readonly { currencyCode: string; rate: string | null }[],
  postingDate: string,
): void {
  const fallback = inForce(state, null);
  if (!fallback) return;
  for (const line of lines) {
    if (line.currencyCode === functionalCurrency || line.rate === null) continue;
    const tolerance = inForce(state, line.currencyCode) ?? fallback;
    const oldest = daysBefore(postingDate, tolerance.maxRateAgeDays);
    const reference = (state.exchangeRates ?? [])
      .filter(
        (rate) =>
          rate.status === 'APPROVED' &&
          rate.rateType === 'DAILY' &&
          rate.currencyCode === line.currencyCode &&
          rate.rateDate >= oldest &&
          rate.rateDate <= postingDate,
      )
      .sort((a, b) => b.rateDate.localeCompare(a.rateDate))[0];
    if (!reference) {
      throw problem(422, 'accounting.exchange_rate_reference_missing', 'No reference rate.');
    }
    const declared = tenBillionths(line.rate);
    const approved = tenBillionths(reference.rate);
    const gap = declared > approved ? declared - approved : approved - declared;
    if (gap * BigInt(10_000) > approved * BigInt(tolerance.bandBps)) {
      throw problem(422, 'accounting.exchange_rate_outside_tolerance', 'Outside the tolerance.');
    }
  }
}
