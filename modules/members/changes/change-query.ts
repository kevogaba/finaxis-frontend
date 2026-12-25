import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { DEFAULT_REGISTER_PAGE_SIZE } from '../register/member-query';

export const CHANGES_PATH = '/members/changes';

export const CHANGE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const;
export type ChangeStatus = (typeof CHANGE_STATUSES)[number];

export interface ChangeQuery {
  /** Always one: the platform lists one at a time. */
  status: ChangeStatus;
  page: number;
  size: number;
}

/** URL to validated query: what waits for a decision unless it names another status. */
export const parseChangeQuery = (params: URLSearchParams): ChangeQuery => ({
  status: CHANGE_STATUSES.find((value) => value === params.get('status')) ?? 'PENDING',
  ...parsePaging(params, DEFAULT_REGISTER_PAGE_SIZE),
});

export const changeQueuePath = (query: ChangeQuery) =>
  `/api/v1/member-changes${toQueryString({ ...query })}`;

export const changeHref = (memberId: string, changeId: string) =>
  `/members/${memberId}/changes/${changeId}`;
