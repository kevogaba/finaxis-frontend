import { parsePaging } from '@/lib/api/paging';
import { UUID_PATTERN } from '@/lib/api/wire';

export const FX_REVALUATIONS = '/api/v1/accounting/fx-revaluations';
const DEFAULT_PAGE_SIZE = 10;

export interface RunsQuery {
  periodId: string | null;
  page: number;
  size: number;
}

/** URL (`fiscal_period_id`, `page`, `size`) to the run list's query; a junk period is ignored. */
export function parseRunsQuery(params: URLSearchParams): RunsQuery {
  const period = params.get('fiscal_period_id');
  return {
    ...parsePaging(params, DEFAULT_PAGE_SIZE),
    periodId: period !== null && UUID_PATTERN.test(period) ? period.toLowerCase() : null,
  };
}

/** URL (`page`, `size`) to the page of a run's lines. */
export const parseRunLinesQuery = (params: URLSearchParams) =>
  parsePaging(params, DEFAULT_PAGE_SIZE);
