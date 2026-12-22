import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { isoToBusinessDate } from '@/lib/business-date';
import { MARKET_HOLIDAY_STATUSES, type MarketHolidayStatus } from './market-holiday-contract';

/** The list's page size when the URL names none (a size outside `PAGE_SIZES` falls back to it). */
export const DEFAULT_HOLIDAY_PAGE_SIZE = 10;

const MARKET_SHAPE = /^[A-Z]{2}$/;

/**
 * The holiday list's query, parsed from the URL: the market (`market_code`), the status, an inclusive
 * window of holiday dates (`from`, `to`, as `yyyy-MM-dd` from the date inputs) and the page. A value
 * the platform would refuse is dropped rather than sent.
 */
export interface MarketHolidayListQuery {
  market?: string;
  status?: MarketHolidayStatus;
  from?: string;
  to?: string;
  page: number;
  size: number;
}

/** A URL date the platform can read; anything else is dropped. */
function isoParam(params: URLSearchParams, name: string): string | undefined {
  const raw = params.get(name);
  if (raw === null || raw === '') return undefined;
  return isoToBusinessDate(raw) === null ? undefined : raw;
}

export function parseMarketHolidayQuery(params: URLSearchParams): MarketHolidayListQuery {
  const query: MarketHolidayListQuery = { ...parsePaging(params, DEFAULT_HOLIDAY_PAGE_SIZE) };
  const market = params.get('market_code');
  if (market !== null && MARKET_SHAPE.test(market)) query.market = market;
  const status = MARKET_HOLIDAY_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  const from = isoParam(params, 'from');
  if (from) query.from = from;
  const to = isoParam(params, 'to');
  if (to) query.to = to;
  return query;
}

/** `yyyy-MM-dd` to the platform's `dd-MM-yyyy`, or undefined when it is not a real date. */
function wireDate(iso: string | undefined): string | undefined {
  return iso === undefined ? undefined : (isoToBusinessDate(iso) ?? undefined);
}

export function marketHolidayListApiPath(query: MarketHolidayListQuery): string {
  return `/api/v1/platform/market-holidays${toQueryString({
    market_code: query.market,
    status: query.status,
    from: wireDate(query.from),
    to: wireDate(query.to),
    page: query.page,
    size: query.size,
  })}`;
}

/** `inverted` when the window's end falls before its start (the platform's 400); null otherwise. */
export function holidayWindowProblem(
  from: string | undefined,
  to: string | undefined,
): 'inverted' | null {
  if (from !== undefined && to !== undefined && to < from) return 'inverted';
  return null;
}
