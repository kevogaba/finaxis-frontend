import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { EXCHANGE_RATE_STATUSES } from '../reference-data';

export const BALANCE_WATCH_THRESHOLDS = '/api/v1/accounting/balance-watch-thresholds';
/** A threshold's statuses are an exchange rate's. */
export const THRESHOLD_STATUSES = EXCHANGE_RATE_STATUSES;

/** What the list asks for. The platform filters by status only. */
export interface ThresholdsQuery {
  status: string | null;
  page: number;
  size: number;
}

/** URL (`status`, `page`, `size`) to the validated query. */
export function parseThresholdsQuery(params: URLSearchParams): ThresholdsQuery {
  const status = params.get('status');
  return {
    ...parsePaging(params, 10),
    status: THRESHOLD_STATUSES.find((entry) => entry.value === status)?.value ?? null,
  };
}

export function thresholdsApiPath({ status, page, size }: ThresholdsQuery): string {
  return `${BALANCE_WATCH_THRESHOLDS}${toQueryString({ status: status ?? undefined, page, size })}`;
}
