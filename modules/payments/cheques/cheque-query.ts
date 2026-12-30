import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { RECEIVED_STATUSES, type ReceivedStatus } from './cheque-contract';

export const CHEQUES_API = '/api/v1/cheques';

export interface ChequeQuery {
  status?: ReceivedStatus;
  branchId?: string;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseChequeQuery(params: URLSearchParams): ChequeQuery {
  const query: ChequeQuery = parsePaging(params, 20);
  const status = RECEIVED_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  const branchId = params.get('branch_id');
  if (branchId !== null && UUID_PATTERN.test(branchId)) query.branchId = branchId;
  return query;
}

/** Cheques members paid with alone: the institution's own belong to its payouts. */
export const receivedChequesApiPath = ({ status, branchId, page, size }: ChequeQuery): string =>
  `${CHEQUES_API}${toQueryString({ direction: 'IN', status, branch_id: branchId, page, size })}`;
