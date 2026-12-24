import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { BYLAW_STATUSES, type BylawStatus } from './bylaw-contract';

export const DEFAULT_BYLAW_PAGE_SIZE = 10;

/** The list's query, parsed from the URL. An unknown status is dropped, never sent. */
export interface BylawListQuery {
  status?: BylawStatus;
  page: number;
  size: number;
}

export function parseBylawListQuery(params: URLSearchParams): BylawListQuery {
  const query: BylawListQuery = { ...parsePaging(params, DEFAULT_BYLAW_PAGE_SIZE) };
  const status = BYLAW_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  return query;
}

export function bylawListApiPath(query: BylawListQuery): string {
  return `/api/v1/tenant/bylaws${toQueryString({
    status: query.status,
    page: query.page,
    size: query.size,
  })}`;
}
