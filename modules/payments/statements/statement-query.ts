import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import {
  LINE_RESULTS,
  STATEMENT_STATUSES,
  type LineResult,
  type StatementStatus,
} from './statement-contract';

export const STATEMENTS_API = '/api/v1/tenant/statement-imports';

export interface StatementQuery {
  accountId?: string;
  status?: StatementStatus;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseStatementQuery(params: URLSearchParams): StatementQuery {
  const query: StatementQuery = parsePaging(params, 20);
  const accountId = params.get('settlement_account_id');
  if (accountId !== null && UUID_PATTERN.test(accountId)) query.accountId = accountId;
  const status = STATEMENT_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  return query;
}

export const statementsApi = ({ accountId, status, page, size }: StatementQuery): string =>
  `${STATEMENTS_API}${toQueryString({ settlement_account_id: accountId, status, page, size })}`;

export interface LineQuery {
  result?: LineResult;
  page: number;
  size: number;
}

export function parseLineQuery(params: URLSearchParams): LineQuery {
  const query: LineQuery = parsePaging(params, 20);
  const result = LINE_RESULTS.find((value) => value === params.get('match_status'));
  if (result) query.result = result;
  return query;
}

export const statementLinesApi = (statementId: string, { result, page, size }: LineQuery): string =>
  `${STATEMENTS_API}/${statementId}/lines${toQueryString({ match_status: result, page, size })}`;
