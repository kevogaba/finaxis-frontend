import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';

/** The version list's page size by default (the page sizes are `lib/api/paging.ts`'s). */
export const DEFAULT_DATA_KEY_PAGE_SIZE = 10;

/** The list's query, parsed from the URL: zero-based page and the page size. */
export interface DataKeyListQuery {
  page: number;
  size: number;
}

export function parseDataKeyListQuery(params: URLSearchParams): DataKeyListQuery {
  return parsePaging(params, DEFAULT_DATA_KEY_PAGE_SIZE);
}

/** The platform's list path for one institution's key versions, newest first. */
export function dataKeyListApiPath(tenantId: string, query: DataKeyListQuery): string {
  return `/api/v1/platform/tenants/${tenantId}/data-keys${toQueryString({
    page: query.page,
    size: query.size,
  })}`;
}
