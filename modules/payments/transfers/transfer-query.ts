import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { TRANSFER_STATUSES, type TransferStatus } from './transfer-contract';

export const TRANSFERS_API = '/api/v1/cash-transfers';

export interface TransferQuery {
  status?: TransferStatus;
  /** Those from or to one till. Not in the address of any page. */
  tillId?: string;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseTransferQuery(params: URLSearchParams): TransferQuery {
  const query: TransferQuery = parsePaging(params, 20);
  const status = TRANSFER_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  return query;
}

export const transferListApiPath = ({ status, tillId, page, size }: TransferQuery): string =>
  `${TRANSFERS_API}${toQueryString({ status, till_id: tillId, page, size })}`;
