import { parsePaging } from '@/lib/api/paging';
import { FISCAL_PERIOD_STATUSES } from '../reference-data';

/** The years and periods default size: 20 is in `PAGE_SIZES`, and the backend's 25 is not. */
export const DEFAULT_FISCAL_PAGE_SIZE = 20;

/** The close-request history's default size (contract C.1: the history is a smaller table). */
export const DEFAULT_CLOSE_REQUEST_PAGE_SIZE = 10;

/** URL → years list query (`page`, `size`); a non-listed size or a bad page falls back. */
export function parseYearsQuery(params: URLSearchParams): { page: number; size: number } {
  return parsePaging(params, DEFAULT_FISCAL_PAGE_SIZE);
}

/** URL → a year's periods query. An unknown `status` is ignored (all statuses), never an error. */
export function parsePeriodsQuery(params: URLSearchParams): {
  page: number;
  size: number;
  status: string | null;
} {
  const status = params.get('status');
  return {
    ...parsePaging(params, DEFAULT_FISCAL_PAGE_SIZE),
    status: FISCAL_PERIOD_STATUSES.find((entry) => entry.value === status)?.value ?? null,
  };
}

/** URL → close-request history query (`page`, `size`). */
export function parseHistoryQuery(params: URLSearchParams): { page: number; size: number } {
  return parsePaging(params, DEFAULT_CLOSE_REQUEST_PAGE_SIZE);
}
