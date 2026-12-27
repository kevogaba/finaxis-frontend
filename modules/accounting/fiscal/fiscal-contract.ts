import { z } from 'zod';
import {
  actorRefSchema,
  businessDateSchema,
  instantSchema,
  pageSchema,
  uuidSchema,
} from '@/lib/api/wire';

/**
 * Wire shapes for the fiscal calendar (contract C.3). Enum fields (`status`, `kind`, `pattern`) are
 * open strings: a value the backend adds parses and displays as `Unknown (VALUE)` (see
 * reference-data). Dates stay `dd-MM-yyyy` wire strings (`businessDateSchema`, never `new Date`);
 * datetimes are `instantSchema` (any offset). The camelCase transform lives only here.
 */

/**
 * `FiscalYearStatusResponse`: derived on every read. `periods_by_status` keys are the enum names
 * (not snake-cased) and every status is present, zero included.
 */
const fiscalYearStatusWireSchema = z.object({
  period_count: z.number().int(),
  covered_days: z.number().int(),
  year_days: z.number().int(),
  fully_divided: z.boolean(),
  closed: z.boolean(),
  locked: z.boolean(),
  periods_by_status: z.record(z.string(), z.number().int()),
});

const fiscalYearStatusSchema = fiscalYearStatusWireSchema.transform((status) => ({
  periodCount: status.period_count,
  coveredDays: status.covered_days,
  yearDays: status.year_days,
  fullyDivided: status.fully_divided,
  closed: status.closed,
  locked: status.locked,
  periodsByStatus: status.periods_by_status,
}));

/** `FiscalYearResponse`. */
const fiscalYearWireSchema = z.object({
  id: uuidSchema,
  code: z.string(),
  name: z.string(),
  start_date: businessDateSchema,
  end_date: businessDateSchema,
  status: fiscalYearStatusSchema,
});

export const fiscalYearSchema = fiscalYearWireSchema.transform((year) => ({
  id: year.id,
  code: year.code,
  name: year.name,
  startDate: year.start_date,
  endDate: year.end_date,
  status: year.status,
}));

export type FiscalYear = z.output<typeof fiscalYearSchema>;

/** An offset page (`ApiPage`, contract A.2) of fiscal years, newest first. */
export const fiscalYearPageSchema = pageSchema(fiscalYearSchema);

/** `FiscalPeriodResponse`. */
const fiscalPeriodWireSchema = z.object({
  id: uuidSchema,
  fiscal_year_id: uuidSchema,
  number: z.number().int(),
  name: z.string(),
  start_date: businessDateSchema,
  end_date: businessDateSchema,
  status: z.string(),
  /** Who last closed it, on the period's own read only; they may neither reopen nor lock it. */
  closed_by: actorRefSchema,
});

export const fiscalPeriodSchema = fiscalPeriodWireSchema.transform((period) => ({
  id: period.id,
  fiscalYearId: period.fiscal_year_id,
  number: period.number,
  name: period.name,
  startDate: period.start_date,
  endDate: period.end_date,
  status: period.status,
  closedBy: period.closed_by,
}));

export type FiscalPeriod = z.output<typeof fiscalPeriodSchema>;

/** An offset page of a year's periods, in date order. */
export const fiscalPeriodPageSchema = pageSchema(fiscalPeriodSchema);

/** `YearEndClosePreviewResponse`: what closing the year's last period would post (contract 3.1). */
const closePreviewWireSchema = z.object({
  fiscal_year_id: uuidSchema,
  as_of: businessDateSchema,
  functional_currency_code: z.string(),
  retained_earnings_designated: z.boolean(),
  scopes: z.array(
    z.object({
      branch_id: uuidSchema.nullable(),
      accounts_cleared: z.number().int(),
      net_earnings: z.string().regex(/^-?\d+(\.\d+)?$/),
      retained_earnings_side: z.string().nullable(),
    }),
  ),
});

export const closePreviewSchema = closePreviewWireSchema.transform((preview) => ({
  fiscalYearId: preview.fiscal_year_id,
  asOf: preview.as_of,
  functionalCurrencyCode: preview.functional_currency_code,
  retainedEarningsDesignated: preview.retained_earnings_designated,
  scopes: preview.scopes.map((scope) => ({
    /** `null` is the journals that name no branch, never "all branches". */
    branchId: scope.branch_id,
    accountsCleared: scope.accounts_cleared,
    /** Credits less debits: positive is a profit, negative a loss. */
    netEarnings: scope.net_earnings,
    retainedEarningsSide: scope.retained_earnings_side,
  })),
}));

export type ClosePreview = z.output<typeof closePreviewSchema>;

/**
 * `FiscalPeriodCloseEvidenceResponse`. The totals are decimal strings kept exact (no `Number`, no
 * rounding); the evidence carries no currency. `GET …/close-evidence` answers `204` (no body) for a
 * period never closed: the caller maps that `undefined` to "never closed" (service).
 */
const decimalSchema = z.string().regex(/^-?\d+(\.\d+)?$/);

const closeEvidenceWireSchema = z.object({
  period_start: businessDateSchema,
  period_end: businessDateSchema,
  business_date: businessDateSchema,
  debit_total: decimalSchema,
  credit_total: decimalSchema,
  accounts_moved: z.number().int(),
  period_end_overridden: z.boolean(),
  accounts_revalued: z.number().int(),
});

export const closeEvidenceSchema = closeEvidenceWireSchema.transform((evidence) => ({
  periodStart: evidence.period_start,
  periodEnd: evidence.period_end,
  businessDate: evidence.business_date,
  debitTotal: evidence.debit_total,
  creditTotal: evidence.credit_total,
  accountsMoved: evidence.accounts_moved,
  periodEndOverridden: evidence.period_end_overridden,
  accountsRevalued: evidence.accounts_revalued,
}));

export type CloseEvidence = z.output<typeof closeEvidenceSchema>;

/**
 * `FiscalPeriodCloseRequestResponse`. `requested_by` and `decided_by` are the actor's user ids (the
 * id `/auth/me` returns as `user_id`); the UI compares them to the caller (R3) and never shows a
 * name (R4).
 */
const closeRequestWireSchema = z.object({
  id: uuidSchema,
  fiscal_period_id: uuidSchema,
  status: z.string(),
  close_before_period_end: z.boolean(),
  request_reason: z.string(),
  requested_by: uuidSchema,
  requested_at: instantSchema,
  decided_by: uuidSchema.nullable(),
  decided_at: instantSchema.nullable(),
  decision_reason: z.string().nullable(),
  row_version: z.number().int(),
});

export const closeRequestSchema = closeRequestWireSchema.transform((request) => ({
  id: request.id,
  fiscalPeriodId: request.fiscal_period_id,
  status: request.status,
  closeBeforePeriodEnd: request.close_before_period_end,
  requestReason: request.request_reason,
  requestedBy: request.requested_by,
  requestedAt: request.requested_at,
  decidedBy: request.decided_by,
  decidedAt: request.decided_at,
  decisionReason: request.decision_reason,
  rowVersion: request.row_version,
}));

export type CloseRequest = z.output<typeof closeRequestSchema>;

/** An offset page of a period's close requests, newest first. */
export const closeRequestPageSchema = pageSchema(closeRequestSchema);

/** `FiscalPeriodCloseReadinessResponse`: the code of everything that would refuse the close now. */
export const closeReadinessSchema = z
  .object({ ready: z.boolean(), problems: z.array(z.object({ code: z.string() })) })
  .transform((wire) => wire.problems.map((problem) => problem.code));
