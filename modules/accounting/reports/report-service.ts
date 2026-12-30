import 'server-only';
import { cache } from 'react';
import { toWireDate } from '@/lib/accounting/wire-date';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { cashFlowSchema, changesInEquitySchema } from './classified-contract';
import {
  accountBalanceSchema,
  accountRollupSchema,
  balanceSheetSchema,
  incomeStatementSchema,
  ledgerPageSchema,
  trialBalanceSchema,
} from './report-contract';
import { isLedgerCursor, parsePeriodicReportQuery } from './report-query';

export const REPORTS = '/api/v1/accounting/reports';
export const GL_ACCOUNTS = '/api/v1/accounting/gl-accounts';

/**
 * The span a periodic report covers: a fiscal period, or an ISO window. A window is sent as
 * `dd-MM-yyyy` from and to; a period as `fiscal_period_id` alone (the platform refuses both).
 */
export type ReportScope = { fiscalPeriodId: string } | { from: string; to: string };

/** The query a scope and branch send: never both a period and a window, `branch_id` only when set. */
function scopeQuery(scope: ReportScope, branchId: string | null) {
  const span =
    'fiscalPeriodId' in scope
      ? { fiscal_period_id: uuidSchema.parse(scope.fiscalPeriodId) }
      : { from: toWireDate(scope.from), to: toWireDate(scope.to) };
  return { ...span, branch_id: branchId === null ? undefined : uuidSchema.parse(branchId) };
}

/**
 * The trial balance of a period or window (contract F.1). Not paged. `excludeClosing` leaves out the
 * year-end closing journals dated in the window; the platform's default includes them.
 */
export async function getTrialBalance(
  scope: ReportScope,
  branchId: string | null,
  excludeClosing = false,
) {
  return await apiGet(
    `${REPORTS}/trial-balance${toQueryString({
      ...scopeQuery(scope, branchId),
      exclude_closing_journals: excludeClosing ? 'true' : undefined,
    })}`,
    trialBalanceSchema,
  );
}

/**
 * The platform path of the trial balance CSV for our own URL's parameters: a period, or an ISO
 * window, a branch, and whether to leave closing journals out. `null` when they aren't usable.
 */
export function trialBalanceExportPath(params: URLSearchParams): string | null {
  const { scope, branchId } = parsePeriodicReportQuery(params);
  // A branch we can't read must never widen the file to the whole organisation.
  if (params.has('branch_id') && branchId === null) return null;
  if (scope.kind === 'window' && (scope.from === null || scope.to === null)) return null;
  const span =
    scope.kind === 'period'
      ? { fiscalPeriodId: scope.fiscalPeriodId }
      : { from: scope.from ?? '', to: scope.to ?? '' };
  return `${REPORTS}/trial-balance/export${toQueryString({
    ...scopeQuery(span, branchId),
    exclude_closing_journals:
      params.get('exclude_closing_journals') === 'true' ? 'true' : undefined,
  })}`;
}

/**
 * The account roll-up: every node beneath `rootAccountId` (the whole chart when `null`), in code
 * order. `root_account_id` is sent only when set. Not paged.
 */
export async function getAccountRollup(
  scope: ReportScope,
  branchId: string | null,
  rootAccountId: string | null,
) {
  return await apiGet(
    `${REPORTS}/account-rollup${toQueryString({
      ...scopeQuery(scope, branchId),
      root_account_id: rootAccountId === null ? undefined : uuidSchema.parse(rootAccountId),
    })}`,
    accountRollupSchema,
  );
}

/**
 * The income statement of a period or window. Not paged. `comparative` also asks for the same
 * statement a year earlier.
 */
export async function getIncomeStatement(
  scope: ReportScope,
  branchId: string | null,
  comparative = false,
) {
  return await apiGet(
    `${REPORTS}/income-statement${toQueryString({
      ...scopeQuery(scope, branchId),
      comparative: comparative ? 'true' : undefined,
    })}`,
    incomeStatementSchema,
  );
}

/**
 * The balance sheet as of an ISO date, sent as `dd-MM-yyyy`. Not paged. `comparative` also asks for
 * the same sheet a year earlier.
 */
export async function getBalanceSheet(asOf: string, branchId: string | null, comparative = false) {
  return await apiGet(
    `${REPORTS}/balance-sheet${toQueryString({
      as_of: toWireDate(asOf),
      branch_id: branchId === null ? undefined : uuidSchema.parse(branchId),
      comparative: comparative ? 'true' : undefined,
    })}`,
    balanceSheetSchema,
  );
}

export interface ClassifiedStatementOptions {
  comparative: boolean;
  /** A language of the pack; `null` leaves the choice to the platform, which uses the pack's default. */
  languageCode: string | null;
}

function classifiedQuery(
  scope: ReportScope,
  branchId: string | null,
  { comparative, languageCode }: ClassifiedStatementOptions,
) {
  return toQueryString({
    ...scopeQuery(scope, branchId),
    comparative: comparative ? 'true' : undefined,
    language_code: languageCode ?? undefined,
  });
}

/** The cash flow statement of a period or window. Not paged: a row per line of the pack. */
export async function getCashFlow(
  scope: ReportScope,
  branchId: string | null,
  options: ClassifiedStatementOptions,
) {
  return await apiGet(
    `${REPORTS}/cash-flow-statement${classifiedQuery(scope, branchId, options)}`,
    cashFlowSchema,
  );
}

/** The changes in equity of a period or window. Not paged: a column per line of the pack. */
export async function getChangesInEquity(
  scope: ReportScope,
  branchId: string | null,
  options: ClassifiedStatementOptions,
) {
  return await apiGet(
    `${REPORTS}/changes-in-equity${classifiedQuery(scope, branchId, options)}`,
    changesInEquitySchema,
  );
}

export interface AccountLedgerQuery {
  accountId: string;
  /** ISO `yyyy-MM-dd`; sent as the wire's `dd-MM-yyyy`. */
  from: string;
  /** ISO `yyyy-MM-dd`; sent as the wire's `dd-MM-yyyy`. */
  to: string;
  branchId: string | null;
  /** The sealed cursor of the page; a token the platform could not have issued is not sent. */
  cursor: string | null;
  size: number;
}

/**
 * One page of an account's ledger, oldest first. The window and `size` are always sent; `branch_id`
 * and `cursor` only when set. The account id is parsed before the path is built.
 */
export async function getAccountLedger(query: AccountLedgerQuery) {
  const accountId = uuidSchema.parse(query.accountId);
  const cursor = query.cursor !== null && isLedgerCursor(query.cursor) ? query.cursor : undefined;
  return await apiGet(
    `${REPORTS}/gl-accounts/${accountId}/ledger${toQueryString({
      from: toWireDate(query.from),
      to: toWireDate(query.to),
      branch_id: query.branchId === null ? undefined : uuidSchema.parse(query.branchId),
      cursor,
      size: query.size,
    })}`,
    ledgerPageSchema,
  );
}

/**
 * An account's balance as of the business date (contract F.1). One read per request; the account id
 * is parsed before the path is built.
 */
export const getAccountBalance = cache(async (accountId: string, branchId: string | null) => {
  const id = uuidSchema.parse(accountId);
  return await apiGet(
    `${GL_ACCOUNTS}/${id}/balance${toQueryString({
      branch_id: branchId === null ? undefined : uuidSchema.parse(branchId),
    })}`,
    accountBalanceSchema,
  );
});

/**
 * Which ledger cursor refusal a problem code names: a forged, foreign, expired or over-long cursor
 * (`invalid`), or one a posting since the last page made stale (`stale`). Both codes are matched with
 * and without the `accounting.` prefix. Anything else is `null`.
 */
export function ledgerCursorRefusal(code: string | null): 'invalid' | 'stale' | null {
  // An account's own statement (shares, deposits) says `statement` where the ledger says `report`.
  const refused = /^(?:accounting\.)?(?:report|statement)_cursor_(invalid|stale)$/.exec(code ?? '');
  if (refused === null) return null;
  return refused[1] === 'stale' ? 'stale' : 'invalid';
}
