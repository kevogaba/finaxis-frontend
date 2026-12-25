import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { REGISTER_STATUSES, type RegisterStatus } from './member-contract';

export const DEFAULT_REGISTER_PAGE_SIZE = 20;

export interface RegisterQuery {
  /** Always one status: the platform lists drafts too when none is named. */
  status: RegisterStatus;
  branchId?: string;
  page: number;
  size: number;
}

/** The register's query, or the same for the applications, which are the drafts. */
export type MemberListQuery = Omit<RegisterQuery, 'status'> & {
  status: RegisterStatus | 'DRAFT';
  /** Only the members the caller captured. */
  capturedByMe?: boolean;
};

/** URL to validated query: a status that is not the register's reads as Active, never as drafts. */
export function parseRegisterQuery(params: URLSearchParams): RegisterQuery {
  const query: RegisterQuery = {
    status: REGISTER_STATUSES.find((value) => value === params.get('status')) ?? 'ACTIVE',
    ...parsePaging(params, DEFAULT_REGISTER_PAGE_SIZE),
  };
  const branchId = params.get('branch_id');
  if (branchId && UUID_PATTERN.test(branchId)) query.branchId = branchId;
  return query;
}

export function registerApiPath(query: MemberListQuery): string {
  return `/api/v1/members${toQueryString({
    branch_id: query.branchId,
    status: query.status,
    captured_by_me: query.capturedByMe ? 'true' : undefined,
    page: query.page,
    size: query.size,
  })}`;
}
