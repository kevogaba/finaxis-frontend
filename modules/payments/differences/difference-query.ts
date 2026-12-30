import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { PROBLEMS, type Problem } from './difference-contract';

export const DIFFERENCES_API = '/api/v1/reconciliation-exceptions';

export interface DifferenceQuery {
  accountId?: string;
  problem?: Problem;
  /** The list shows what is still to settle unless asked for the rest. */
  status: 'OPEN' | 'RESOLVED';
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseDifferenceQuery(params: URLSearchParams): DifferenceQuery {
  const query: DifferenceQuery = {
    status: params.get('status') === 'RESOLVED' ? 'RESOLVED' : 'OPEN',
    ...parsePaging(params, 20),
  };
  const accountId = params.get('settlement_account_id');
  if (accountId !== null && UUID_PATTERN.test(accountId)) query.accountId = accountId;
  const problem = PROBLEMS.find((value) => value === params.get('reason'));
  if (problem) query.problem = problem;
  return query;
}

export const differencesApi = ({ accountId, problem, status, page, size }: DifferenceQuery) =>
  `${DIFFERENCES_API}${toQueryString({
    settlement_account_id: accountId,
    reason: problem,
    status,
    page,
    size,
  })}`;
