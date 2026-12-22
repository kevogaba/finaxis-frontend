import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import {
  AUTHORITY_LIMIT_STATUSES,
  AUTHORITY_OPERATION_CLASSES,
  AUTHORITY_SUBJECT_TYPES,
  type AuthorityLimitStatus,
  type AuthorityOperationClass,
  type AuthoritySubjectType,
} from './authority-limit-contract';

export const DEFAULT_AUTHORITY_LIMIT_PAGE_SIZE = 10;

/** The list's query, parsed from the URL. Unknown filter values are dropped, never sent. */
export interface AuthorityLimitListQuery {
  subjectType?: AuthoritySubjectType;
  operationClass?: AuthorityOperationClass;
  status?: AuthorityLimitStatus;
  page: number;
  size: number;
}

/** URL (`subject`, `act`, `status`, `page`, `size`) to the validated query. */
export function parseAuthorityLimitListQuery(params: URLSearchParams): AuthorityLimitListQuery {
  const query: AuthorityLimitListQuery = {
    ...parsePaging(params, DEFAULT_AUTHORITY_LIMIT_PAGE_SIZE),
  };
  const subjectType = AUTHORITY_SUBJECT_TYPES.find((value) => value === params.get('subject'));
  if (subjectType) query.subjectType = subjectType;
  const operationClass = AUTHORITY_OPERATION_CLASSES.find((value) => value === params.get('act'));
  if (operationClass) query.operationClass = operationClass;
  const status = AUTHORITY_LIMIT_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  return query;
}

export function authorityLimitListApiPath(query: AuthorityLimitListQuery): string {
  return `/api/v1/tenant/authority-limits${toQueryString({
    subject_type: query.subjectType,
    operation_class: query.operationClass,
    status: query.status,
    page: query.page,
    size: query.size,
  })}`;
}
