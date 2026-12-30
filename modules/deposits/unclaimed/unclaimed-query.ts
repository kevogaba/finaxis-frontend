import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { CASE_STATUSES, type CaseStatus } from './unclaimed-contract';

const CASE_PAGE_SIZE = 20;
export const UNCLAIMED_API = '/api/v1/deposits/unclaimed-savings';

export interface UnclaimedQuery {
  status?: CaseStatus;
  page: number;
  size: number;
}

/** URL to validated query. */
export const parseUnclaimedQuery = (params: URLSearchParams): UnclaimedQuery => ({
  status: CASE_STATUSES.find((value) => value === params.get('status')),
  ...parsePaging(params, CASE_PAGE_SIZE),
});

export const unclaimedApiPath = ({ status, page, size }: UnclaimedQuery): string =>
  `${UNCLAIMED_API}${toQueryString({ status, page, size })}`;
