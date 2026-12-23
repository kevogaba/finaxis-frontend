import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { EXCHANGE_RATE_TOLERANCE_STATUSES } from '../reference-data';

export const EXCHANGE_RATE_TOLERANCES = '/api/v1/accounting/exchange-rate-tolerances';
export const DEFAULT_TOLERANCE_PAGE_SIZE = 10;

/** What the tolerance list asks for. The platform filters by status only. */
export interface TolerancesQuery {
  status: string | null;
  page: number;
  size: number;
}

/** URL (`status`, `page`, `size`) to the validated query. */
export function parseTolerancesQuery(params: URLSearchParams): TolerancesQuery {
  const status = params.get('status');
  return {
    ...parsePaging(params, DEFAULT_TOLERANCE_PAGE_SIZE),
    status: EXCHANGE_RATE_TOLERANCE_STATUSES.find((entry) => entry.value === status)?.value ?? null,
  };
}

export function tolerancesApiPath({ status, page, size }: TolerancesQuery): string {
  return `${EXCHANGE_RATE_TOLERANCES}${toQueryString({ status: status ?? undefined, page, size })}`;
}
