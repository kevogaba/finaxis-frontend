import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { CHEQUES_API } from '../cheques/cheque-query';
import { WRITTEN_STATUSES, type WrittenStatus } from './written-cheque-contract';

export interface WrittenChequeQuery {
  status?: WrittenStatus;
  branchId?: string;
  /** Whose payout it is for; no list's address names one. */
  memberId?: string;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseWrittenChequeQuery(params: URLSearchParams): WrittenChequeQuery {
  const query: WrittenChequeQuery = parsePaging(params, 20);
  const status = WRITTEN_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  const branchId = params.get('branch_id');
  if (branchId !== null && UUID_PATTERN.test(branchId)) query.branchId = branchId;
  return query;
}

export const writtenChequesApi = (query: WrittenChequeQuery): string =>
  `${CHEQUES_API}${toQueryString({
    direction: 'OUT',
    status: query.status,
    branch_id: query.branchId,
    member_id: query.memberId,
    page: query.page,
    size: query.size,
  })}`;
