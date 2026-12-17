import { parseCursorPaging } from '@/lib/api/cursor-paging';

/** The chart's default page size: 25 is not in `PAGE_SIZES`, so the list defaults to 20. */
export const DEFAULT_CHART_PAGE_SIZE = 20;

export interface ChartQuery {
  /** The last account code of the previous page, or `null` for the first page. */
  cursor: string | null;
  /** Cursors of the pages before this one (`''` is the first page). */
  trail: readonly string[];
  size: number;
  /** `true`: control accounts only; `false`: the others; `null`: all accounts. */
  control: boolean | null;
  /** The `trail` in the URL was not a bounded JSON string array; the list shows a note. */
  malformed: boolean;
}

/** URL → chart list query. An unknown `control` value is ignored (all accounts), never an error. */
export function parseChartQuery(params: URLSearchParams): ChartQuery {
  const paging = parseCursorPaging(params, DEFAULT_CHART_PAGE_SIZE);
  const control = params.get('control');
  return {
    cursor: paging.cursor,
    trail: paging.trail,
    size: paging.size,
    control: control === 'true' ? true : control === 'false' ? false : null,
    malformed: paging.malformed,
  };
}
