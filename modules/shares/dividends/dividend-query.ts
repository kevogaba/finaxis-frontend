import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { PAYOUT_ROUTES } from '@/modules/administration/bylaws/bylaw-contract';
import { DIVIDEND_STATUSES, type DividendStatus } from './dividend-contract';

export const DEFAULT_DIVIDEND_PAGE_SIZE = 10;
export const DEFAULT_ALLOCATION_PAGE_SIZE = 20;

export interface DividendListQuery {
  status?: DividendStatus;
  page: number;
  size: number;
}

/** URL to validated query. An unknown status is dropped, never sent. */
export function parseDividendListQuery(params: URLSearchParams): DividendListQuery {
  const status = DIVIDEND_STATUSES.find((value) => value === params.get('status'));
  return { ...parsePaging(params, DEFAULT_DIVIDEND_PAGE_SIZE), ...(status ? { status } : {}) };
}

export interface AllocationQuery {
  route?: (typeof PAYOUT_ROUTES)[number];
  page: number;
  size: number;
}

export function parseAllocationQuery(params: URLSearchParams): AllocationQuery {
  const route = PAYOUT_ROUTES.find((value) => value === params.get('payout_route'));
  return { ...parsePaging(params, DEFAULT_ALLOCATION_PAGE_SIZE), ...(route ? { route } : {}) };
}

export const allocationQueryString = ({ route, page, size }: AllocationQuery): string =>
  toQueryString({ payout_route: route, page, size });
