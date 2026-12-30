import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UNDO_STATUSES, type UndoStatus } from './undo-contract';

export const UNDO_REQUESTS_API = '/api/v1/receipt-reversals';

export interface UndoQuery {
  status?: UndoStatus;
  receiptId?: string;
  page: number;
  size: number;
}

/** URL to validated query. A value that isn't one the platform takes is dropped, never sent. */
export function parseUndoQuery(params: URLSearchParams): UndoQuery {
  const query: UndoQuery = parsePaging(params, 20);
  const status = UNDO_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  return query;
}

export const undoListApiPath = ({ status, receiptId, page, size }: UndoQuery): string =>
  `${UNDO_REQUESTS_API}${toQueryString({ status, receipt_id: receiptId, page, size })}`;
