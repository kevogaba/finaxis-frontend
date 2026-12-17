import { toWireDate } from '@/lib/accounting/wire-date';
import { parsePaging } from '@/lib/api/paging';
import { UUID_PATTERN } from '@/lib/api/wire';

/** The ledger's default page size: 20 is in `PAGE_SIZES`. */
export const DEFAULT_LEDGER_PAGE_SIZE = 20;

/** The longest sealed ledger cursor the platform issues (`MAXIMUM_TOKEN_LENGTH`). */
export const LEDGER_CURSOR_MAX_LENGTH = 4096;

/** A sealed ledger cursor: `v1.<base64url payload>.<base64url HMAC>` (contract F.1, Assumption 7). */
const LEDGER_CURSOR_PATTERN = /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

/**
 * True for a cursor the platform could have issued (R7): the `v1` shape, at most 4096 characters.
 * The payload is not decoded here; the platform checks it.
 */
export function isLedgerCursor(value: string): boolean {
  return value.length <= LEDGER_CURSOR_MAX_LENGTH && LEDGER_CURSOR_PATTERN.test(value);
}

/** An ISO `yyyy-MM-dd` calendar date, or `null` for anything else (including `2026-02-30`). */
function isoDate(value: string | null): string | null {
  if (value === null || value === '') return null;
  try {
    toWireDate(value);
    return value;
  } catch {
    return null;
  }
}

/** A lower-case branch or account uuid, or `null` for anything that is not one. */
function uuidOrNull(value: string | null): string | null {
  return value !== null && UUID_PATTERN.test(value) ? value.toLowerCase() : null;
}

/**
 * Which span a periodic report covers: one fiscal period, or an ISO window whose ends may be missing
 * (the page fills them with `completeWindow`).
 */
export type ScopeQuery =
  | { kind: 'period'; fiscalPeriodId: string }
  | { kind: 'window'; from: string | null; to: string | null };

export interface PeriodicReportQuery {
  scope: ScopeQuery;
  /** A lower-case branch uuid, or `null` for no branch filter. */
  branchId: string | null;
}

/**
 * URL → a periodic report's scope (trial balance, income statement, roll-up). A uuid
 * `fiscal_period_id` wins and drops the dates; otherwise the dates are kept only when they are real
 * ISO dates. A junk `fiscal_period_id` is ignored, as the dates were not given.
 */
export function parsePeriodicReportQuery(params: URLSearchParams): PeriodicReportQuery {
  const period = uuidOrNull(params.get('fiscal_period_id'));
  const scope: ScopeQuery =
    period !== null
      ? { kind: 'period', fiscalPeriodId: period }
      : {
          kind: 'window',
          from: isoDate(params.get('from')),
          to: isoDate(params.get('to')),
        };
  return { scope, branchId: uuidOrNull(params.get('branch_id')) };
}

/** URL → the account roll-up's query: the periodic scope plus a uuid `root_account_id`, else `null`. */
export function parseRollupQuery(
  params: URLSearchParams,
): PeriodicReportQuery & { rootAccountId: string | null } {
  return {
    ...parsePeriodicReportQuery(params),
    rootAccountId: uuidOrNull(params.get('root_account_id')),
  };
}

export interface LedgerQuery {
  /** The sealed cursor of the page to show, or `null` for the first page. */
  cursor: string | null;
  size: number;
  /** ISO `yyyy-MM-dd` window ends, `null` when absent or not a calendar date. */
  from: string | null;
  to: string | null;
  /** A lower-case branch uuid, or `null` for no branch filter. */
  branchId: string | null;
  /** The cursor in the URL was not one the platform could issue; the page shows the first page. */
  malformed: boolean;
}

/**
 * URL → the ledger's query. `trail` is never read (R7: one token in the URL). A cursor that is not a
 * `v1` token is malformed and dropped, so no request carries it; an empty one is simply absent.
 */
export function parseLedgerQuery(params: URLSearchParams): LedgerQuery {
  const raw = params.get('cursor');
  const usable = raw === null || raw === '' || isLedgerCursor(raw);
  return {
    cursor: usable && raw ? raw : null,
    size: parsePaging(params, DEFAULT_LEDGER_PAGE_SIZE).size,
    from: isoDate(params.get('from')),
    to: isoDate(params.get('to')),
    branchId: uuidOrNull(params.get('branch_id')),
    malformed: !usable,
  };
}

/** URL → the balance sheet's query: a real ISO `as_of` (or `null`) and the branch. */
export function parseBalanceSheetQuery(params: URLSearchParams): {
  asOf: string | null;
  branchId: string | null;
} {
  return {
    asOf: isoDate(params.get('as_of')),
    branchId: uuidOrNull(params.get('branch_id')),
  };
}
