import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { MEMBER_TYPES, type MemberType } from '@/modules/administration/bylaws/bylaw-contract';
import { REGISTER_STATUSES, type RegisterStatus } from './member-contract';

export const DEFAULT_REGISTER_PAGE_SIZE = 20;

export interface RegisterQuery {
  /** Always one status: the platform lists drafts too when none is named. */
  status: RegisterStatus;
  branchId?: string;
  memberType?: MemberType;
  page: number;
  size: number;
}

/** The register's query, or the same for the applications of one stage. */
export type MemberListQuery = Omit<RegisterQuery, 'status'> & {
  status: string;
  /** Only what the reader started. */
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
  const memberType = MEMBER_TYPES.find((value) => value === params.get('member_type'));
  if (memberType) query.memberType = memberType;
  return query;
}

/** The same for the applications of one status, which the address's own never changes. Only somebody
 * who captures can narrow them to their own. */
export const parseApplicationsQuery = (
  params: URLSearchParams,
  status: string,
  captures: boolean,
): MemberListQuery => ({
  ...parseRegisterQuery(params),
  status,
  capturedByMe: captures && params.get('captured_by_me') === 'true',
});

export function registerApiPath(query: MemberListQuery): string {
  return `/api/v1/members${toQueryString({
    branch_id: query.branchId,
    status: query.status,
    member_type: query.memberType,
    captured_by_me: query.capturedByMe ? 'true' : undefined,
    page: query.page,
    size: query.size,
  })}`;
}
