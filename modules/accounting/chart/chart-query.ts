import { parseCursorPaging } from '@/lib/api/cursor-paging';
import {
  ACCOUNT_CLASSES,
  BALANCE_WATCH_KINDS,
  CHART_STATUSES,
  knownValue,
} from '@/modules/accounting/reference-data';

/** The chart's default page size: 25 is not in `PAGE_SIZES`, so the list defaults to 20. */
export const DEFAULT_CHART_PAGE_SIZE = 20;
/** The platform refuses a longer search. */
const SEARCH_MAX = 100;

export interface ChartQuery {
  /** The last account code of the previous page, or `null` for the first page. */
  cursor: string | null;
  /** Cursors of the pages before this one (`''` is the first page). */
  trail: readonly string[];
  size: number;
  /** `true`: control accounts only; `false`: the others; `null`: all accounts. */
  control: boolean | null;
  /** One status, class or watch, or `null` for any. */
  status: string | null;
  accountClass: string | null;
  balanceWatch: string | null;
  /** The start of a code or a part of a name; `null`: every account. */
  search: string | null;
  /** The `trail` in the URL was not a bounded JSON string array; the list shows a note. */
  malformed: boolean;
}

/** The chart from its first account, with nothing left out. */
export const WHOLE_CHART: ChartQuery = {
  cursor: null,
  trail: [],
  size: DEFAULT_CHART_PAGE_SIZE,
  control: null,
  status: null,
  accountClass: null,
  balanceWatch: null,
  search: null,
  malformed: false,
};

/** URL → chart list query. A filter value the chart doesn't know is ignored, never an error. */
export function parseChartQuery(params: URLSearchParams): ChartQuery {
  const paging = parseCursorPaging(params, DEFAULT_CHART_PAGE_SIZE);
  const control = params.get('control');
  const search = params.get('q')?.trim().slice(0, SEARCH_MAX) ?? '';
  return {
    cursor: paging.cursor,
    trail: paging.trail,
    size: paging.size,
    control: control === 'true' ? true : control === 'false' ? false : null,
    status: knownValue(CHART_STATUSES, params.get('status')),
    accountClass: knownValue(ACCOUNT_CLASSES, params.get('account_class')),
    balanceWatch: knownValue(BALANCE_WATCH_KINDS, params.get('balance_watch')),
    search: search === '' ? null : search,
    malformed: paging.malformed,
  };
}

/** Whether the list leaves accounts out. */
export const isChartFiltered = (query: ChartQuery): boolean =>
  query.control !== null ||
  [query.status, query.accountClass, query.balanceWatch, query.search].some(
    (filter) => filter !== null,
  );
