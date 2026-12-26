import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { REQUEST_STATUSES, type RequestStatus } from './request-contract';

export const DEFAULT_REQUEST_PAGE_SIZE = 20;

export interface ShareRequestQuery {
  /** Always one: a reader sees what waits, or what was decided one way. */
  status: RequestStatus;
  page: number;
  size: number;
}

/** URL to validated query: what waits for a decision unless it names another status. */
export const parseShareRequestQuery = (params: URLSearchParams): ShareRequestQuery => ({
  status: REQUEST_STATUSES.find((value) => value === params.get('status')) ?? 'PENDING',
  ...parsePaging(params, DEFAULT_REQUEST_PAGE_SIZE),
});

export const shareRequestQueryString = ({ status, page, size }: ShareRequestQuery): string =>
  toQueryString({ status, page, size });
