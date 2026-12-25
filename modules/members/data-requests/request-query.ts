import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';

const DEFAULT_PAGE_SIZE = 20;
export const REQUEST_STATUSES = ['OPEN', 'COMPLETED', 'REFUSED'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
/** The filter's value for open requests past their due date. */
export const OVERDUE = 'OVERDUE';

export interface DataRequestQuery {
  /** Always one: unfiltered, the platform puts the oldest answered requests first. */
  status: RequestStatus;
  overdue: boolean;
  page: number;
  size: number;
}

/** URL to validated query: open requests unless it names another status. */
export function parseDataRequestQuery(params: URLSearchParams): DataRequestQuery {
  const status = params.get('status');
  return {
    status: REQUEST_STATUSES.find((value) => value === status) ?? 'OPEN',
    overdue: status === OVERDUE,
    ...parsePaging(params, DEFAULT_PAGE_SIZE),
  };
}

export const PATH = '/api/v1/data-subject-requests';

export const dataRequestListPath = (query: DataRequestQuery) =>
  `${PATH}${toQueryString({
    status: query.status,
    overdue: query.overdue ? 'true' : undefined,
    page: query.page,
    size: query.size,
  })}`;
