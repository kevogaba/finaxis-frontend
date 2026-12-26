import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { SWITCH_REQUEST_STATUSES, type SwitchRequestStatus } from './switch-request-contract';

const DEFAULT_PAGE_SIZE = 10;

/** The list's query, parsed from the URL. An unknown status is dropped, never sent. */
export interface SwitchRequestListQuery {
  status?: SwitchRequestStatus;
  page: number;
  size: number;
}

export function parseSwitchRequestListQuery(params: URLSearchParams): SwitchRequestListQuery {
  const query: SwitchRequestListQuery = { ...parsePaging(params, DEFAULT_PAGE_SIZE) };
  const status = SWITCH_REQUEST_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  return query;
}

export const switchRequestListApiPath = ({ status, page, size }: SwitchRequestListQuery) =>
  `/api/v1/tenant/maker-checker-switch-requests${toQueryString({ status, page, size })}`;
