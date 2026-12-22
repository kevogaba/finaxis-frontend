import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';

/** The binding history's page size by default (the page sizes are `lib/api/paging.ts`'s). */
export const DEFAULT_BINDING_PAGE_SIZE = 10;

/** The history's query, parsed from the URL; `status` is set only for the pending-request check. */
export interface BindingListQuery {
  page: number;
  size: number;
  status?: 'PENDING_APPROVAL';
}

export function parseBindingListQuery(params: URLSearchParams): BindingListQuery {
  return parsePaging(params, DEFAULT_BINDING_PAGE_SIZE);
}

/** The platform's list path for one institution's bindings, newest request first. */
export function bindingListApiPath(tenantId: string, query: BindingListQuery): string {
  return `/api/v1/platform/tenants/${tenantId}/regulatory-bindings${toQueryString({
    page: query.page,
    size: query.size,
    status: query.status,
  })}`;
}
