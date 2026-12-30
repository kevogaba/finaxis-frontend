import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { TILL_STATUSES, type TillStatus } from './till-contract';

export interface TillQuery {
  status?: TillStatus;
  branchId?: string;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseTillQuery(params: URLSearchParams): TillQuery {
  const query: TillQuery = parsePaging(params, 20);
  const status = TILL_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  const branchId = params.get('branch_id');
  if (branchId !== null && UUID_PATTERN.test(branchId)) query.branchId = branchId;
  return query;
}

export const tillListApiPath = ({ status, branchId, page, size }: TillQuery): string =>
  `/api/v1/tills${toQueryString({ status, branch_id: branchId, page, size })}`;
