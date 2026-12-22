import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { isoToBusinessDate } from '@/lib/business-date';
import { UUID_PATTERN } from '@/lib/api/wire';
import { CLOSURE_STATUSES, type ClosureStatus } from './business-calendar-contract';

export const CALENDAR_TABS = ['closures', 'holidays'] as const;
export type CalendarTab = (typeof CALENDAR_TABS)[number];

export const DEFAULT_CALENDAR_PAGE_SIZE = 10;

/**
 * The closures list's query, parsed from the URL. Dates are `yyyy-MM-dd`, as the date inputs hold
 * them.
 */
export interface ClosureListQuery {
  branchId?: string;
  status?: ClosureStatus;
  from?: string;
  to?: string;
  page: number;
  size: number;
}

export interface HolidayListQuery {
  from?: string;
  to?: string;
  page: number;
  size: number;
}

/** A URL date the platform can read; anything else is dropped rather than sent. */
function isoParam(params: URLSearchParams, name: string): string | undefined {
  const raw = params.get(name);
  if (raw === null || raw === '') return undefined;
  return isoToBusinessDate(raw) === null ? undefined : raw;
}

export function parseCalendarTab(params: URLSearchParams): CalendarTab {
  return params.get('tab') === 'holidays' ? 'holidays' : 'closures';
}

export function parseClosureListQuery(params: URLSearchParams): ClosureListQuery {
  const query: ClosureListQuery = { ...parsePaging(params, DEFAULT_CALENDAR_PAGE_SIZE) };
  const branchId = params.get('branch_id');
  if (branchId !== null && UUID_PATTERN.test(branchId)) query.branchId = branchId;
  const status = CLOSURE_STATUSES.find((value) => value === params.get('status'));
  if (status) query.status = status;
  const from = isoParam(params, 'from');
  if (from) query.from = from;
  const to = isoParam(params, 'to');
  if (to) query.to = to;
  return query;
}

export function parseHolidayListQuery(params: URLSearchParams): HolidayListQuery {
  const from = isoParam(params, 'from');
  const to = isoParam(params, 'to');
  return {
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...parsePaging(params, DEFAULT_CALENDAR_PAGE_SIZE),
  };
}

/** `yyyy-MM-dd` to the platform's `dd-MM-yyyy`, or undefined when it is not a real date. */
function wireDate(iso: string | undefined): string | undefined {
  return iso === undefined ? undefined : (isoToBusinessDate(iso) ?? undefined);
}

export function closureListApiPath(query: ClosureListQuery): string {
  return `/api/v1/tenant/business-calendar/closures${toQueryString({
    branch_id: query.branchId,
    status: query.status,
    from: wireDate(query.from),
    to: wireDate(query.to),
    page: query.page,
    size: query.size,
  })}`;
}

export function holidayListApiPath(query: HolidayListQuery): string {
  return `/api/v1/tenant/business-calendar/holidays${toQueryString({
    from: wireDate(query.from),
    to: wireDate(query.to),
    page: query.page,
    size: query.size,
  })}`;
}

/** `inverted` when the window's end falls before its start (the platform's 400); null otherwise. */
export function calendarWindowProblem(
  from: string | undefined,
  to: string | undefined,
): 'inverted' | null {
  if (from !== undefined && to !== undefined && to < from) return 'inverted';
  return null;
}
