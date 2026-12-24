import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { APPROPRIATION_STATUSES } from '../reference-data';

export const DEFAULT_APPROPRIATION_PAGE_SIZE = 10;

export interface AppropriationListQuery {
  status?: string;
  page: number;
  size: number;
}

/** URL (`status`, `page`, `size`) to the validated query. An unknown status is dropped, never sent. */
export function parseAppropriationListQuery(params: URLSearchParams): AppropriationListQuery {
  const status = APPROPRIATION_STATUSES.find((entry) => entry.value === params.get('status'));
  return {
    ...parsePaging(params, DEFAULT_APPROPRIATION_PAGE_SIZE),
    ...(status === undefined ? {} : { status: status.value }),
  };
}

export function appropriationListQueryString(query: AppropriationListQuery): string {
  return toQueryString({ status: query.status, page: query.page, size: query.size });
}
