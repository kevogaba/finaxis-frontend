import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import {
  adjustmentOf,
  missingCurrencies,
  postRevaluation,
  previewLineWire,
  revaluationPlan,
} from '../fx-revaluation.mts';
import { objectBody, pageOf, problem, readBody, stringField, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { businessDateIsoOf, wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeFiscalPeriod, FakeRevaluationRun, RunState } from '../state.mts';
import { pathId, requirePageBounds } from './exchange-rates.mts';
import { findFiscalPeriod } from './fiscal-calendar.mts';
import { accountName, chartOf } from './gl-accounts.mts';

/**
 * Period-end FX revaluation (`FxRevaluationController`, completion contract). Four routes, all
 * tenant-wide.
 *
 * Quirks kept: a run's lines never name their account's code; the detail pages its lines with flat
 * fields, not `ApiPage`; the run answers every line, unpaged, with no `Location`; every successful run
 * records a row, even one that posts nothing; the preview ignores the period's status.
 *
 * Not modelled (the fake's limits): the period close's own FX check, `functional_currency_unavailable`,
 * the engine's codes and `posting_retries_exhausted`.
 */

function revaluationAccess(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  return access;
}
function authorise(access: AccessContext, code: string): void {
  requireAuthority(access, [code]);
  requirePermission(access, code);
}
function periodOr404(state: RunState, id: string): FakeFiscalPeriod {
  const period = findFiscalPeriod(state, id);
  if (!period) throw problem(404, 'accounting.fiscal_period_not_found', 'No such fiscal period.');
  return period;
}
function periodParam(query: URLSearchParams): string | null {
  const raw = query.get('fiscal_period_id');
  if (raw === null || raw === '') return null;
  if (!UUID.test(raw)) throw problem(400, 'invalid_parameter', 'Invalid fiscal_period_id.');
  return raw.toLowerCase();
}

const runWire = (run: FakeRevaluationRun) => ({
  id: run.id,
  fiscal_period_id: run.fiscalPeriodId,
  run_number: run.runNumber,
  revaluation_date: wireOfIso(run.revaluationDate),
  functional_currency_code: run.functionalCurrencyCode,
  lines_considered: run.lines.length,
  lines_adjusted: run.linesAdjusted,
  journals_posted: run.journalsPosted,
  created_at: run.createdAt,
  created_by: run.createdBy,
});

function detailWire(state: RunState, run: FakeRevaluationRun, page: number, size: number) {
  return {
    run: runWire(run),
    lines: run.lines.slice(page * size, (page + 1) * size).map((line) => ({
      account_id: line.accountId,
      ...accountName(state, line.accountId),
      branch_id: line.branchId,
      currency_code: line.currencyCode,
      foreign_balance: line.foreignBalance,
      functional_balance: line.functionalBalance,
      closing_rate: line.closingRate,
      target_functional: line.targetFunctional,
      adjustment_functional: line.adjustmentFunctional,
      journal_entry_id: line.journalEntryId,
    })),
    page,
    page_size: size,
    total_lines: run.lines.length,
  };
}

const PERIOD_REFUSALS: Readonly<Record<string, string>> = {
  FUTURE: 'accounting.fiscal_period_not_yet_open',
  CLOSED: 'accounting.fiscal_period_closed',
  LOCKED: 'accounting.fiscal_period_locked',
};

export const fxRevaluationRoutes: readonly Route[] = [
  // Before `/:run_id`, which would read "preview" as an id.
  route('GET', '/api/v1/accounting/fx-revaluations/preview', (context) => {
    const access = revaluationAccess(context);
    const periodId = periodParam(context.query);
    if (periodId === null) {
      throw problem(400, 'missing_parameter', 'fiscal_period_id is required.');
    }
    authorise(access, 'fx_revaluation.view');
    const period = periodOr404(context.state, periodId);
    const functional = access.organisation.baseCurrencyCode;
    const plan = revaluationPlan(context.state, period, functional);
    sendNamed(context, {
      fiscal_period_id: period.id,
      revaluation_date: wireOfIso(period.endDate),
      functional_currency_code: functional,
      applicable: plan.length > 0,
      missing_rate_currencies: missingCurrencies(plan),
      lines_considered: plan.length,
      lines_adjusted: plan.filter((line) => (adjustmentOf(line) ?? BigInt(0)) !== BigInt(0)).length,
      lines: plan.map((line) => ({
        ...previewLineWire(line),
        ...accountName(context.state, line.accountId),
      })),
    });
  }),

  route('GET', '/api/v1/accounting/fx-revaluations', (context) => {
    const access = revaluationAccess(context);
    const periodId = periodParam(context.query);
    authorise(access, 'fx_revaluation.view');
    requirePageBounds(context.query);
    // Newest first; the runs are stored oldest first.
    const runs = [...(context.state.revaluationRuns ?? [])]
      .reverse()
      .filter((run) => periodId === null || run.fiscalPeriodId === periodId);
    sendNamed(context, pageOf(runs.map(runWire), context.query));
  }),

  route('GET', '/api/v1/accounting/fx-revaluations/:run_id', (context) => {
    const access = revaluationAccess(context);
    const id = pathId(context, 'run_id');
    authorise(access, 'fx_revaluation.view');
    requirePageBounds(context.query);
    const run = (context.state.revaluationRuns ?? []).find((candidate) => candidate.id === id);
    if (!run) {
      throw problem(404, 'accounting.fx_revaluation_run_not_found', 'No such revaluation run.');
    }
    const number = (name: string, fallback: number) =>
      Number(context.query.get(name) ?? String(fallback));
    sendNamed(context, detailWire(context.state, run, number('page', 0), number('size', 25)));
  }),

  route('POST', '/api/v1/accounting/fx-revaluations', async (context) => {
    const access = revaluationAccess(context);
    const { state } = context;
    const raw = await readBody(context.req);
    const periodId = stringField(objectBody(raw, ['fiscal_period_id']), 'fiscal_period_id', {
      required: false,
    });
    if (periodId === null) {
      throw problem(400, 'validation_failed', 'Validation failed.', [
        { field: 'fiscal_period_id', code: 'NotNull', message: 'must not be null' },
      ]);
    }
    if (!UUID.test(periodId)) throw problem(400, 'invalid_json', 'Malformed request body.');
    authorise(access, 'fx_revaluation.run');
    sendIdempotent(
      context,
      raw,
      () => {
        const period = periodOr404(state, periodId.toLowerCase());
        const refusal = PERIOD_REFUSALS[period.status];
        if (refusal !== undefined) throw problem(409, refusal, 'The period is not open.');
        const today = businessDateIsoOf(state, access.organisation.id);
        if (today === null || period.endDate > today) {
          throw problem(
            409,
            'accounting.fx_revaluation_period_not_ended',
            'The period has not ended.',
          );
        }
        const functional = access.organisation.baseCurrencyCode;
        const plan = revaluationPlan(state, period, functional);
        const missing = missingCurrencies(plan);
        if (missing.length > 0) {
          throw problem(
            409,
            'accounting.fx_revaluation_closing_rate_missing',
            `No approved closing rate on ${period.endDate} for ${missing.join(', ')}.`,
          );
        }
        const gainLoss = chartOf(state).find(
          (account) => account.designation === 'FX_REVALUATION' && account.status === 'ACTIVE',
        );
        if (!gainLoss && plan.some((line) => adjustmentOf(line) !== BigInt(0))) {
          throw problem(
            422,
            'accounting.fx_revaluation_account_missing',
            'No active account holds FX_REVALUATION.',
          );
        }
        const run = postRevaluation(
          state,
          period,
          plan,
          gainLoss?.id ?? null,
          functional,
          access.claims.userId,
          today,
        );
        return detailWire(context.state, run, 0, run.lines.length);
      },
      201,
    );
  }),
];
