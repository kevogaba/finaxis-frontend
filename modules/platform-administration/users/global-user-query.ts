import { parseListSort, sortQuery, type ListSort } from '@/lib/api/list-sort';
import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { USER_STATUSES, type UserStatus } from '@/modules/administration/users/user-contract';
import { GLOBAL_USER_SORT_FIELDS, type GlobalUserSortField } from './global-user-contract';

export const DEFAULT_GLOBAL_USER_PAGE_SIZE = 10;
export const DEFAULT_GLOBAL_USER_SORT: ListSort<GlobalUserSortField> = {
  by: 'createdAt',
  dir: 'DESC',
};

export interface GlobalUserListQuery {
  q?: string;
  userStatus?: UserStatus;
  /** Accounts holding a membership in this organisation, whatever its status. */
  organisationId?: string;
  sort: ListSort<GlobalUserSortField>;
  page: number;
  size: number;
}

/** URL → validated directory query. Unknown statuses, ids and sort fields are dropped, never sent:
 * an unknown `sort_by` is a backend 400 (BG-26). */
export function parseGlobalUserListQuery(params: URLSearchParams): GlobalUserListQuery {
  const query: GlobalUserListQuery = {
    ...parsePaging(params, DEFAULT_GLOBAL_USER_PAGE_SIZE),
    sort: parseListSort(params, GLOBAL_USER_SORT_FIELDS, DEFAULT_GLOBAL_USER_SORT),
  };
  const q = params.get('q')?.trim().slice(0, 100);
  if (q) query.q = q;
  const userStatus = USER_STATUSES.find((value) => value === params.get('userStatus'));
  if (userStatus) query.userStatus = userStatus;
  const organisationId = params.get('organisationId');
  if (organisationId && UUID_PATTERN.test(organisationId)) {
    query.organisationId = organisationId.toLowerCase();
  }
  return query;
}

export function hasGlobalUserFilters(query: GlobalUserListQuery): boolean {
  return Boolean(query.q ?? query.userStatus ?? query.organisationId);
}

export function globalUserListApiPath(query: GlobalUserListQuery): string {
  return `/api/v1/platform/users${toQueryString({
    q: query.q,
    user_status: query.userStatus,
    organisation_id: query.organisationId,
    ...sortQuery(query.sort),
    page: query.page,
    size: query.size,
  })}`;
}
