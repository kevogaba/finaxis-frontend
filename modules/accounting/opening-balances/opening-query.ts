import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { OPENING_BATCH_STATUSES } from '../reference-data';

export const DEFAULT_OPENING_PAGE_SIZE = 10;
export const DEFAULT_OPENING_LINE_PAGE_SIZE = 20;

export interface OpeningBatchListQuery {
  status?: string;
  page: number;
  size: number;
}

/** URL (`status`, `page`, `size`) to the validated query. An unknown status is dropped, never sent. */
export function parseOpeningBatchListQuery(params: URLSearchParams): OpeningBatchListQuery {
  const status = OPENING_BATCH_STATUSES.find((entry) => entry.value === params.get('status'));
  return {
    ...parsePaging(params, DEFAULT_OPENING_PAGE_SIZE),
    ...(status === undefined ? {} : { status: status.value }),
  };
}

/** The record's own lines table: `page` and `size` in its URL. */
export function parseOpeningLinePaging(params: URLSearchParams): { page: number; size: number } {
  return parsePaging(params, DEFAULT_OPENING_LINE_PAGE_SIZE);
}

export function openingBatchListQueryString(query: OpeningBatchListQuery): string {
  return toQueryString({ status: query.status, page: query.page, size: query.size });
}
