import { parseCursorPaging } from '@/lib/api/cursor-paging';
import { parsePaging } from '@/lib/api/paging';
import { toWireDate } from '@/lib/accounting/wire-date';
import { MANUAL_JOURNAL_STATUSES } from '@/modules/accounting/reference-data';
import { UUID_PATTERN } from '@/lib/api/wire';

/** The journal list's default page size: 20 is in `PAGE_SIZES`. */
export const DEFAULT_JOURNAL_PAGE_SIZE = 20;
/** The revisions tab's default page size. */
export const DEFAULT_REVISION_PAGE_SIZE = 10;

export interface JournalsQuery {
  /** The last journal id of the previous page, or `null` for the first page. */
  cursor: string | null;
  /** Cursors of the pages before this one (`''` is the first page). */
  trail: readonly string[];
  size: number;
  /** A `ManualJournalStatus` the backend lists; any other value is ignored. */
  status: string | null;
  /** ISO `yyyy-MM-dd` window ends, each optional; the service sends them as `dd-MM-yyyy`. */
  from: string | null;
  to: string | null;
  /** The cursor or trail in the URL was not usable; the list shows a note and the first page. */
  malformed: boolean;
  /** `to` is before `from`: both dates are dropped and the list shows a note (R21). */
  rangeInverted: boolean;
}

export interface ApprovalsQuery {
  cursor: string | null;
  trail: readonly string[];
  size: number;
  malformed: boolean;
}

export interface RevisionsQuery {
  page: number;
  size: number;
}

/**
 * Reads a uuid-keyset cursor. A cursor that is not a uuid is malformed: the list drops it and its
 * trail and shows the first page (R22), so no request carries it.
 */
function uuidCursorPaging(params: URLSearchParams, defaultSize: number) {
  const paging = parseCursorPaging(params, defaultSize);
  if (paging.cursor === null || UUID_PATTERN.test(paging.cursor)) {
    return paging;
  }
  return { cursor: null, trail: [], size: paging.size, malformed: true };
}

/** An ISO `yyyy-MM-dd` calendar date, or `null` for anything else (including `2026-02-30`). */
function isoDate(value: string | null): string | null {
  if (value === null || value === '') return null;
  try {
    toWireDate(value);
    return value;
  } catch {
    return null;
  }
}

/** URL → the manual journal list query. Unknown statuses and dates are ignored, never an error. */
export function parseJournalsQuery(params: URLSearchParams): JournalsQuery {
  const paging = uuidCursorPaging(params, DEFAULT_JOURNAL_PAGE_SIZE);
  const status = params.get('status');
  const knownStatus = MANUAL_JOURNAL_STATUSES.some((entry) => entry.value === status);
  const from = isoDate(params.get('from'));
  const to = isoDate(params.get('to'));
  // ISO dates compare as strings, so an inverted window is `to < from` without a Date.
  const rangeInverted = from !== null && to !== null && to < from;
  return {
    cursor: paging.cursor,
    trail: paging.trail,
    size: paging.size,
    status: knownStatus ? status : null,
    from: rangeInverted ? null : from,
    to: rangeInverted ? null : to,
    malformed: paging.malformed,
    rangeInverted,
  };
}

/** URL → the approvals list query: pending journals only, so no status or date filter. */
export function parseApprovalsQuery(params: URLSearchParams): ApprovalsQuery {
  const paging = uuidCursorPaging(params, DEFAULT_JOURNAL_PAGE_SIZE);
  return {
    cursor: paging.cursor,
    trail: paging.trail,
    size: paging.size,
    malformed: paging.malformed,
  };
}

/** URL → the revisions tab's page and size (offset paging, as `TablePaginationBar` drives it). */
export function parseRevisionsQuery(params: URLSearchParams): RevisionsQuery {
  return parsePaging(params, DEFAULT_REVISION_PAGE_SIZE);
}
